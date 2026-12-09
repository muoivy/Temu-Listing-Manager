/** Independent, durable Inactive price queue. Seller listing/editor queues are
 * never reused as price receipts. Every server-write intent precedes its click. */
import {AppError,toIssue} from '../shared/errors';
import type {ContentResult,Issue} from '../shared/types';
import {normalizedListingTitle} from '../seller/category-readiness';
import {validateBaseOverride} from '../pricing/competitor';
import type {
  PriceContentAction,PriceContentOutcome,PriceUpdateEvidence,PriceUpdateItem,
  PriceUpdatePlan,PriceUpdateState,PriceUpdateTarget
} from '../seller/price-update-types';

export interface PriceUpdateEngineDependencies {
  load():Promise<unknown>;
  save(state:PriceUpdateState):Promise<void>;
  verify(plan:PriceUpdatePlan):Promise<void>;
  send(plan:PriceUpdatePlan,runId:string,commandId:string,action:PriceContentAction):Promise<ContentResult>;
  lease<T>(job:()=>Promise<T>):Promise<T>;
  delay(ms:number):Promise<void>;
  now():number;
  uuid():string;
  timing?():Promise<{stepDelayMs:number;itemDelayMs:number}>;
}
const copy=<T>(value:T):T=>structuredClone(value);
const validId=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,40}$/.test(v);
const validPrice=(v:unknown):v is number=>{try{return typeof v==='number'&&validateBaseOverride(v)===v;}catch{return false;}};
const unknownWrite=(item:PriceUpdateItem):boolean=>!item.evidence&&(
  (item.step==='submit'&&item.submitAttempted)||(item.step==='confirm'&&item.confirmAttempted));
const unresolved=(item:PriceUpdateItem):boolean=>item.status==='uncertain'||(!item.evidence&&item.submitAttempted);
const PLAN_TTL_MS=15*60_000;

function validatePlan(plan:PriceUpdatePlan):void {
  if(!plan||typeof plan.id!=='string'||!plan.id||!validId(plan.sellerMallId)
    ||!Number.isSafeInteger(plan.tabId)||plan.tabId<=0||!Number.isSafeInteger(plan.windowId)||plan.windowId<0
    ||!Number.isFinite(Date.parse(plan.capturedAt))||!Array.isArray(plan.items))
    throw new AppError('PRICE_PLAN_INVALID','Bảng giá không hợp lệ; hãy quét lại Inactive.');
  if(new Set(plan.items.map(i=>i.id)).size!==plan.items.length)
    throw new AppError('PRICE_PLAN_INVALID','Bảng giá có khóa dòng trùng nhau.');
  for(const item of plan.items){
    if(!item||typeof item.id!=='string'||!item.id||!Array.isArray(item.skuIds)
      ||!['ready','blocked','unchanged','pending','running','submitted','error','uncertain'].includes(item.status)
      ||!['prepare','submit','confirm','dismiss','done'].includes(item.step)
      ||typeof item.submitAttempted!=='boolean'||typeof item.confirmAttempted!=='boolean')
      throw new AppError('PRICE_PLAN_INVALID','Dòng giá lưu trước đó không hợp lệ; không tự chạy.');
    if(['ready','running','submitted','error','uncertain'].includes(item.status))targetFor(plan,item);
  }
}
function targetFor(plan:PriceUpdatePlan,item:PriceUpdateItem):PriceUpdateTarget {
  if(!validId(item.goodsId)||!validId(item.skuId)||item.skuIds.length!==1||item.skuIds[0]!==item.skuId
    ||!item.sourceKey||!normalizedListingTitle(item.productTitle)||!validPrice(item.oldBasePrice)||!validPrice(item.newBasePrice))
    throw new AppError('PRICE_TARGET_INVALID','Chưa đủ Goods ID, SKU ID, nguồn và giá để cập nhật.');
  return {sellerMallId:plan.sellerMallId,goodsId:item.goodsId,skuId:item.skuId,sourceKey:item.sourceKey,
    productTitle:item.productTitle,oldBasePrice:item.oldBasePrice,newBasePrice:item.newBasePrice};
}
function evidenceFor(target:PriceUpdateTarget,evidence:PriceUpdateEvidence|undefined):PriceUpdateEvidence {
  if(!evidence||!['processing-popup','current-price'].includes(evidence.kind)
    ||evidence.sellerMallId!==target.sellerMallId||evidence.goodsId!==target.goodsId||evidence.skuId!==target.skuId
    ||evidence.oldBasePrice!==target.oldBasePrice||evidence.newBasePrice!==target.newBasePrice
    ||normalizedListingTitle(evidence.productTitle)!==normalizedListingTitle(target.productTitle)
    ||!Number.isFinite(Date.parse(evidence.observedAt))||typeof evidence.text!=='string'||!evidence.text.trim())
    throw new AppError('PRICE_EVIDENCE_MISMATCH','Thông báo kết quả không khớp đúng shop, sản phẩm, SKU và giá đã gửi.');
  return copy(evidence);
}
function outcomeOf(result:ContentResult):PriceContentOutcome|undefined {
  return (result.data as {priceResult?:PriceContentOutcome}|undefined)?.priceResult;
}

export class PriceUpdateEngine {
  private state:PriceUpdateState;
  private loaded?:Promise<void>;
  private serial:Promise<unknown>=Promise.resolve();
  private pumping?:Promise<void>;
  private checking=false;
  private actionInFlight=false;
  constructor(private readonly deps:PriceUpdateEngineDependencies){this.state=this.empty();}
  private iso():string{return new Date(this.deps.now()).toISOString();}
  private empty():PriceUpdateState{return {schema:1,revision:0,status:'Idle',selectedIds:[],pauseRequested:false,receipts:[],updatedAt:this.iso()};}
  private item():PriceUpdateItem|undefined{return this.state.plan?.items.find(i=>i.id===this.state.currentItemId);}
  private async load():Promise<void>{
    this.loaded??=(async()=>{
      const raw=await this.deps.load();if(raw===undefined||raw===null)return;
      const value=raw as PriceUpdateState;
      if(value.schema!==1||!Number.isSafeInteger(value.revision)||value.revision<0
        ||!['Idle','Ready','Running','Pausing','Paused','Completed'].includes(value.status)
        ||!Array.isArray(value.receipts)||!Array.isArray(value.selectedIds)
        ||value.selectedIds.some(v=>typeof v!=='string')||typeof value.pauseRequested!=='boolean')
        throw new AppError('PRICE_STATE_INVALID','Dữ liệu hàng đợi giá không hợp lệ; không tự xóa hoặc ghi đè lịch sử.');
      if(value.plan)validatePlan(value.plan);
      if(value.receipts.some(r=>!validId(r.sellerMallId)||!validId(r.goodsId)||!validId(r.skuId)
        ||!validPrice(r.oldBasePrice)||!validPrice(r.newBasePrice)||!Number.isFinite(Date.parse(r.recordedAt))
        ||typeof r.sourceKey!=='string'||typeof r.runId!=='string'))
        throw new AppError('PRICE_STATE_INVALID','Lịch sử cập nhật giá không hợp lệ; cần kiểm tra dữ liệu đã lưu.');
      if(value.currentItemId&&!value.plan?.items.some(i=>i.id===value.currentItemId))
        throw new AppError('PRICE_STATE_INVALID','Mục đang xử lý không thuộc bảng giá đã lưu.');
      this.state=copy(value);
      if(['Running','Pausing'].includes(value.status)){
        const next=copy(this.state),item=next.plan?.items.find(i=>i.id===next.currentItemId);
        next.status='Paused';next.pauseRequested=false;
        if(item&&unknownWrite(item)){
          item.status='uncertain';item.reason='Phiên trước dừng sau khi gửi yêu cầu; cần Kiểm tra kết quả, không gửi lại.';
          next.issue={code:'PRICE_RESULT_UNKNOWN',message:item.reason,retryable:false};
        }else next.issue={code:'PRICE_RECOVERED_PAUSED',message:'Đã khôi phục hàng đợi giá; bấm Tiếp tục để chạy từ checkpoint.',retryable:true};
        next.revision++;next.updatedAt=this.iso();await this.deps.save(copy(next));this.state=next;
      }
    })();
    return this.loaded;
  }
  private async locked<T>(job:()=>Promise<T>):Promise<T>{
    await this.load();
    const task=this.serial.catch(()=>undefined).then(job);this.serial=task;return task;
  }
  /** Called only while holding serial; failed saves never advance memory. */
  private async update(change:(state:PriceUpdateState)=>void):Promise<void>{
    const next=copy(this.state);change(next);next.revision++;next.updatedAt=this.iso();
    await this.deps.save(copy(next));this.state=next;
  }
  private commit(change:(state:PriceUpdateState)=>void):Promise<void>{return this.locked(()=>this.update(change));}
  async snapshot():Promise<PriceUpdateState>{return this.locked(async()=>copy(this.state));}
  async prepare(plan:PriceUpdatePlan):Promise<PriceUpdateState>{
    return this.locked(async()=>{
      this.assertReplaceable();validatePlan(plan);
      if(plan.items.some(i=>!['ready','blocked','unchanged','pending'].includes(i.status)||i.submitAttempted||i.confirmAttempted||i.evidence))
        throw new AppError('PRICE_PLAN_INVALID','Bảng giá mới không được chứa checkpoint gửi giá cũ.');
      await this.update(s=>{s.plan=copy(plan);s.status='Ready';s.runId=undefined;s.selectedIds=[];s.currentItemId=undefined;s.pauseRequested=false;s.issue=undefined;});
      return copy(this.state);
    });
  }
  private assertReplaceable(allowPrepared=false):void{
    if(this.pumping||this.checking||this.actionInFlight||['Running','Pausing'].includes(this.state.status))
      throw new AppError('PRICE_RUN_ACTIVE','Tạm dừng hàng đợi giá và chờ thao tác hiện tại kết thúc.');
    if(this.state.plan?.items.some(i=>unresolved(i)))
      throw new AppError('PRICE_RESULT_UNKNOWN','Còn yêu cầu giá chưa rõ kết quả; dùng Kiểm tra kết quả trước.');
    if(this.state.plan?.items.some(i=>i.evidence&&i.step!=='done'))
      throw new AppError('PRICE_CLEANUP_PENDING','Hoàn tất bước OK của yêu cầu đã xác nhận trước khi thay hàng đợi.');
    if(!allowPrepared&&this.state.runId&&this.item()?.step!=='done'&&this.item())
      throw new AppError('PRICE_PREPARED_PENDING','Còn form giá đang chuẩn bị. Bấm Xóa hàng đợi để đóng đúng form trước khi tải lại.');
  }
  async start(planId:string,itemIds:string[]):Promise<PriceUpdateState>{
    const result=await this.locked(async()=>{
      if(this.pumping||this.checking||!['Ready','Completed'].includes(this.state.status)||this.state.plan?.id!==planId)
        throw new AppError('PRICE_PLAN_STALE','Bảng giá đang chạy hoặc không còn hợp lệ; hãy kiểm tra hàng đợi trước khi gửi.');
      const plan=this.state.plan;
      const age=this.deps.now()-Date.parse(plan.capturedAt);
      // The first batch needs a recent scan. Subsequent batches may use the same
      // preview: source/settings are revalidated by the service and the content
      // adapter checks the live Seller row, SKU, approval and old price before
      // touching the Edit button. No periodic rescanning is necessary.
      if((this.state.status==='Ready'&&age>PLAN_TTL_MS)||age< -60_000)
        throw new AppError('PRICE_PLAN_EXPIRED','Bảng giá đầu tiên đã quá 15 phút; hãy tải lại Inactive để đối chiếu giá.');
      if(!Array.isArray(itemIds)||!itemIds.length||new Set(itemIds).size!==itemIds.length
        ||itemIds.some(id=>!plan.items.some(i=>i.id===id&&i.status==='ready')))
        throw new AppError('PRICE_SELECTION_INVALID','Chỉ chọn các dòng sẵn sàng, mỗi dòng một lần.');
      const selected=plan.items.filter(i=>itemIds.includes(i.id)).map(i=>i.id);
      await this.deps.verify(copy(plan));
      await this.update(s=>{s.runId=this.deps.uuid();s.status='Running';s.selectedIds=selected;s.currentItemId=selected[0];s.pauseRequested=false;s.issue=undefined;
        const item=s.plan!.items.find(i=>i.id===s.currentItemId)!;item.status='running';});
      return copy(this.state);
    });
    this.kick();return result;
  }
  async pause():Promise<PriceUpdateState>{return this.locked(async()=>{
    if(['Running','Pausing'].includes(this.state.status))await this.update(s=>{s.pauseRequested=true;s.status=this.pumping?'Pausing':'Paused';});
    return copy(this.state);
  });}
  async resume():Promise<PriceUpdateState>{
    const result=await this.locked(async()=>{
      if(this.pumping||this.checking||this.state.status!=='Paused'||!this.state.plan||!this.state.runId)
        throw new AppError('PRICE_RESUME_INVALID','Chưa có hàng đợi giá tạm dừng để tiếp tục.');
      const item=this.item();
      if(item&&(item.status==='uncertain'||unknownWrite(item)))throw new AppError('PRICE_RESULT_UNKNOWN','Cần Kiểm tra kết quả; không gửi lại yêu cầu chưa rõ.');
      if(item?.status==='error')throw new AppError('PRICE_RETRY_REQUIRED','Kiểm tra lỗi rồi bấm Thử lại bước này.');
      await this.deps.verify(copy(this.state.plan));
      await this.update(s=>{s.status='Running';s.pauseRequested=false;s.issue=undefined;});return copy(this.state);
    });this.kick();return result;
  }
  async retry():Promise<PriceUpdateState>{
    const result=await this.locked(async()=>{
      if(this.pumping||this.checking||this.state.status!=='Paused'||!this.state.plan||!this.state.runId)
        throw new AppError('PRICE_RETRY_INVALID','Chỉ thử lại bước lỗi trong hàng đợi giá đã tạm dừng.');
      const item=this.item();
      if(!item||item.status!=='error')throw new AppError('PRICE_RETRY_INVALID','Không có bước lỗi được phép thử lại.');
      if(unknownWrite(item))throw new AppError('PRICE_RESULT_UNKNOWN','Yêu cầu có thể đã được gửi; cần Kiểm tra kết quả.');
      await this.deps.verify(copy(this.state.plan));
      await this.update(s=>{const i=s.plan!.items.find(i=>i.id===s.currentItemId)!;i.status=i.evidence?'submitted':'running';i.error=undefined;s.status='Running';s.pauseRequested=false;s.issue=undefined;});
      return copy(this.state);
    });this.kick();return result;
  }
  async reset():Promise<PriceUpdateState>{return this.locked(async()=>{
    this.assertReplaceable(true);
    const current=this.item();
    if(current&&this.state.plan&&this.state.runId&&current.step!=='done'&&!current.submitAttempted&&!current.evidence){
      const result=await this.send({type:'PRICE_CANCEL',target:targetFor(this.state.plan,current)});
      if(!result.ok||outcomeOf(result)?.state!=='dismissed')throw result.error??new AppError('PRICE_CANCEL_FAILED','Chưa đóng được form giá đang chuẩn bị; hàng đợi được giữ lại.');
    }
    await this.update(s=>{s.status='Idle';s.plan=undefined;s.runId=undefined;s.selectedIds=[];s.currentItemId=undefined;s.pauseRequested=false;s.issue=undefined;});return copy(this.state);
  });}
  private kick():void{
    if(this.pumping)return;
    this.pumping=this.deps.lease(()=>this.loop()).catch(error=>this.fail(error)).finally(()=>{this.pumping=undefined;});
  }
  private async fail(error:unknown,knownNoClick=false):Promise<void>{
    const issue=toIssue(error);
    try{await this.commit(s=>{
      const item=s.plan?.items.find(i=>i.id===s.currentItemId);
      if(item){
        if(knownNoClick){if(item.step==='submit')item.submitAttempted=false;if(item.step==='confirm')item.confirmAttempted=false;}
        const uncertain=unknownWrite(item);
        item.status=uncertain?'uncertain':'error';item.error=issue;
        item.reason=uncertain?'Chưa rõ yêu cầu đã được Temu nhận hay chưa. Bấm Kiểm tra kết quả; không gửi lại.':issue.message;
      }
      s.status='Paused';s.pauseRequested=false;s.issue=issue;
    });}catch{
      // Last durable intent remains authoritative after storage failure. Keep
      // this instance stopped as well; never dismiss evidence or send again.
      this.state.status='Paused';this.state.pauseRequested=false;this.state.issue=issue;
      const item=this.item();if(item){item.status=unknownWrite(item)?'uncertain':'error';item.error=issue;}
    }
  }
  private async send(action:PriceContentAction):Promise<ContentResult>{
    const plan=this.state.plan!,runId=this.state.runId!;
    try{await this.deps.verify(copy(plan));}
    catch(error){
      // This verification failed before dispatch. The durable intent can be
      // cleared safely because no page command was sent by this action.
      return {ok:false,data:{clicked:false},error:toIssue(error)};
    }
    this.actionInFlight=true;
    try{
      const result=await this.deps.send(copy(plan),runId,`price:${action.type}:${this.deps.uuid()}`,copy(action));
      // Preserve explicit proof of no click (for example a failed content
      // connection). A later shop check must not turn it into an unknown write.
      if(!result.ok&&(result.data?.clicked===false||outcomeOf(result)?.clicked===false))return result;
      await this.deps.verify(copy(plan));return result;
    }finally{this.actionInFlight=false;}
  }
  private async accepted(target:PriceUpdateTarget,evidence:PriceUpdateEvidence|undefined):Promise<void>{
    const observed=evidenceFor(target,evidence);
    await this.commit(s=>{
      const item=s.plan!.items.find(i=>i.id===s.currentItemId)!;
      if(item.goodsId!==target.goodsId||item.skuId!==target.skuId)throw new AppError('PRICE_CHECKPOINT_CHANGED','Mục đang xử lý đã thay đổi.');
      item.evidence=observed;item.status='submitted';item.step='dismiss';item.error=undefined;
      item.reason=observed.kind==='current-price'?'Giá mới đã hiển thị và có tích xanh trên Seller.':'Đã gửi giá · Chờ Temu xử lý.';
      s.issue=undefined;
      const duplicate=s.receipts.some(r=>r.runId===s.runId&&r.sellerMallId===target.sellerMallId&&r.goodsId===target.goodsId&&r.skuId===target.skuId&&r.newBasePrice===target.newBasePrice);
      if(!duplicate)s.receipts.push({...observed,sourceKey:target.sourceKey,runId:s.runId!,recordedAt:this.iso()});
    });
  }
  private async checkpointDelay(itemCompleted=false):Promise<void>{
    const configured=await this.deps.timing?.();
    const duration=itemCompleted?(configured?.itemDelayMs??5000):(configured?.stepDelayMs??3000);
    if(!Number.isFinite(duration)||duration<=0)return;
    // Poll-sized slices allow Pause to be acknowledged without waiting a full
    // operator-configured delay. No write operation is retried by this timer.
    let remaining=Math.min(duration,itemCompleted?300_000:60_000);
    while(remaining>0&&!this.state.pauseRequested){const part=Math.min(remaining,250);await this.deps.delay(part);remaining-=part;}
  }
  private async loop():Promise<void>{
    while(['Running','Pausing'].includes(this.state.status)){
      if(this.state.pauseRequested){await this.commit(s=>{s.status='Paused';s.pauseRequested=false;});return;}
      const item=this.item(),plan=this.state.plan;
      if(!item||!plan||!this.state.runId)throw new AppError('PRICE_CHECKPOINT_INVALID','Thiếu mục hoặc shop của hàng đợi giá.');
      if(item.status==='uncertain'||unknownWrite(item))throw new AppError('PRICE_RESULT_UNKNOWN','Yêu cầu giá chưa rõ kết quả; không được gửi lại.');
      const target=targetFor(plan,item),step=item.step;
      await this.deps.verify(copy(plan));
      if(step==='submit'||step==='confirm'){
        let proceed=false;
        await this.commit(s=>{
          // A Pause may arrive while the asynchronous shop check is running.
          // Honor it before authorizing the next irreversible button click.
          if(s.pauseRequested){s.status='Paused';s.pauseRequested=false;return;}
          const current=s.plan!.items.find(i=>i.id===s.currentItemId)!;
          if(step==='submit')current.submitAttempted=true;else current.confirmAttempted=true;
          proceed=true;
        });
        if(!proceed)return;
      }
      const action:PriceContentAction={type:step==='prepare'?'PRICE_PREPARE':step==='submit'?'PRICE_SUBMIT':step==='confirm'?'PRICE_CONFIRM':'PRICE_DISMISS',target};
      let result:ContentResult;
      try{result=await this.send(action);}catch(error){await this.fail(error);return;}
      if(!result.ok){await this.fail(result.error??new AppError('PRICE_ACTION_FAILED','Thao tác giá không hoàn tất.'),result.data?.clicked===false||outcomeOf(result)?.clicked===false);return;}
      const outcome=outcomeOf(result);
      if(!outcome){await this.fail(new AppError('PRICE_RESPONSE_INVALID','Không nhận được kết quả giá đã xác minh.'));return;}
      let completed=false;
      if(step==='prepare'&&outcome.state==='prepared'){
        await this.commit(s=>{const i=s.plan!.items.find(i=>i.id===s.currentItemId)!;i.step='submit';i.status='running';i.reason='Đã kiểm tra dòng và điền giá; chờ gửi.';});
      }else if(step==='submit'&&outcome.state==='confirmation-required'){
        await this.commit(s=>{const i=s.plan!.items.find(i=>i.id===s.currentItemId)!;i.step='confirm';i.status='running';i.reason='Đang xác nhận điều chỉnh giá trên Temu.';});
      }else if((step==='submit'||step==='confirm')&&outcome.state==='submitted'){
        try{await this.accepted(target,outcome.evidence);}catch(error){await this.fail(error);return;}
      }else if(step==='dismiss'&&outcome.state==='dismissed'){
        await this.commit(s=>{
          const i=s.plan!.items.find(i=>i.id===s.currentItemId)!;
          if(!i.evidence)throw new AppError('PRICE_EVIDENCE_MISSING','Chưa lưu bằng chứng nhận giá; không hoàn tất mục này.');
          i.step='done';i.status='submitted';i.error=undefined;
          const next=s.selectedIds.map(id=>s.plan!.items.find(row=>row.id===id)).find(row=>row&&row.step!=='done');
          if(next){s.currentItemId=next.id;next.status='running';}
          else{s.status='Completed';s.currentItemId=undefined;s.pauseRequested=false;s.issue=undefined;}
        });completed=true;
      }else{await this.fail(new AppError('PRICE_RESPONSE_UNEXPECTED','Temu trả về trạng thái khác bước cập nhật giá đang chờ.'));return;}
      if(this.state.status==='Completed')return;
      await this.checkpointDelay(completed);
    }
  }
  async checkResult():Promise<PriceUpdateState>{
    const target=await this.locked(async()=>{
      if(this.pumping||this.checking||this.state.status!=='Paused'||!this.state.plan||!this.state.runId)
        throw new AppError('PRICE_CHECK_BUSY','Chờ hàng đợi giá tạm dừng trước khi kiểm tra kết quả.');
      const item=this.item();if(!item||(!item.submitAttempted&&!item.evidence))throw new AppError('PRICE_NOT_SUBMITTED','Mục này chưa gửi giá; kiểm tra lỗi và dùng Thử lại.');
      this.checking=true;return targetFor(this.state.plan,item);
    });
    try{
      const result=await this.send({type:'PRICE_CHECK',target});
      if(!result.ok)throw result.error??new AppError('PRICE_CHECK_FAILED','Chưa kiểm tra được kết quả giá.');
      const outcome=outcomeOf(result),item=this.item()!;
      if(outcome?.state==='submitted')await this.accepted(target,outcome.evidence);
      else if(outcome?.state==='confirmation-required'&&!item.confirmAttempted&&!item.evidence){
        await this.commit(s=>{const i=s.plan!.items.find(i=>i.id===s.currentItemId)!;i.step='confirm';i.status='running';i.submitAttempted=true;i.confirmAttempted=false;i.error=undefined;i.reason='Đã xác minh popup xác nhận; bấm Tiếp tục để Confirm.';s.issue=undefined;});
      }else await this.commit(s=>{
        const i=s.plan!.items.find(i=>i.id===s.currentItemId)!;
        if(!i.evidence){i.status='uncertain';i.reason='Chưa có bằng chứng Temu nhận đúng giá. Giữ tạm dừng, không gửi lại.';}
        s.issue={code:'PRICE_RESULT_UNKNOWN',message:i.reason,retryable:false};
      });
      return await this.snapshot();
    }catch(error){await this.fail(error);return await this.snapshot();}
    finally{this.checking=false;}
  }
}

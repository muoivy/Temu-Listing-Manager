import type { AppState, ContentAction, ContentRequest, ContentResult, ImagePayload, InputItem, EngineCommand, QueueItem, Step, SubmissionEvidence, TabCleanup } from '../shared/types';
import { AppError, toIssue } from '../shared/errors';
import { normalizeState } from '../data/state';
import { validateTiming } from '../shared/timing';
import { assertStartable, choosePendingItems, mayPauseBefore, nextStep, recoveryStep, retryStepForIssue, resetQueueIssue } from './policy';
import { isProductsUrl, matchesOwnedWorkTab } from '../shared/paths';
import {DEFAULT_SELLER_MALL_ID} from '../shared/config';
import {requireSellerMallId} from '../listings/history';

export interface WorkOwner { runId: string; itemKey: string; goodsId: string; windowId: number; }
export interface AnchorOptions { preferredTabId?: number; excludeTabId?: number; refresh?: boolean; }
const PACED_STEPS=new Set<Step>(['description','image','details','variations','offer','safety','submit']);
export interface EngineDependencies {
  read(): Promise<AppState>; write(state: AppState): Promise<void>;
  /** Invoked before EVERY listing step (especially before SUBMIT intent).
   * Never authorize a mutation from a cached Tab → Mall binding. */
  verifySellerMall?(mallId:string,windowId:number):Promise<void>;
  prepareImage(item: InputItem): Promise<ImagePayload>;
  ensureAnchor(windowId: number, options?: AnchorOptions): Promise<number>;
  openWork(owner: WorkOwner): Promise<number>;
  workTabExists(tabId: number, goodsId: string, editorOnly?: boolean): Promise<boolean>;
  /** Read-only recovery from a paused Submit after an extension reload. A
   * previous browser-session tab is never allowed to receive edit actions or
   * be closed automatically merely because this check succeeds. */
  readSubmissionTab?(tabId: number, owner: WorkOwner): Promise<boolean>;
  send(tabId: number, request: ContentRequest): Promise<ContentResult>;
  closeWork(tabId: number, owner: WorkOwner): Promise<TabCleanup>;
  lease<T>(job: () => Promise<T>): Promise<T>;
  delay(ms: number): Promise<void>; now(): number; uuid(): string;
}

/** Durable, one-item-at-a-time coordinator. UI state is never the source of truth. */
export class QueueEngine {
  private state!: AppState;
  private ready: Promise<void>;
  private writes: Promise<unknown> = Promise.resolve();
  private commands: Promise<unknown> = Promise.resolve();
  private pumping = false;
  private loading = false;
  private pumpTask: Promise<void> = Promise.resolve();
  private images = new Map<string, ImagePayload>();
  constructor(private deps: EngineDependencies) { this.ready = this.initialize(); }

  private async initialize(): Promise<void> {
    const loaded=await this.deps.read();
    this.state=normalizeState(loaded);
    let changed=JSON.stringify(loaded)!==JSON.stringify(this.state);
    if (this.state.status === 'Running' || this.state.status === 'Pausing') {
      const interrupted = this.state.inFlight;
      this.state.status = 'Paused'; this.state.pauseRequested = false;
      const item = this.state.items.find(row => row.key === this.state.currentItemKey);
      if (item && item.status !== 'Success') {
        item.step = recoveryStep(item);
        item.status = interrupted ? 'Error' : 'Paused';
        if (interrupted) item.error = {
          code: item.submitAttempted && !item.submitConfirmed ? 'SUBMIT_RESULT_UNKNOWN' : 'RUN_INTERRUPTED',
          message: item.submitAttempted && !item.submitConfirmed
            ? 'The previous submission was interrupted. Check its result; Submit will not be repeated.'
            : 'Execution was interrupted. Review the open product tab, then retry from the saved step.',
          step:item.step,retryable:true
        };
      }
      this.state.inFlight = undefined;
      this.freezeWait(this.state);
      this.state.notice = 'Previous run paused after background restart. Review the saved step before continuing.';
      this.state.revision++; this.state.updatedAt = this.iso();
      changed=true;
    }
    if(changed) await this.deps.write(this.state);
  }
  private iso(): string { return new Date(this.deps.now()).toISOString(); }
  private commit(mutate: (draft: AppState) => void): Promise<AppState> {
    const operation = this.writes.catch(() => undefined).then(async () => {
      const draft = structuredClone(this.state);
      mutate(draft); draft.revision++; draft.updatedAt = this.iso();
      await this.deps.write(draft); this.state = draft; return structuredClone(draft);
    });
    this.writes = operation; return operation;
  }
  async snapshot(): Promise<AppState> { await this.ready; await this.writes.catch(()=>undefined); return structuredClone(this.state); }
  async settled(): Promise<void> { await this.pumpTask; await this.writes; }
  private row(state = this.state): QueueItem | undefined { return state.items.find(item => item.key === state.currentItemKey); }
  private owner(item: QueueItem): WorkOwner {
    if (!this.state.runId || this.state.windowId === undefined) throw new AppError('RUN_STATE_INVALID','The saved run is incomplete. Reload the dashboard.');
    return {runId:this.state.runId,itemKey:item.key,goodsId:item.goodsId,windowId:this.state.windowId};
  }

  command(command: EngineCommand): Promise<AppState> {
    if(command.type==='GET_STATE' || command.type==='EXPORT_LOG') return this.executeCommand(command);
    const operation=this.commands.catch(()=>undefined).then(()=>this.executeCommand(command));
    this.commands=operation;return operation;
  }
  private async executeCommand(command: EngineCommand): Promise<AppState> {
    await this.ready;
    if (command.type === 'GET_STATE' || command.type === 'EXPORT_LOG') return this.snapshot();
    if(command.type==='LOAD_BATCH') {
      if(this.pumping||this.state.status==='Running'||this.state.status==='Pausing') throw new AppError('RUN_ACTIVE','Pause and settle the active run before creating another batch.');
      const blocked=resetQueueIssue(this.state);
      if(blocked) throw new AppError(blocked.code,blocked.message,blocked.detail,blocked.retryable);
      if(!command.items.length||!command.targets.length) throw new AppError('BATCH_EMPTY','Select products and scan Seller targets before running.');
      const sourceKeys=new Set<string>();
      for(const source of command.items) {
        if(!source.sourceKey || sourceKeys.has(source.sourceKey) || source.goodsId || !source.productName.trim() || !source.images[0])
          throw new AppError('BATCH_SOURCE_INVALID','The selected product list contains an invalid or duplicate source.');
        sourceKeys.add(source.sourceKey);
      }
      await this.commit(draft=>{
        draft.targetView=command.targetView==='Inactive'?'Inactive':'Incomplete';draft.batchId=command.batchId;draft.sellerMallId=requireSellerMallId(command.sellerMallId??DEFAULT_SELLER_MALL_ID);draft.items=command.items.map((source,index)=>({
          ...source,key:`source:${source.sourceKey}:${command.batchId}`,sourceOrder:index,status:'Pending' as const,
          step:'preflight' as const,submitAttempted:false,submitConfirmed:false
        }));
        draft.targets=command.targets.map(t=>({...t}));draft.targetCursor=0;draft.skippedTargets=[];
        draft.status='Ready';draft.runId=undefined;draft.windowId=undefined;draft.anchorTabId=undefined;
        draft.currentItemKey=undefined;draft.inFlight=undefined;draft.pauseRequested=false;draft.runItemKeys=[];
        draft.waiting=undefined;draft.issue=undefined;draft.notice=`Saved ${command.items.length} selected products and ${command.targets.length} Seller target rows.`;
      });this.images.clear();
    } else if(command.type==='RESET_QUEUE') {
      if(this.pumping || this.loading) throw new AppError('RUN_ACTIVE','Wait for the current operation to finish before Reset.');
      const blocked=resetQueueIssue(this.state);
      if(blocked) throw blocked;
      await this.commit(draft=>{
        // Keep verified Submit receipts even after clearing the visible queue.
        draft.completionHistory=normalizeState(draft).completionHistory;
        draft.items=[];draft.targets=[];draft.targetCursor=0;draft.skippedTargets=[];draft.batchId=undefined;draft.sellerMallId=undefined;draft.status='Idle';
        draft.runId=undefined;draft.windowId=undefined;draft.anchorTabId=undefined;
        draft.currentItemKey=undefined;draft.runItemKeys=[];draft.inFlight=undefined;
        draft.pauseRequested=false;draft.waiting=undefined;draft.issue=undefined;
        if(draft.timingPreset==='legacy-default'){
          // Legacy 5s/10s must not be altered while a real batch exists; after
          // Reset the empty queue adopts the new 3s/5s default.
          draft.timing={stepDelayMs:3_000,itemDelayMs:5_000};
          draft.timingPreset='default-3-5';
        }
        draft.notice='Queue cleared; completed Seller receipts and saved research products are retained.';
      });
      this.images.clear();
    } else if (command.type === 'ADD_TARGETS') {
      if(this.pumping||!['Ready','Paused'].includes(this.state.status)) throw new AppError('TARGET_REFRESH_BUSY','Pause before updating Seller target rows.');
      const existing=new Set(this.state.targets.map(row=>row.goodsId));
      const additional=command.targets.filter(row=>!existing.has(row.goodsId));
      await this.commit(draft=>{draft.targets.push(...additional);draft.notice=`Added ${additional.length} new Seller target rows.`;});
    } else if(command.type==='SET_TIMING') {
      if(this.pumping || this.state.status==='Running' || this.state.status==='Pausing') throw new AppError('RUN_ACTIVE','Pause the run before changing delays.');
      const timing=validateTiming(command.timing);
      await this.commit(draft=>{draft.timing=timing;draft.timingPreset='custom';});
    } else if (command.type === 'START') {
      if (this.loading || this.pumping) throw new AppError('RUN_ACTIVE','Another operation is still finishing.');
      assertStartable(this.state);
      if (!Number.isInteger(command.windowId) || command.windowId < 0) throw new AppError('WINDOW_REQUIRED','Open the panel in a Chrome window.');
      const chosen=choosePendingItems(this.state), first=chosen[0];
      if (!first) throw new AppError('NO_PENDING_ITEMS','No pending items are available.');
      await this.commit(draft=>{
        draft.runId=this.deps.uuid(); draft.windowId=command.windowId; draft.anchorTabId=undefined;
        draft.currentItemKey=first.key; draft.runItemKeys=chosen.map(item=>item.key);
        draft.status='Running'; draft.pauseRequested=false; draft.inFlight=undefined; draft.issue=undefined; draft.notice=undefined;draft.waiting=undefined;
        const item=draft.items.find(row=>row.key===first.key)!; item.status='Running'; item.error=undefined; item.step='preflight';
      }); this.kick();
    } else if(command.type==='CHECK_RESULT') {
      if(this.loading||this.pumping)throw new AppError('RUN_ACTIVE','Finish the active step before checking its result.');
      const item=this.row();
      if(this.state.status!=='Paused'||!item||!item.submitAttempted||item.submitConfirmed)
        throw new AppError('CHECK_RESULT_NOT_AVAILABLE','Check result is only for a paused Submit with an unverified result.');
      // Explicit user-initiated recovery only: an old, uncertain Submit may
      // need a read-only Seller lookup. Normal batch progression never does.
      try {await this.confirmSubmission(item,this.owner(item),`check-result:${this.deps.uuid()}`,30_000,true);}
      catch(error){
        if(toIssue(error).code!=='SUBMIT_RESULT_UNKNOWN')throw error;
        await this.commit(draft=>{draft.notice=`Goods ID ${item.goodsId} is still unverified. No additional Submit was attempted. Inspect Seller status manually or use Check result again.`;});
        return this.snapshot();
      }
      await this.commit(draft=>{
        const current=this.row(draft)!;
        if(!current.submitConfirmed)throw new AppError('SUBMIT_RESULT_UNKNOWN','Verification returned without acceptable evidence.');
        current.status='Paused';current.step='close';current.error=undefined;
        draft.notice=`Goods ID ${current.goodsId} has matching submission evidence. Use Resume to safely finish this item; Submit will not be repeated.`;
      });
    } else if (command.type === 'PAUSE') {
      if (this.state.status === 'Running') await this.commit(draft=>{if(draft.status==='Running'){draft.pauseRequested=true;draft.status='Pausing';this.freezeWait(draft);}});
    } else if (command.type === 'RESUME' || command.type === 'RETRY') {
      if (this.pumping || this.loading) throw new AppError('RUN_ACTIVE','The current operation is still settling.');
      const item=this.row();
      if (this.state.status !== 'Paused' || !item || !this.state.runId) throw new AppError('NOT_RESUMABLE','Resume requires an interrupted batch with a saved active source.');
      if (command.type === 'RESUME' && item.status === 'Error') throw new AppError('RETRY_REQUIRED','Resolve the item error, then use Retry item.');
      if (command.type === 'RETRY' && item.status !== 'Error') throw new AppError('RESUME_REQUIRED','Use Resume for a manually paused item.');
      if (command.type === 'RETRY' && item.submitAttempted && !item.submitConfirmed) throw new AppError('CHECK_RESULT_REQUIRED','Submit is unverified. Use Check result (read-only), not Retry; the product must not be submitted twice.');
      let step=command.type==='RETRY'?retryStepForIssue(item):recoveryStep(item);
      let clearWorkTab=false;
      if (!item.submitAttempted && !item.submitConfirmed && item.workingTabId !== undefined && !await this.deps.workTabExists(item.workingTabId,item.goodsId,true)) {
        step='preflight';
        // An owned tab redirected to Products can be cleaned up after fresh
        // proof. A gone/untrusted ID is never reused to reopen an editor.
        clearWorkTab=!await this.deps.workTabExists(item.workingTabId,item.goodsId);
      }
      await this.commit(draft=>{
        const current=this.row(draft)!; current.step=step; current.status='Running'; current.error=undefined;
        if(clearWorkTab) current.workingTabId=undefined;
        if(draft.waiting?.itemKey===current.key && draft.waiting.step===step) {
          const remaining=draft.waiting.remainingMs??Math.max(0,Date.parse(draft.waiting.until)-this.deps.now());
          draft.waiting.until=new Date(this.deps.now()+remaining).toISOString();delete draft.waiting.remainingMs;
        } else draft.waiting=undefined;
        draft.status='Running'; draft.pauseRequested=false; draft.inFlight=undefined; draft.issue=undefined; draft.notice=undefined;
      }); this.kick();
    }
    return this.snapshot();
  }

  private kick(): void {
    if (this.pumping) return;
    this.pumping=true;
    this.pumpTask=this.deps.lease(()=>this.loop()).catch(async error=>{
      const item=this.row(); if(item) await this.fail(item.key,error,item.step);
    }).finally(()=>{this.pumping=false;});
  }
  private async fail(key: string, error: unknown, step: Step): Promise<void> {
    await this.commit(draft=>{
      const item=draft.items.find(row=>row.key===key); if(!item || item.status==='Success') return;
      const issue=toIssue(error,step);
      item.status=issue.code==='TARGETS_EXHAUSTED'?'Paused':'Error'; item.error=issue.code==='TARGETS_EXHAUSTED'?undefined:issue; item.step=recoveryStep(item);
      draft.status='Paused'; draft.pauseRequested=false; draft.inFlight=undefined;
      this.freezeWait(draft);
      draft.notice=toIssue(error).code==='TARGETS_EXHAUSTED'?'Seller targets exhausted. Unused source products are preserved; scan additional Seller rows to resume.':'Queue paused. Resolve the error shown under the item before continuing.';
    });
  }
  private freezeWait(draft:AppState):void {
    const wait=draft.waiting,current=this.row(draft);
    if(!wait) return;
    if(!current || wait.itemKey!==current.key || wait.step!==current.step) {draft.waiting=undefined;return;}
    if(wait.remainingMs===undefined) wait.remainingMs=Math.max(0,Date.parse(wait.until)-this.deps.now());
  }
  private pauseCheckpoint(draft:AppState):void {
    this.freezeWait(draft);
    this.row(draft)!.status='Paused';draft.status='Paused';draft.pauseRequested=false;draft.inFlight=undefined;
  }
  private scheduleWait(draft:AppState,item:QueueItem,reason:'step'|'item'):void {
    const duration=reason==='item'?draft.timing.itemDelayMs:draft.timing.stepDelayMs;
    draft.waiting={itemKey:item.key,step:item.step,reason,until:new Date(this.deps.now()+duration).toISOString()};
  }
  /** The deadline is persisted once. Short waits keep Pause responsive without
   * writing storage every second; the panel renders its own local countdown. */
  private async waitAtCheckpoint():Promise<boolean> {
    while(this.state.waiting) {
      const item=this.row(),wait=this.state.waiting;
      if(!item || wait.itemKey!==item.key || wait.step!==item.step) throw new AppError('WAIT_STATE_INVALID','The saved delay does not match the current item and step.');
      if(this.state.status!=='Running' && this.state.status!=='Pausing') return false;
      if(mayPauseBefore(item.step,this.state.pauseRequested,item)) {await this.commit(draft=>this.pauseCheckpoint(draft));return false;}
      const remaining=Date.parse(wait.until)-this.deps.now();
      if(!Number.isFinite(remaining)) throw new AppError('WAIT_STATE_INVALID','The saved delay deadline is invalid.');
      if(remaining<=0) {await this.commit(draft=>{draft.waiting=undefined;});return true;}
      await this.deps.delay(Math.min(250,remaining));
    }
    return true;
  }
  private finishItem(draft:AppState,current:QueueItem):void {
    // A previous, durable completion receipt may be reused, but a new record
    // must only be created after THIS extension's own Submit + confirmation.
    const previousReceipt=draft.completionHistory[current.goodsId];
    if(!previousReceipt && (!current.submitAttempted || !current.submitConfirmed)) {
      throw new AppError('SUBMIT_NOT_CONFIRMED','A new Success requires Submit and confirmation in this run.');
    }
    if(!current.submitConfirmed) throw new AppError('SUBMIT_NOT_CONFIRMED','A completed item must have confirmed submission evidence.');
    current.status='Success';current.step='done';current.completedAt=draft.completionHistory[current.goodsId]?.completedAt??this.iso();current.error=undefined;
    draft.completionHistory[current.goodsId]??={goodsId:current.goodsId,sourceKey:current.sourceKey,completedAt:current.completedAt,sellerMallId:draft.sellerMallId??DEFAULT_SELLER_MALL_ID,evidence:current.evidence,submittedTitle:current.productName};
    draft.notice=current.tabCleanup==='kept-open' ? 'Submission confirmed. The previous tab was left open because its ownership changed; close it manually if still present.'
      :current.tabCleanup==='already-closed' ? 'Submission confirmed. Processing tab was already closed.' : 'Submission confirmed. Processing tab closed.';
    draft.waiting=undefined;
    const next=draft.runItemKeys.map(key=>draft.items.find(row=>row.key===key)).find(row=>row?.status==='Pending');
    if(next) {
      if(next.submitAttempted || next.submitConfirmed) throw new AppError('UNFINISHED_SUBMISSION','A queued item already has submission progress and cannot be opened for editing.');
      draft.currentItemKey=next.key;next.status='Running';next.step='preflight';next.error=undefined;next.workingTabId=undefined;
      this.scheduleWait(draft,next,'item');
    } else {draft.status='Completed';draft.pauseRequested=false;}
  }
  private async loop(): Promise<void> {
    while(this.state.status==='Running' || this.state.status==='Pausing') {
      const item=this.row(); if(!item) throw new AppError('RUN_STATE_INVALID','Current item is missing.');
      const runId=this.state.runId!;
      const receipt=this.state.completionHistory[item.goodsId];
      if(receipt && !item.submitAttempted && !item.submitConfirmed) {
        await this.commit(draft=>{
          const current=this.row(draft)!;
          current.submitConfirmed=true;current.evidence=receipt.evidence;current.completionReason='already-submitted';
          current.error=undefined;draft.inFlight=undefined;draft.waiting=undefined;
          if(current.workingTabId===undefined) this.finishItem(draft,current);
          else current.step='close';
        });
        continue;
      }
      if(mayPauseBefore(item.step,this.state.pauseRequested,item)) {
        await this.commit(draft=>this.pauseCheckpoint(draft)); return;
      }
      if(this.state.waiting && !await this.waitAtCheckpoint()) return;
      const step=item.step;
      // Seller products.html keeps the same URL and Tab ID after Switch stores.
      // Verify the live Mall before touching an editor or persisting Submit intent.
      try {
        if(this.deps.verifySellerMall){
          if(!this.state.sellerMallId||this.state.windowId===undefined)
            throw new AppError('SELLER_MALL_MISSING','The active batch has no locked Seller Mall context.');
          await this.deps.verifySellerMall(this.state.sellerMallId,this.state.windowId);
        }
      }catch(error){await this.fail(item.key,error,step);return;}
      const commandId=`${runId}:${item.key}:${step}:${this.deps.uuid()}`;
      const checkpoint=await this.commit(draft=>{
        const current=this.row(draft)!;
        if(mayPauseBefore(current.step,draft.pauseRequested,current)) {
          this.pauseCheckpoint(draft);return;
        }
        draft.inFlight={itemKey:item.key,step,commandId,startedAt:this.iso()};
        if(step==='submit') this.row(draft)!.submitAttempted=true;
      });
      if(checkpoint.status==='Paused') return;
      try {
        await this.executeStep(structuredClone(this.row()!),commandId);
        if(this.state.runId!==runId || this.row()?.status==='Error') return;
        await this.commit(draft=>{
          const current=this.row(draft)!; draft.inFlight=undefined;
          current.step=nextStep(step);
          if(current.step==='done') {
            current.completionReason??='submitted';this.finishItem(draft,current);
          } else if(PACED_STEPS.has(current.step)) this.scheduleWait(draft,current,'step');
        });
      } catch(error) { await this.fail(item.key,error,step); return; }
    }
  }

  private async call(tabId: number, action: ContentAction, commandId: string): Promise<ContentResult> {
    const result=await this.deps.send(tabId,{channel:'top-sales-manager/content',runId:this.state.runId!,commandId,action});
    if(!result.ok) throw result.error ?? new AppError('CONTENT_ERROR','The page could not complete the requested step.');
    return result;
  }
  private async image(item: QueueItem): Promise<ImagePayload> {
    const cacheKey=`${this.state.runId}:${item.key}`;
    let image=this.images.get(cacheKey);
    if(!image) {
      image=await this.deps.prepareImage(item);
      if(item.imageFingerprint && item.imageFingerprint!==image.sha256) throw new AppError('IMAGE_CHANGED','The image changed after this run started. Rescan the source product before starting a new run.');
      this.images.set(cacheKey,image);
    }
    return image;
  }
  private async skipTarget(goodsId:string,orderIndex:number,reason:string):Promise<void> {
    await this.commit(draft=>{
      const current=this.row(draft)!;
      if(current.goodsId!==goodsId || current.submitAttempted || current.workingTabId!==undefined)
        throw new AppError('TARGET_SKIP_UNSAFE','Cannot skip a target after its edit has started.');
      draft.skippedTargets.push({goodsId,orderIndex,reason,skippedAt:this.iso()});
      current.goodsId='';current.imageFingerprint=undefined;
      draft.notice=`Skipped Seller ${goodsId}: ${reason}. Source remains queued.`;
    });
    this.images.delete(`${this.state.runId}:${this.row()!.key}`);
  }

  private async executeStep(item: QueueItem, commandId: string): Promise<void> {
    if(this.state.completionHistory[item.goodsId] && !['confirm','close','done'].includes(item.step)) {
      throw new AppError('ITEM_ALREADY_SUBMITTED','This Goods ID is already in completion history. Editing and Submit are blocked.');
    }
    if(item.step==='preflight') {
      // The complete Incomplete snapshot was captured BEFORE this batch.
      // Its Goods IDs and order are durable; do not reload/search Products
      // before opening the editor. This avoids reindexing while Temu reviews
      // earlier submissions, without weakening the editor's own ID checks.
      while(true) {
        let current=this.row()!;
        if(!current.goodsId) {
          const candidate=this.state.targets[this.state.targetCursor];
          if(!candidate)throw new AppError('TARGETS_EXHAUSTED','No more Seller target rows. Remaining source products were not consumed.');
          await this.commit(draft=>{this.row(draft)!.goodsId=candidate.goodsId;draft.targetCursor++;});
          current=this.row()!;
        }
        const target=this.state.targets.find(t=>t.goodsId===current.goodsId);
        if(!target)throw new AppError('TARGET_RESERVATION_MISSING','The current target reservation was lost.');
        // Existing checkpoints may lack either safety check; do not open
        // an Editor from a stale Inactive queue, even on Resume/Retry.
        if(this.state.targetView==='Inactive' &&
          (target.inactiveReviewChecked!==true || typeof target.inactivePriceOfferBlocked!=='boolean'))
          throw new AppError('INACTIVE_EDIT_RESCAN_REQUIRED',
            'Hàng đợi Inactive cũ chưa kiểm tra Review blocked reason hoặc giá đề xuất Apply. Hãy xóa hàng đợi cũ và quét lại Inactive trước khi chỉnh sửa.');
        if(!target.eligible || (this.state.targetView==='Inactive' && target.inactivePriceOfferBlocked===true)
          || (this.state.targetView!=='Inactive' && !target.approvedBasePrice) || this.state.completionHistory[current.goodsId]) {
          await this.skipTarget(current.goodsId,target.orderIndex,!target.eligible || (this.state.targetView==='Inactive' && target.inactivePriceOfferBlocked===true) || (this.state.targetView!=='Inactive' && !target.approvedBasePrice)
            ?'Not eligible in saved snapshot':'Already submitted by this extension');
          continue;
        }
        const image=await this.image(current);
        await this.commit(draft=>{this.row(draft)!.imageFingerprint=image.sha256;});
        return;
      }
    }
    const owner=this.owner(item);
    if(item.step==='open') {
      if(item.submitAttempted || item.submitConfirmed || this.state.completionHistory[item.goodsId]) throw new AppError('ITEM_ALREADY_SUBMITTED','This Goods ID already has submission progress. Its edit page will not be reopened.');
      const tabId=await this.deps.openWork(owner);
      await this.commit(draft=>{this.row(draft)!.workingTabId=tabId;}); return;
    }
    if(item.step==='close') {
      if(!item.submitConfirmed) throw new AppError('SUBMIT_RESULT_UNKNOWN','The processing tab will stay open until submission is confirmed.');
      if(item.workingTabId===undefined) throw new AppError('OWNED_TAB_MISSING','The processing tab ownership record is missing.');
      // The Products anchor is never a cleanup target, including during recovery.
      const cleanup=item.workingTabId===this.state.anchorTabId ? 'kept-open' : await this.deps.closeWork(item.workingTabId,owner);
      await this.commit(draft=>{this.row(draft)!.tabCleanup=cleanup;});
      this.images.delete(`${owner.runId}:${item.key}`); return;
    }
    if(item.step==='done') return;
    if(item.step==='confirm') {await this.confirmSubmission(item,owner,commandId);return;}
    if(item.workingTabId===undefined) throw new AppError('WORK_TAB_MISSING','The processing tab is missing.');
    if(item.step==='description') await this.call(item.workingTabId,{type:'DESCRIBE',goodsId:item.goodsId,productName:item.productName},commandId);
    else if(item.step==='image') await this.call(item.workingTabId,{type:'UPLOAD_MAIN',goodsId:item.goodsId,image:await this.image(item)},commandId);
    else if(['details','variations','offer','safety'].includes(item.step)) {
      const fromTab=({details:1,variations:2,offer:3,safety:4} as const)[item.step as 'details'|'variations'|'offer'|'safety'];
      await this.call(item.workingTabId,{type:'ADVANCE',goodsId:item.goodsId,fromTab},commandId);
    } else if(item.step==='submit') {
      // Intent is already durable. A lost response is handled by confirmation, never another click.
      try {
        const result=await this.deps.send(item.workingTabId,{channel:'top-sales-manager/content',runId:owner.runId,commandId,action:{type:'SUBMIT',goodsId:item.goodsId}});
        if(!result.ok) {
          // Only the adapter's explicit pre-click acknowledgement permits retrying Submit.
          if(result.data?.clicked===false) await this.commit(draft=>{this.row(draft)!.submitAttempted=false;});
          throw result.error ?? new AppError('SUBMIT_FAILED','The page could not submit the product.');
        }
      }
      catch(error) {
        const issue=toIssue(error,'submit');
        if(!this.row()?.submitAttempted) throw error;
        if(!['COMMAND_INTERRUPTED','PAGE_NAVIGATED','MESSAGE_TIMEOUT','WORK_TAB_CLOSED'].includes(issue.code)) throw error;
      }
    }
  }

  private async confirmSubmission(
    item:QueueItem,owner:WorkOwner,commandId:string,timeoutMs=60_000,
    allowManualProductsLookup=false
  ):Promise<void> {
    if(!item.submitAttempted)throw new AppError('SUBMIT_NOT_ATTEMPTED','No Submit attempt is recorded for this item.');
    const deadline=this.deps.now()+timeoutMs;
    let anchorId:number|undefined,refreshedAt=-Infinity;
    const transient=new Set(['COMMAND_INTERRUPTED','PAGE_NAVIGATED','MESSAGE_TIMEOUT','CONTENT_NOT_READY','PAGE_LOAD_TIMEOUT','WORK_TAB_CLOSED']);
    while(this.deps.now()<deadline) {
      if(this.row()?.submitConfirmed)return;
      // Evidence from the OWNED editor's post-Submit watcher or its durable
      // journal is authoritative. A click, redirect, disappearing row, or
      // previous Seller status is never sufficient for automatic Success.
      if(item.workingTabId!==undefined && (
        await this.deps.workTabExists(item.workingTabId,item.goodsId)
        || (allowManualProductsLookup && await this.deps.readSubmissionTab?.(item.workingTabId,owner))
      )) {
        try {
          const result=await this.call(item.workingTabId,{type:'CHECK_SUBMISSION',goodsId:item.goodsId},`${commandId}:work`);
          if(result.data?.evidence?.kind==='success-message' && await this.recordEvidence(
            item.workingTabId,owner.runId,item.goodsId,result.data.evidence,'work'))return;
        }catch(error){if(this.row()?.submitConfirmed)return;if(!transient.has(toIssue(error).code))throw error;}
      }
      if(this.row()?.submitConfirmed)return;
      // Legacy recovery / operator's explicit Check result ONLY. This branch
      // cannot run after a normal Submit. A separate Products page must not be
      // refreshed or searched for each item in a 50-product batch.
      if(allowManualProductsLookup) {
        try {
          const refresh=anchorId===undefined || this.deps.now()-refreshedAt>=10_000;
          if(refresh) {
            anchorId=await this.deps.ensureAnchor(owner.windowId,{
              preferredTabId:anchorId??this.state.anchorTabId,excludeTabId:item.workingTabId,refresh:true
            });
            if(anchorId===item.workingTabId)throw new AppError('ANCHOR_TAB_CONFLICT','The Products verification tab must be separate from the processing tab.');
            refreshedAt=this.deps.now();
            await this.commit(draft=>{draft.anchorTabId=anchorId;});
          }
          const result=await this.call(anchorId!,{type:'CHECK_SUBMISSION',goodsId:item.goodsId,lookup:true},`${commandId}:manual-products`);
          if(result.data?.evidence && await this.recordEvidence(anchorId!,owner.runId,item.goodsId,result.data.evidence,'anchor'))return;
        }catch(error){
          if(this.row()?.submitConfirmed)return;
          if(!transient.has(toIssue(error).code))throw error;
          anchorId=undefined;
        }
      }
      await this.deps.delay(1500);
    }
    throw new AppError('SUBMIT_RESULT_UNKNOWN',
      allowManualProductsLookup
        ?'Submit is still unverified after a read-only Check result. Review the Seller item; no second Submit was sent.'
        :'Submit was attempted, but no explicit confirmation arrived from the Editor. Queue paused safely; use Check result after reviewing the item. Submit will not be repeated.');
  }

  private async recordEvidence(tabId:number,runId:string,goodsId:string,evidence:SubmissionEvidence,source:'work'|'anchor'):Promise<boolean> {
    const matches=(state:AppState):boolean=>{
      const item=this.row(state);
      return Boolean(item && item.submitAttempted && state.runId===runId && item.goodsId===goodsId && evidence.goodsId===goodsId
        && (source==='work'?item.workingTabId===tabId:state.anchorTabId===tabId && item.workingTabId!==tabId));
    };
    if(!matches(this.state) || !['success-message','listing-status'].includes(evidence.kind) || !evidence.text?.trim()) return false;
    // Normal confirmation is editor-scoped. A prior Products-list status is
    // never allowed to mark an item Success through the owned-work channel.
    if(source==='work' && evidence.kind!=='success-message')return false;
    if(!matchesOwnedWorkTab(evidence.url,goodsId)) return false;
    if((source==='anchor' || evidence.kind==='listing-status') && (evidence.kind!=='listing-status' || !isProductsUrl(evidence.url))) return false;
    const date=Date.parse(evidence.observedAt);
    if(!Number.isFinite(date) || date>this.deps.now()+60_000) return false;
    let accepted=false;
    await this.commit(draft=>{
      if(!matches(draft)) return;
      const current=this.row(draft)!;current.submitConfirmed=true;current.evidence={...evidence,text:evidence.text.slice(0,800)};accepted=true;
    });
    return accepted;
  }

  async acceptEvidence(tabId: number, runId: string, goodsId: string, evidence: SubmissionEvidence): Promise<void> {
    await this.ready;
    const item=this.row();
    if(!item || item.workingTabId!==tabId || !await this.deps.workTabExists(tabId,goodsId)) return;
    // Unsolicited events are only trusted from the owned work tab. Anchor
    // evidence is accepted exclusively as the reply to our read-only check.
    await this.recordEvidence(tabId,runId,goodsId,evidence,'work');
  }
  async onTabRemoved(tabId: number): Promise<void> {
    await this.ready; const item=this.row();
    if(!item || item.workingTabId!==tabId || item.status==='Success') return;
    // A removal event can arrive before closeWork returns, including cleanup
    // of an already-submitted item that has no Submit attempt in this run.
    if(item.submitAttempted || item.submitConfirmed) return;
    if(this.state.status==='Running' || this.state.status==='Pausing') await this.fail(item.key,new AppError('WORK_TAB_CLOSED','The processing tab was closed before the run completed.'),item.step);
  }
}

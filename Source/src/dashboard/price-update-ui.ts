import type {PriceItemStatus,PriceUpdateItem,PriceUpdatePlan,PriceUpdateState} from '../seller/price-update-types';
import type {AppState} from '../shared/types';
import {INACTIVE_RESTRICTIONS_VERSION} from '../seller/inactive-restrictions';

export const PRICE_ITEM_LABELS:Record<PriceItemStatus,string>={
  ready:'Sẵn sàng cập nhật',blocked:'Chưa đủ điều kiện',unchanged:'Giá đã đúng',
  pending:'Đã có yêu cầu · Chờ Temu xử lý',running:'Đang cập nhật',
  submitted:'Đã gửi giá · Chờ Temu xử lý',error:'Lỗi · Đã tạm dừng',uncertain:'Chưa rõ kết quả · Cần kiểm tra'
};
export const PRICE_QUEUE_LABELS:Record<PriceUpdateState['status'],string>={
  Idle:'Chưa có bản giá',Ready:'Sẵn sàng',Running:'Đang chạy',Pausing:'Đang tạm dừng',Paused:'Tạm dừng',Completed:'Đã xử lý hết mục đã chọn'
};
export const PRICE_STEP_LABELS:Record<PriceUpdateItem['step'],string>={
  prepare:'Mở form và nhập giá',submit:'Gửi giá',confirm:'Xác nhận điều chỉnh',dismiss:'Đóng thông báo kết quả',done:'Đã xử lý'
};
export function pricePlanIsCurrent(plan:PriceUpdatePlan|undefined):boolean {
  return plan?.inactiveRestrictionsVersion===INACTIVE_RESTRICTIONS_VERSION;
}
export function pricePlanForMall(state:PriceUpdateState|undefined,mallId:string):PriceUpdatePlan|undefined {
  return mallId&&state?.plan?.sellerMallId===mallId?state.plan:undefined;
}
export function initialListingBlocksPrice(state:AppState|undefined):boolean {
  return Boolean(state&&(['Running','Pausing'].includes(state.status)||state.inFlight
    ||state.items.some(item=>item.submitAttempted&&!item.submitConfirmed)));
}
export function priceHasUncertainResult(state:PriceUpdateState|undefined):boolean {
  return Boolean(state?.plan?.items.some(item=>item.status==='uncertain'
    ||!item.evidence&&(item.step==='submit'&&item.submitAttempted||item.step==='confirm'&&item.confirmAttempted)));
}
/** A paused run may still own a price dialog or an unresolved submission. */
export function priceQueueLocksSeller(state:PriceUpdateState|undefined):boolean {
  return Boolean(state&&(['Running','Pausing'].includes(state.status)
    ||state.status==='Paused'&&state.runId||priceHasUncertainResult(state)));
}
export function priceItemLabel(item:PriceUpdateItem):string {
  return item.status==='submitted'&&item.evidence?.kind==='current-price'
    ?'Đã xác minh giá hiện tại':PRICE_ITEM_LABELS[item.status];
}
export function filterPriceItems(items:readonly PriceUpdateItem[],status:string,query:string):PriceUpdateItem[] {
  const needle=query.trim().toLocaleLowerCase('en-US');
  return items.filter(item=>(!status||item.status===status)&&(!needle||
    [item.goodsId,item.skuId,...item.skuIds,item.sourceGoodsId??'',item.productTitle]
      .some(value=>value.toLocaleLowerCase('en-US').includes(needle))));
}
/** Keep user selection through polling; a new preview starts with eligible rows selected. */
export function reconcilePriceSelection(state:PriceUpdateState|undefined,mallId:string,previousKey:string,selected:ReadonlySet<string>):{key:string;selected:Set<string>} {
  const plan=pricePlanForMall(state,mallId);
  if(!plan)return {key:'',selected:new Set()};
  const key=`${mallId}:${plan.id}:${state!.status==='Completed'?'completed':'active'}`;
  if(!['Ready','Completed'].includes(state!.status))return {key,selected:new Set(state!.selectedIds)};
  const ready=new Set(pricePlanIsCurrent(plan)?plan.items.filter(item=>item.status==='ready').map(item=>item.id):[]);
  // The Completed transition changes the selection key exactly once. This
  // chooses untouched rows without overriding subsequent user deselection.
  return {key,selected:key===previousKey?new Set([...selected].filter(id=>ready.has(id))):ready};
}
export function priceControlState(state:PriceUpdateState|undefined,mallId:string,selected:ReadonlySet<string>,busy=false,initialRunning=false) {
  const plan=pricePlanForMall(state,mallId),items=plan?.items??[];
  const selectedReady=items.filter(item=>item.status==='ready'&&selected.has(item.id));
  const uncertain=priceHasUncertainResult(state);
  const paused=state?.status==='Paused';
  const blocked=busy||initialRunning;
  return {
    selectedReady,
    select:!blocked&&pricePlanIsCurrent(plan)&&['Ready','Completed'].includes(state?.status??''),
    start:!blocked&&pricePlanIsCurrent(plan)&&['Ready','Completed'].includes(state?.status??'')&&selectedReady.length>0,
    pause:!busy&&state?.status==='Running',
    resume:!blocked&&Boolean(plan)&&paused&&!uncertain&&!items.some(item=>item.status==='error'),
    retry:!blocked&&Boolean(plan)&&paused&&!uncertain&&items.some(item=>item.status==='error'),
    check:!blocked&&Boolean(plan)&&paused&&uncertain,
    reset:!blocked&&Boolean(plan)&&!['Running','Pausing'].includes(state?.status??'')&&!uncertain&&!items.some(item=>item.submitAttempted&&!item.evidence||item.evidence&&item.step!=='done')
  };
}

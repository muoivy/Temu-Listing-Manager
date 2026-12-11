import {PriceUpdateEngine} from './price-update-engine';
import type {QueueEngine} from './engine';
import {chromeDependencies} from './chrome-gateway';
import {requireSellerShopTab} from './seller-mall-sync';
import {listingsForMall,productsAll} from '../database/indexed-db';
import {buildPriceUpdatePlan} from '../seller/price-update-plan';
import {INACTIVE_RESTRICTIONS_VERSION} from '../seller/inactive-restrictions';
import type {SellerOperationSnapshot} from '../seller/operations';
import {PRICE_UPDATE_STORAGE_KEY} from '../seller/price-update-types';
import type {PriceUpdatePlan,PriceUpdateState} from '../seller/price-update-types';
import {basePriceForLibraryProduct,COMPETITOR_PRICING_SETTINGS_KEY,DEFAULT_COMPETITOR_PRICING,validateCompetitorPricingSettings} from '../pricing/competitor';
import type {CompetitorPricingAssumptions} from '../pricing/competitor';
import {AppError} from '../shared/errors';

/** Reuses the existing verified Seller connection; price progress has its own durable key. */
export class PriceUpdateService {
  readonly engine:PriceUpdateEngine;

  constructor(private readonly initial:QueueEngine) {
    this.engine=new PriceUpdateEngine({
      load:async()=>{const saved=await chrome.storage.local.get(PRICE_UPDATE_STORAGE_KEY);return saved[PRICE_UPDATE_STORAGE_KEY];},
      save:async(state)=>{await chrome.storage.local.set({[PRICE_UPDATE_STORAGE_KEY]:state});},
      verify:async(plan)=>this.verify(plan),
      // The price engine verifies this context immediately before/after send.
      // Keep pre-send failures from the gateway's clicked:false result intact.
      send:(plan,runId,commandId,action)=>chromeDependencies.send(plan.tabId,
        {channel:'top-sales-manager/content',runId,commandId,action}),
      lease:job=>chromeDependencies.lease(job),
      delay:ms=>new Promise<void>(resolve=>setTimeout(resolve,ms)),
      now:()=>Date.now(),
      uuid:()=>crypto.randomUUID(),
      timing:async()=>(await initial.snapshot()).timing
    });
  }

  private async verify(plan:PriceUpdatePlan):Promise<void> {
    const listing=await this.initial.snapshot();
    if(['Running','Pausing'].includes(listing.status)||listing.inFlight
      ||listing.items.some(item=>item.submitAttempted&&!item.submitConfirmed))
      throw new AppError('INITIAL_LISTING_ACTIVE','Hoàn tất hoặc tạm dừng hàng đợi Chỉnh sửa sản phẩm trước khi cập nhật giá.');
    await requireSellerShopTab({tabId:plan.tabId,windowId:plan.windowId,sellerMallId:plan.sellerMallId});
  }

  async assertOtherOperationAllowed():Promise<void> {
    const price=await this.engine.snapshot();
    if(['Running','Pausing','Paused'].includes(price.status))
      throw new AppError('PRICE_UPDATE_ACTIVE','Hàng đợi giá đang chạy hoặc cần xử lý. Hoàn tất hàng đợi giá trước khi chuyển thao tác Seller.');
  }

  private async settings():Promise<CompetitorPricingAssumptions> {
    const stored=await chrome.storage.local.get(COMPETITOR_PRICING_SETTINGS_KEY);
    if(stored[COMPETITOR_PRICING_SETTINGS_KEY]===undefined)return {...DEFAULT_COMPETITOR_PRICING};
    try{return validateCompetitorPricingSettings(stored[COMPETITOR_PRICING_SETTINGS_KEY]);}
    catch{throw new AppError('PRICE_SETTINGS_INVALID','Thiết lập giá không hợp lệ. Mở Bảng tính giá và lưu lại trước khi cập nhật Seller.');}
  }

  async prepare(snapshot:SellerOperationSnapshot):Promise<PriceUpdateState> {
    await this.assertOtherOperationAllowed();
    const [history,sources,settings,state]=await Promise.all([
      listingsForMall(snapshot.sellerMallId),productsAll(),this.settings(),this.engine.snapshot()
    ]);
    const plan=buildPriceUpdatePlan(snapshot,history,sources,settings,state.receipts);
    await this.verify(plan);
    return this.engine.prepare(plan);
  }

  async start(planId:string,itemIds:string[]):Promise<PriceUpdateState> {
    const state=await this.engine.snapshot();
    const plan=state.plan;
    if(!plan||plan.id!==planId)throw new AppError('PRICE_PLAN_CHANGED','Bảng giá xem trước đã thay đổi. Tải lại danh sách Inactive.');
    if(plan.inactiveRestrictionsVersion!==INACTIVE_RESTRICTIONS_VERSION)
      throw new AppError('PRICE_INACTIVE_RESCAN_REQUIRED',
        'Bảng giá cũ chưa kiểm tra Review blocked reason và giá đề xuất Apply. Hãy quét lại tab Inactive trước khi gửi giá.');
    await this.verify(plan);
    const [settings,sources,history]=await Promise.all([this.settings(),productsAll(),listingsForMall(plan.sellerMallId)]);
    if(JSON.stringify(settings)!==JSON.stringify(plan.settings))
      throw new AppError('PRICE_PLAN_STALE','Thiết lập giá đã thay đổi. Bấm Cập nhật giá để tải lại bảng xem trước.');
    if(!Array.isArray(itemIds)||!itemIds.length||itemIds.some(id=>typeof id!=='string'))
      throw new AppError('PRICE_SELECTION_INVALID','Chọn ít nhất một dòng đủ điều kiện trong bảng giá.');
    const sourceMap=new Map(sources.map(source=>[source.key,source]));
    for(const id of itemIds){
      const item=plan.items.find(candidate=>candidate.id===id);
      if(!item?.sourceKey)throw new AppError('PRICE_SELECTION_INVALID','Mục đã chọn không thuộc bảng giá hiện tại.');
      const source=sourceMap.get(item.sourceKey);
      const matches=history.filter(receipt=>receipt.sellerMallId===plan.sellerMallId&&receipt.targetGoodsId===item.goodsId);
      if(!source||matches.length!==1||matches[0]!.legacyImported!==false||matches[0]!.sourceKey!==source.key)
        throw new AppError('PRICE_MAPPING_CHANGED','Liên kết nguồn/Seller đã thay đổi hoặc thiếu dữ liệu. Tải lại bảng giá trước khi chạy.');
      const current=basePriceForLibraryProduct(source.price,source.pricing?.manualBasePrice,settings);
      if(current.value!==item.newBasePrice)
        throw new AppError('PRICE_PLAN_STALE','Giá Base đề xuất đã thay đổi sau khi xem trước. Tải lại bảng giá trước khi chạy.');
    }
    return this.engine.start(planId,itemIds);
  }
}

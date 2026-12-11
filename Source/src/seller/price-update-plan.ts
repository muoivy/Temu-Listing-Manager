/** Build an inspectable price plan from the exact Initial Listing relationship.
 * A matching title alone never creates an association or authorizes a write. */
import {AppError} from '../shared/errors';
import type {ListingHistoryRecord,SourceProduct} from '../shared/types';
import {basePriceForLibraryProduct,validateCompetitorPricingSettings} from '../pricing/competitor';
import type {CompetitorPricingAssumptions} from '../pricing/competitor';
import {normalizedListingTitle} from './title-normalize';
import {INACTIVE_RESTRICTIONS_VERSION,inactiveRestrictionsByGoodsId} from './inactive-restrictions';
import type {SellerOperationSnapshot} from './operations';
import type {PriceUpdateItem,PriceUpdatePlan,PriceUpdateReceipt} from './price-update-types';

const id=(value:unknown):value is string=>typeof value==='string'&&/^\d{1,40}$/.test(value);
export function parseSellerBasePrice(value:string):number|null {
  if(typeof value!=='string'||!/^\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/.test(value.trim()))return null;
  const amount=Number(value.replace(/[$,\s]/g,''));
  return Number.isFinite(amount)&&amount>0&&amount<=1_000_000?amount:null;
}
export function buildPriceUpdatePlan(
  snapshot:SellerOperationSnapshot,receipts:ListingHistoryRecord[],sources:SourceProduct[],
  settings:CompetitorPricingAssumptions,priceReceipts:PriceUpdateReceipt[]=[],now=Date.now()
):PriceUpdatePlan {
  if(snapshot?.operation!=='price'||snapshot.view!=='Inactive'||!snapshot.complete||!snapshot.mallIdVerified
    ||!id(snapshot.sellerMallId)||!Number.isSafeInteger(snapshot.tabId)||snapshot.tabId<=0
    ||!Number.isSafeInteger(snapshot.windowId)||snapshot.windowId<0||!Number.isFinite(Date.parse(snapshot.capturedAt)))
    throw new AppError('PRICE_SNAPSHOT_INVALID','Cần quét đầy đủ Inactive của shop đã xác minh trước khi lập bảng giá.');
  if(!Number.isFinite(now)||Date.parse(snapshot.capturedAt)>now+60_000)
    throw new AppError('PRICE_SNAPSHOT_INVALID','Thời điểm dữ liệu Seller không hợp lệ; hãy quét lại.');
  const config=validateCompetitorPricingSettings(settings);
  const byTarget=new Map<string,ListingHistoryRecord[]>(),bySource=new Map<string,SourceProduct[]>();
  const goodsRows=new Map<string,number>();
  const restrictedGoods=inactiveRestrictionsByGoodsId(snapshot.products);
  for(const r of receipts){
    if(r.sellerMallId!==snapshot.sellerMallId)continue;
    const group=byTarget.get(r.targetGoodsId)??[];group.push(r);byTarget.set(r.targetGoodsId,group);
  }
  for(const p of sources){const group=bySource.get(p.key)??[];group.push(p);bySource.set(p.key,group);}
  for(const row of snapshot.products)goodsRows.set(row.goodsId,(goodsRows.get(row.goodsId)??0)+1);
  const items=snapshot.products.map((row,index):PriceUpdateItem=>{
    const skuId=row.skuIds.length===1?row.skuIds[0]!:'';
    const item:PriceUpdateItem={id:`${snapshot.sellerMallId}:${row.goodsId}:${skuId||'NO_SKU'}:${index}`,
      goodsId:row.goodsId,skuId,skuIds:[...row.skuIds],productTitle:row.productTitle,
      oldBasePrice:parseSellerBasePrice(row.basePrice),newBasePrice:null,page:row.page,
      status:'blocked',reason:'',step:'prepare',submitAttempted:false,confirmAttempted:false};
    const block=(reason:string)=>{item.reason=reason;return item;};
    const restricted=restrictedGoods.get(row.goodsId);
    if(restricted)return block(restricted.reason);
    if(goodsRows.get(row.goodsId)!==1||row.skuIds.length>1)
      return block('Sản phẩm có nhiều SKU. Popup có thể áp giá cho các SKU cùng màu; cần xác minh nhóm trước khi tự cập nhật.');
    if(!id(row.goodsId)||!id(skuId))return block('Thiếu Goods ID hoặc SKU ID rõ ràng; chưa thể chọn đúng dòng giá.');
    const links=byTarget.get(row.goodsId)??[];
    if(!links.length)return block('Chưa có liên kết Initial Listing đã xác nhận cho Goods ID này trong shop hiện tại.');
    if(links.length!==1)return block('Có nhiều liên kết nguồn cùng trỏ tới Goods ID này; cần kiểm tra mapping.');
    const link=links[0]!;
    if(link.legacyImported!==false||!Number.isFinite(Date.parse(link.submittedAt)))
      return block('Liên kết cũ hoặc chưa có bằng chứng Submit xác nhận; cần kiểm tra mapping.');
    if(!id(link.sourceGoodsId)||!/^\d{1,40}:\d{1,40}$/.test(link.sourceKey)
      ||link.sourceKey.split(':')[1]!==link.sourceGoodsId)
      return block('Khóa sản phẩm nguồn trong lịch sử không hợp lệ.');
    item.sourceKey=link.sourceKey;item.sourceGoodsId=link.sourceGoodsId;
    const sourceRows=bySource.get(link.sourceKey)??[];
    if(sourceRows.length!==1)return block(sourceRows.length?'Khóa nguồn bị trùng; cần kiểm tra Thư viện.':'Sản phẩm nguồn không còn trong Thư viện; chưa có Base để áp dụng.');
    const source=sourceRows[0]!;
    if(source.sourceGoodsId!==link.sourceGoodsId||source.key!==`${source.mallId}:${source.sourceGoodsId}`)
      return block('Goods ID nguồn không khớp khóa đã lưu.');
    const expected=normalizedListingTitle(link.submittedTitle||source.title);
    if(!expected||!normalizedListingTitle(row.productTitle)||expected!==normalizedListingTitle(row.productTitle))
      return block('Tên Seller khác tên đã Submit; kiểm tra sản phẩm trước khi cập nhật giá.');
    try{
      const base=basePriceForLibraryProduct(source.price,source.pricing?.manualBasePrice,config);
      item.newBasePrice=base.value;
      if(base.origin!=='missing')item.priceOrigin=base.origin;
    }catch{return block('Giá Base đề xuất không hợp lệ; kiểm tra giá nhập tay hoặc thiết lập tính giá.');}
    if(item.newBasePrice===null)return block('Chưa có Giá Base đề xuất hợp lệ từ sản phẩm nguồn.');
    if(row.status!=='Inactive')return block('Dòng Seller không ở trạng thái Inactive.');
    if(item.oldBasePrice===null)return block('Không đọc được một giá Base hiện tại hợp lệ.');
    const previous=priceReceipts.filter(r=>r.sellerMallId===snapshot.sellerMallId&&r.goodsId===row.goodsId&&r.skuId===skuId)
      .sort((a,b)=>Date.parse(b.recordedAt)-Date.parse(a.recordedAt))[0];
    if(previous&&!(row.priceApproved&&item.oldBasePrice===previous.newBasePrice)){
      item.status='pending';item.reason=`Đã gửi giá $${previous.newBasePrice.toFixed(2)}; chờ Temu xử lý. Không gửi lặp.`;return item;
    }
    if(!row.priceApproved||/in process|under review|pending review|reviewing/i.test(row.substatus))
      return block('Giá Seller chưa có tích xanh hoặc đang chờ xử lý; kiểm tra trên Temu.');
    if(item.oldBasePrice===item.newBasePrice){item.status='unchanged';item.reason='Giá Seller đã bằng Giá Base đề xuất.';return item;}
    item.status='ready';item.reason='Đã khớp nguồn, shop và SKU; sẵn sàng gửi giá Base đề xuất.';return item;
  });
  return {id:crypto.randomUUID(),sellerMallId:snapshot.sellerMallId,tabId:snapshot.tabId,windowId:snapshot.windowId,
    capturedAt:snapshot.capturedAt,inactiveRestrictionsVersion:INACTIVE_RESTRICTIONS_VERSION,settings:{...config},items};
}

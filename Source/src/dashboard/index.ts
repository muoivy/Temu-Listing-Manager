import type {SellerOperationSnapshot} from '../seller/operations';
import {sellerWorkflowStage,SELLER_WORKFLOW_LABELS,SELLER_WORKFLOW_OPTIONS,filterSellerWorkflow,workflowCounts} from '../seller/operations-workflow';
import type {AppState,SourceProduct,DashboardRequest,DashboardResponse,DashboardCommand,SellerTarget} from '../shared/types';
import {STEP_LABELS} from '../shared/config';
import {QUEUE_STATE_VI,ITEM_STATE_VI,SCAN_STATE_VI,issueVi,noticeVi} from '../shared/ui-vi';
import {imageOriginPattern} from '../assets/paths';
import {basePriceForLibraryProduct,validateBaseOverride,validateCompetitorPricingSettings,COMPETITOR_PRICING_SETTINGS_KEY,DEFAULT_COMPETITOR_PRICING} from '../pricing/competitor';
import type {CompetitorPricingAssumptions} from '../pricing/competitor';
import {PRICE_ITEM_LABELS,PRICE_QUEUE_LABELS,PRICE_STEP_LABELS,initialListingBlocksPrice,pricePlanForMall,pricePlanIsCurrent,priceQueueLocksSeller,priceItemLabel,filterPriceItems,reconcilePriceSelection,priceControlState} from './price-update-ui';
import {LIBRARY_PAGE_SIZE,paginate,pageNumbers} from './pagination';
import {chooseSellerProductsTab} from './seller-session-selection';
import {initialTargetPreviewRows,filterInitialTargetRows} from './initial-target-preview';
import {initialQueueOverlayByGoodsId} from './initial-queue-overlay';
import {attachGalleryManager} from './gallery-manager';
import {galleryForProduct,selectedGalleryForProduct} from '../database/product-merge';
import {DEFAULT_LIBRARY_FILTERS,filterLibraryProducts,sortLibraryProducts,readOptionalNumber,type LibraryFilters,type LibrarySort,type SoldFilter,type ListingFilter} from '../library/filter-sort';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
let latest:DashboardResponse={ok:true};let allProducts:SourceProduct[]=[];let visibleProducts:SourceProduct[]=[];let pageProducts:SourceProduct[]=[];
let libraryPage=1;
let competitorSettings:CompetitorPricingAssumptions={...DEFAULT_COMPETITOR_PRICING};
const chosen=new Set<string>();
// Independent, transient checkbox selection for deleting research rows.
// Never mix it with the durable Seller listing selection.
const deleteChosen=new Set<string>();let deleteMode=false;
let galleryManager:ReturnType<typeof attachGalleryManager>|undefined;
let selectedShop='';let sellerMallId='';let submittedIds=new Set<string>();let busy=false;let lastFingerprint='';
let sellerOpsSnapshot:SellerOperationSnapshot|undefined;let sellerOpsPage=1;
let lastInlineQueueRevision='';
let priceViewActive=false;let priceSelectionKey='';let lastPriceRevision='';
const priceChosen=new Set<string>();
let sellerWorkspaceChosenByUser=false;
/** The initial Seller target preview is derived from the existing saved Queue
 * targets. It does not create another listing queue or another scan command. */
let initialSellerPreview:{sellerMallId:string;shopLabel:string;tabId:number;targets:SellerTarget[];
  /** A persisted Queue can outlive its complete Seller scan snapshot. */
  scan?:NonNullable<DashboardResponse['sellerScan']>;view?:'Incomplete'|'Inactive'}|undefined;
let sellerOpsStage='';let sellerOpsQuery='';
type LinkedSellerTab=NonNullable<DashboardResponse['sellerTabs']>[number];
let sellerTabsCache:LinkedSellerTab[]=[];
let activeSellerTabId:number|undefined;
const selectedSellerTab=()=>sellerTabsCache.find(tab=>tab.id===activeSellerTabId && tab.identity);
const selectedSellerMall=()=>selectedSellerTab()?.identity;
const SELLER_OP_PAGE_SIZE=25;
// Three workspace actions share one UI. The initial action calls SCAN_SELLER,
// but only the original confirmed Start button may create an editing batch.
const SELLER_ACTION_BUTTONS=['ops-initial','ops-inactive-edit','ops-price'] as const;
type SellerActionButton=typeof SELLER_ACTION_BUTTONS[number];
const selectedKey='topSalesManagerDashboardSelection';
const isSubmitted=(p:SourceProduct)=>submittedIds.has(p.sourceGoodsId);
const formatN=(n:number)=>new Intl.NumberFormat('en-US').format(n);
const txt=(id:string,value:unknown)=>{$<HTMLElement>(id).textContent=String(value??'');};
const message=(value:string,kind:'normal'|'error'|'success'='normal')=>{
  const node=$<HTMLElement>('banner');node.textContent=value;node.className='banner'+(kind==='normal'?'':` ${kind}`);
};
const safeHref=(value:string):string=>{try{const u=new URL(value);return u.protocol==='https:'&&(u.hostname==='temu.com'||u.hostname.endsWith('.temu.com'))?u.href:'';}catch{return '';}};
const elem=(tag:string,cls?:string,text?:string):HTMLElement=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
const saveChosen=()=>{void chrome.storage.local.set({[selectedKey]:[...chosen]});};
async function send(command:DashboardCommand):Promise<DashboardResponse> {
  try{
    const response=await chrome.runtime.sendMessage({channel:'top-sales-manager/dashboard',command} satisfies DashboardRequest) as DashboardResponse;
    if(!response||typeof response.ok!=='boolean')throw new Error('Không nhận được phản hồi từ extension. Hãy tải lại extension.');
    if(!response.ok)throw new Error(issueVi(response.error?.code,response.error?.message));
    return response;
  }catch(error){throw new Error(error instanceof Error?error.message:String(error));}
}
async function action(fn:()=>Promise<void>):Promise<void> {
  if(busy)return;busy=true;disableButtons();
  try{await fn();}catch(error){message(error instanceof Error?error.message:String(error),'error');}
  finally{busy=false;disableButtons();}
}
function disableButtons():void {
  const s=latest.state;
  const running=s?.status==='Running'||s?.status==='Pausing';
  const priceLocked=priceQueueLocksSeller(latest.priceUpdate);
  const bound=Boolean(selectedSellerMall());
  const correctBatch=!s?.sellerMallId || s.sellerMallId===sellerMallId;
  for(const id of ['reload-seller-tabs','ops-initial','ops-inactive-edit','ops-price'])
    $<HTMLButtonElement>(id).disabled=busy||running||(priceLocked&&id!=='ops-price')||(id==='reload-seller-tabs'&&['Paused','Ready'].includes(s?.status??''))||(id!=='reload-seller-tabs'&&!bound);
  for(const id of ['scan-all','start','reset','save-delays','backup','export-log'])
    ($<HTMLButtonElement>(id)).disabled=busy||(id==='scan-all'&&latest.scan?.status==='running')||((id==='start'||id==='reset')&&running)||(id==='start'&&!bound);
  $<HTMLButtonElement>('start').disabled ||= priceLocked;
  $<HTMLButtonElement>('pause').disabled=busy||s?.status!=='Running';
  $<HTMLButtonElement>('resume').disabled=busy||priceLocked||!correctBatch||s?.status!=='Paused'||s.items.some(i=>i.status==='Error');
  $<HTMLButtonElement>('retry').disabled=busy||priceLocked||!correctBatch||s?.status!=='Paused'||!s.items.some(i=>i.status==='Error'&&!i.submitAttempted);
  $<HTMLButtonElement>('check-result').disabled=busy||priceLocked||!correctBatch||s?.status!=='Paused'||!s.items.some(i=>i.submitAttempted&&!i.submitConfirmed&&i.status==='Error');
  const deleteBlocked=priceLocked||['Running','Pausing','Paused','Ready'].includes(s?.status??'')||latest.scan?.status==='running';
  $<HTMLButtonElement>('delete-mode').disabled=busy||deleteBlocked;
  $<HTMLButtonElement>('delete-selected').disabled=busy||deleteBlocked||!deleteMode||deleteChosen.size===0;
  // A saved checkpoint must be resumed/retried, never overwritten by a new Start.
  $<HTMLButtonElement>('start').disabled ||= deleteMode||!correctBatch||Boolean(s?.batchId&&['Running','Pausing','Ready','Paused'].includes(s.status));
  const opsRows=priceViewActive?filterPriceItems(pricePlanForMall(latest.priceUpdate,sellerMallId)?.items??[],sellerOpsStage,sellerOpsQuery):sellerOpsSnapshot
    ?filterSellerWorkflow(sellerOpsSnapshot.products,sellerOpsStage,sellerOpsQuery)
    :initialSellerPreview?filterInitialTargetRows(initialTargetPreviewRows(initialSellerPreview.targets),sellerOpsQuery):[];
  const opsTotalPages=Math.max(1,Math.ceil(opsRows.length/SELLER_OP_PAGE_SIZE));
  $<HTMLButtonElement>('ops-prev').disabled=busy||sellerOpsPage<=1;
  $<HTMLButtonElement>('ops-next').disabled=busy||sellerOpsPage>=opsTotalPages;
  renderPriceControls();
}
function currentFilters():LibraryFilters {
  return {
    shopId:selectedShop,
    query:$<HTMLInputElement>('search-products').value,
    sold:$<HTMLSelectElement>('sold-filter').value as SoldFilter,
    minimumSold:readOptionalNumber($<HTMLInputElement>('minimum-sold').value),
    minimumPrice:readOptionalNumber($<HTMLInputElement>('minimum-price').value),
    maximumPrice:readOptionalNumber($<HTMLInputElement>('maximum-price').value),
    listing:$<HTMLSelectElement>('listing-filter').value as ListingFilter,
    sort:$<HTMLSelectElement>('sort-products').value as LibrarySort
  };
}
function filtered():SourceProduct[] {
  const filters=currentFilters();
  const invalid=filters.minimumPrice!==null && filters.maximumPrice!==null && filters.minimumPrice>filters.maximumPrice;
  const warning=$<HTMLElement>('filter-warning');
  warning.hidden=!invalid;
  warning.textContent=invalid?'Giá thấp nhất không được lớn hơn giá cao nhất. Hãy sửa khoảng giá để xem kết quả.':'';
  return invalid?[]:filterLibraryProducts(allProducts,filters,submittedIds);
}
function updateFilterSummary():void {
  const soldCount=visibleProducts.filter(p=>p.sold>0).length;
  const pricedCount=visibleProducts.filter(p=>typeof p.price==='number'&&Number.isFinite(p.price)).length;
  txt('filter-summary',`${formatN(visibleProducts.length)} phù hợp / ${formatN(allProducts.length)} tổng cộng · ${formatN(soldCount)} có lượt bán · ${formatN(pricedCount)} có giá`);
}
function updateSelectedCount():void {
  let selectionChanged=false;
  const allowedKeys=new Set(allProducts.filter(p=>!isSubmitted(p)).map(p=>p.key));
  for(const key of [...chosen])if(!allowedKeys.has(key)){chosen.delete(key);selectionChanged=true;}
  if(selectionChanged)saveChosen();
  const validKeys=new Set(allProducts.map(p=>p.key));
  for(const key of [...deleteChosen])if(!validKeys.has(key))deleteChosen.delete(key);
  const count=chosen.size;txt('stat-selected',formatN(count));
  txt('selection-badge',deleteMode?`${deleteChosen.size} sẽ xóa`:`${count} đã chọn`);
  txt('library-selection-hint',deleteMode
    ? 'Chế độ xóa: chọn sản phẩm trên mọi trang theo bộ lọc hiện tại. Các lựa chọn này KHÔNG dùng để đăng bán.'
    : 'Chế độ đăng bán: Chọn tất cả kết quả lọc sẽ chọn trên mọi trang. Những mục đã chọn vẫn được giữ khi thay đổi bộ lọc.');
  txt('delete-mode',deleteMode?'Hủy xóa':'Xóa sản phẩm');
  txt('delete-selected',`Xóa mục đã chọn (${deleteChosen.size})`);
  $<HTMLButtonElement>('delete-selected').hidden=!deleteMode;

  txt('start',`Đăng lên shop của tôi (${count})`);
  const visible=deleteMode?pageProducts:pageProducts.filter(p=>!isSubmitted(p)&&Boolean(p.imageUrl));
  const selected=deleteMode?deleteChosen:chosen;
  const check=$<HTMLInputElement>('select-visible');check.checked=Boolean(visible.length)&&visible.every(p=>selected.has(p.key));check.indeterminate=visible.some(p=>selected.has(p.key))&&!check.checked;
  check.title=deleteMode?'Chọn sản phẩm đã quét trong trang để xóa':'Chọn sản phẩm có thể đăng trong trang này';
  disableButtons();
}
function renderProducts():void {
  visibleProducts=filtered();
  updateFilterSummary();
  const pageView=paginate(visibleProducts,libraryPage,LIBRARY_PAGE_SIZE);
  libraryPage=pageView.page;pageProducts=pageView.rows;
  const body=$<HTMLTableSectionElement>('product-rows');body.replaceChildren();
  if(!visibleProducts.length){const row=elem('tr'),td=elem('td','empty','Không có sản phẩm phù hợp. Hãy quét shop đối thủ hoặc điều chỉnh bộ lọc.');td.setAttribute('colspan','7');row.append(td);body.append(row);}
  const fragment=document.createDocumentFragment();
  for(const p of pageProducts){
    const tr=elem('tr','library-item-row');
    const t1=elem('td'),box=document.createElement('input');box.type='checkbox';
    box.checked=deleteMode?deleteChosen.has(p.key):(chosen.has(p.key)&&!isSubmitted(p));
    tr.classList.toggle('is-selected',box.checked);
    tr.classList.toggle('is-submitted',isSubmitted(p));
    box.disabled=!deleteMode&&(isSubmitted(p)||!p.imageUrl);
    box.title=deleteMode?'Chọn để xóa khỏi Thư viện sản phẩm':box.disabled?'Không thể đăng sản phẩm này vào shop hiện tại':'Chọn để đăng lên Seller';
    box.setAttribute('aria-label',`Chọn sản phẩm: ${p.title}`);
    box.addEventListener('change',()=>{
      const selected=deleteMode?deleteChosen:chosen;
      box.checked?selected.add(p.key):selected.delete(p.key);
      tr.classList.toggle('is-selected',box.checked);
      if(!deleteMode)saveChosen();updateSelectedCount();
    });t1.append(box);
    // Library cards stay within the existing Seller-compatible table.
    // Keep product actions inline: a gallery button must not stretch to a full-width row.
    const t2=elem('td','library-product-column'),flex=elem('div','product-cell'),image=document.createElement('img');
    image.className='thumb';image.alt='';image.loading='lazy';image.referrerPolicy='no-referrer';
    try{if(p.imageUrl.startsWith('https://'))image.src=p.imageUrl;}catch{/* Keep placeholder */}
    const copy=elem('div','product-copy');const link=document.createElement('a');link.className='product-title';link.textContent=p.title;link.title=p.title;
    const href=safeHref(p.productUrl);if(href){link.href=href;link.target='_blank';link.rel='noopener noreferrer';}else link.removeAttribute('href');
    const meta=elem('div','library-product-meta');
    meta.append(elem('span','library-shop-name',p.shopName),elem('span','library-meta-separator','·'),elem('span','product-id',`Goods ID ${p.sourceGoodsId}`));
    const tools=elem('div','library-product-tools');
    if(p.captureMethod==='product-detail')tools.append(elem('span','capture-source-badge','Get từ chi tiết'));
    const galleryCount=galleryForProduct(p).length;
    if(galleryCount){
      const kept=selectedGalleryForProduct(p).length;
      const galleryButton=document.createElement('button');galleryButton.type='button';galleryButton.className='gallery-open-button';
      galleryButton.innerHTML='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 16 5-5 4 4 3-3 6 6"/></svg>';
      galleryButton.append(document.createTextNode(kept===galleryCount?`${galleryCount} ảnh`:`${kept}/${galleryCount} ảnh`));
      galleryButton.setAttribute('aria-label',`Mở bộ ảnh sản phẩm (${kept} trong ${galleryCount} ảnh được giữ)`);
      galleryButton.title='Xem ảnh, chọn Main Image và loại ảnh không cần dùng khi Listing';
      galleryButton.addEventListener('click',()=>galleryManager?.open(p));
      tools.append(galleryButton);
    }
    copy.append(link,meta,tools);flex.append(image,copy);t2.append(flex);
    const t3=elem('td','sold',p.soldText||(p.sold>0?`${formatN(p.sold)} đã bán`:'—'));
    if(!p.soldText&&p.sold===0)t3.title='Sản phẩm đối thủ không hiển thị số lượt bán.';
    const hasPrice=typeof p.price==='number'&&Number.isFinite(p.price);
    const tPrice=elem('td',hasPrice?'price':'price missing',hasPrice?(p.priceText||new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(p.price!)):'—');
    if(!hasPrice)tPrice.title='Chưa lưu được giá. Hãy quét lại shop để lấy giá đang hiển thị.';
    const computed=basePriceForLibraryProduct(p.price,p.pricing?.manualBasePrice,competitorSettings);
    const tSuggested=elem('td','suggested-base-cell');
    const control=elem('div','base-input-wrap');
    const dollar=elem('span','base-dollar','$');
    const input=document.createElement('input');
    input.type='number';input.min='0.01';input.max='1000000';input.step='0.01';input.inputMode='decimal';
    input.className='base-price-input'+(computed.origin==='manual'?' manual':'');
    input.value=computed.value===null?'':computed.value.toFixed(2);
    input.placeholder='—';input.title=computed.origin==='manual'?'Giá Base đã nhập thủ công.':computed.origin==='estimated'?'Giá Base cần nhập Seller, tính theo promotion và phí trong thiết lập giá đối thủ đã lưu; làm tròn lên 2 chữ số, chưa đối chiếu giá vốn.':'Không thể ước tính tự động; nhập giá Base thủ công nếu biết.';
    input.setAttribute('aria-label',`Giá Base đề xuất cho ${p.title}`);
    input.addEventListener('change',()=>{void action(async()=>{
      const raw=input.value.trim();const next=raw===''?null:validateBaseOverride(Number(raw));
      await send({type:'SET_SUGGESTED_BASE',sourceKey:p.key,basePrice:next});
      await refresh();message(next===null?'Đã đưa giá Base đề xuất về chế độ tự tính.':'Đã lưu giá Base nhập thủ công.','success');
    });});
    control.append(dollar,input);tSuggested.append(control);
    const notes=elem('div','base-price-meta');
    const origin=elem('span',`base-origin ${computed.origin}`,computed.origin==='manual'?'Thủ công':computed.origin==='estimated'?'Ước tính':'Chưa có ước tính');
    const reset=document.createElement('button');reset.type='button';reset.className='base-reset';reset.textContent='Tự tính';
    reset.title='Xóa giá nhập tay và dùng giá ước tính từ đối thủ.';
    reset.disabled=computed.origin!=='manual';
    reset.addEventListener('click',()=>{void action(async()=>{
      await send({type:'SET_SUGGESTED_BASE',sourceKey:p.key,basePrice:null});
      await refresh();message('Đã đưa giá Base đề xuất về chế độ tự tính.','success');
    });});
    notes.append(origin,reset);tSuggested.append(notes);
    const directOnly=p.captureMethod==='product-detail'&&p.rank===0;
    const t4=elem('td','rank',directOnly?'Get':`#${p.rank}`);
    t4.title=directOnly?'Được Get trực tiếp từ trang chi tiết sản phẩm.':'Thứ tự sản phẩm trên shop tại lần quét gần nhất.';
    const t5=elem('td'),status=elem('span',isSubmitted(p)?'pill used':!p.imageUrl?'pill warn':'pill',isSubmitted(p)?'Đã Submit':!p.imageUrl?'Thiếu hình ảnh':'Có thể đăng');t5.append(status);
    tr.append(t1,t2,t3,tPrice,tSuggested,t4,t5);fragment.append(tr);
  }
  body.append(fragment);
  txt('list-count',`Đang hiển thị ${pageView.from}–${pageView.to} / ${formatN(pageView.total)} sản phẩm${selectedShop?' của shop này':''}. ${formatN(deleteMode?deleteChosen.size:chosen.size)} đã chọn ${deleteMode?'để xóa':'để đăng'} trên tất cả trang.`);
  renderLibraryPagination(pageView.page,pageView.totalPages);
  updateSelectedCount();
}
/** Pagination never changes checkbox selection, shop filter, or listing queue. */
function renderLibraryPagination(page:number,totalPages:number):void {
  const container=$<HTMLElement>('library-page-numbers');container.replaceChildren();
  $<HTMLButtonElement>('library-prev').disabled=page===1;
  $<HTMLButtonElement>('library-next').disabled=page===totalPages;
  txt('library-page-status',`Trang ${page} / ${totalPages} · ${LIBRARY_PAGE_SIZE} sản phẩm/trang`);
  for(const n of pageNumbers(page,totalPages)){
    if(n==='...'){container.append(elem('span','page-ellipsis','…'));continue;}
    const button=document.createElement('button');button.type='button';button.textContent=String(n);
    button.className='button page-number'+(n===page?' current':'');
    if(n===page)button.setAttribute('aria-current','page');
    button.addEventListener('click',()=>goLibraryPage(n));container.append(button);
  }
}
function goLibraryPage(page:number):void {
  libraryPage=page;renderProducts();
  $<HTMLElement>('library-section').scrollIntoView({behavior:'smooth',block:'start'});
}
function renderShops():void {
  const shops=new Map<string,string>();for(const p of allProducts)shops.set(p.mallId,p.shopName);
  const select=$<HTMLSelectElement>('shop-filter'),current=selectedShop;
  select.replaceChildren();select.add(new Option('Tất cả shop đã lưu',''));
  for(const [id,label] of shops)select.add(new Option(`${label} (${id})`,id));
  if(current&&shops.has(current))select.value=current;
  else if(shops.size===1){selectedShop=[...shops.keys()][0]!;select.value=selectedShop;}
  else {selectedShop='';select.value='';}
}
function renderQueue(state?:AppState,targets?:SellerTarget[],scan?:DashboardResponse['sellerScan']):void {
  const eligible=scan?.complete ? (targets?.filter(t=>t.eligible).length??0)
    :state?.batchId && state.sellerMallId===sellerMallId
      ?state.targets.filter(t=>t.eligible).length:0;
  txt('stat-eligible',formatN(eligible));
  txt('target-status',scan?.complete
    ? `${eligible} mục · ${formatN(scan.rowsScanned)} dòng / ${scan.pagesScanned} trang${scan.totalRows!==undefined?` · Tổng ${scan.totalRows}`:''}`
    : state?.batchId && state.sellerMallId===sellerMallId && state.targets.length
      ? `${state.targets.filter(t=>t.eligible).length} mục đã lưu`
      : 'Chưa quét Seller Incomplete.');
  const items=state?.items??[],success=items.filter(i=>i.status==='Success').length,issues=items.filter(i=>i.status==='Error').length;
  txt('stat-submitted',formatN(success));txt('queue-state',`${QUEUE_STATE_VI[state?.status??'Idle']??'Chưa chạy'} · ${items.length} nguồn`);
  txt('queue-note',state?.issue?issueVi(state.issue.code,state.issue.message):noticeVi(state?.notice)||(issues?`${issues} mục lỗi`:'Chọn nguồn rồi đăng lên shop.'));
  const total=items.length,pct=total?success/total*100:0;$<HTMLElement>('progress-bar').style.width=`${pct}%`;
  txt('progress-label',`${success} / ${total} đã Submit · ${state?.skippedTargets.length??0} bỏ qua`);
  const active=items.find(i=>i.status==='Running'||i.status==='Error'||i.status==='Paused');
  txt('step-label',active?`${STEP_LABELS[active.step]}${active.error?' — '+active.error.code:''}`:'Chưa chạy');
  // The Seller Goods ID table is now the only per-item view. Its rows are
  // re-rendered on a changed checkpoint, not on every 4-second Mall sync.
  if(document.activeElement!==$<HTMLInputElement>('step-delay'))$<HTMLInputElement>('step-delay').value=String((state?.timing.stepDelayMs??3000)/1000);
  if(document.activeElement!==$<HTMLInputElement>('item-delay'))$<HTMLInputElement>('item-delay').value=String((state?.timing.itemDelayMs??5000)/1000);
  const revisionKey=JSON.stringify([sellerMallId,state?.batchId,state?.revision,state?.status,
    state?.items.length,state?.skippedTargets.length]);
  if(initialSellerPreview && initialSellerPreview.sellerMallId===sellerMallId &&
    revisionKey!==lastInlineQueueRevision){
    lastInlineQueueRevision=revisionKey;
    renderSellerOperations();
  }
}
function updateOverview(result:DashboardResponse):void {
  // A polling response started before a button action must not restore an older price checkpoint.
  if(latest.priceUpdate&&result.priceUpdate&&result.priceUpdate.revision<latest.priceUpdate.revision)
    result={...result,priceUpdate:latest.priceUpdate};
  latest=result;allProducts=result.products??[];
  synchronizePriceSelection();
  submittedIds=new Set(result.submittedSourceGoodsIds??[]);
  const estimatedFee=competitorSettings.estimatedAddOnUsd.toFixed(2);
  const difference=competitorSettings.targetDifferenceUsd.toFixed(2);
  const formula=competitorSettings.model==='base-plus-add-on'
    ? `Không chạy promotion: Giá Base tự tính = Giá đối thủ - $${estimatedFee} phí cộng thêm dự kiến - $${difference} mức chênh lệch mục tiêu.`
    : `Giá Base trước promotion = (Giá đối thủ - $${estimatedFee} phí cộng thêm dự kiến - $${difference} mức chênh lệch mục tiêu) / (1 - ${competitorSettings.promotionPercent}% promotion shop mình).`;
  txt('competitor-formula-note',formula+' Làm tròn lên 2 chữ số. Chỉ ước tính; giá Temu hiển thị và lợi nhuận thực tế có thể khác. Giữ nguyên giá thủ công; chưa gửi đến Seller Editor.');
  txt('stat-products',formatN(allProducts.length));
  txt('library-mall-status',selectedSellerMall()
    ?`Shop Seller hiện tại: ${selectedSellerMall()!.shopLabel} · Mall ${sellerMallId} (đọc trực tiếp từ Temu). ${submittedIds.size} Goods ID nguồn đã Submit vào shop này.`
    :'Chưa nhận diện Mall ID. Vẫn có thể nghiên cứu sản phẩm nhưng chưa áp dụng trạng thái Đã Submit theo shop; chức năng Seller sẽ tạm khóa.' );
  txt('batch-mall-status',result.state?.batchId?`Mall queue: ${result.state.sellerMallId??'Chưa rõ'}`:'' );
  $<HTMLElement>('batch-mall-status').hidden=!result.state?.batchId;
  const scanLabel=SCAN_STATE_VI[result.scan?.status??'idle']??'Chưa quét';
  const scanDetail=result.scan?.status==='error'
    ?result.scan.message?.slice(0,550)
    :result.scan?.message?`${result.scan.count??0} sản phẩm${result.scan.status==='partial'?' · Kết quả chưa đầy đủ':''}`:'';
  txt('scan-status',`${scanLabel}${scanDetail?` · ${scanDetail}`:''}`);
  $<HTMLElement>('scan-status').classList.toggle('scan-partial',result.scan?.status==='partial');
  const fingerprint=JSON.stringify([competitorSettings,sellerMallId,[...submittedIds].sort().join('|'),allProducts.length,allProducts.map(p=>`${p.key}:${p.scanId}:${p.capturedAt??''}:${p.title}:${p.price??''}:${p.imageUrl}:${p.imageSelection?.updatedAt??''}:${p.pricing?.manualBasePrice??''}`).join('|')]);
  // Do not destroy a focused Base Price input during an asynchronous refresh.
  // The pending fingerprint will be applied after the input loses focus.
  const editingSuggestedBase=document.activeElement instanceof HTMLInputElement && document.activeElement.classList.contains('base-price-input');
  if(fingerprint!==lastFingerprint&&!editingSuggestedBase){renderShops();renderProducts();lastFingerprint=fingerprint;}
  else updateSelectedCount();
  renderQueue(result.state,result.targets,result.sellerScan);
  // Without the removed bottom Queue panel, refresh/reload must still expose
  // Pause/Resume/Retry. Do not auto-display a batch belonging to another Mall.
  if(!sellerWorkspaceChosenByUser && !sellerOpsSnapshot && !initialSellerPreview && !priceViewActive && !priceQueueLocksSeller(result.priceUpdate) &&
    result.state?.batchId && result.state.sellerMallId===sellerMallId && sellerMallId &&
    ['Running','Pausing','Ready','Paused'].includes(result.state.status))
    displaySavedInitialListing(result.state,result.sellerScan,result.targets??[]);
  if(result.state?.batchId && ['Running','Pausing'].includes(result.state.status) &&
    result.state.sellerMallId!==sellerMallId){
    // Keep Pause visible on a live run even during an accidental Switch stores.
    // Do not attach targets from the old Mall to the currently viewed shop.
    sellerOpsSnapshot=undefined;initialSellerPreview=undefined;
    selectSellerAction(result.state?.targetView==='Inactive'?'ops-inactive-edit':'ops-initial');
    txt('seller-ops-status',`CẢNH BÁO: Queue đang chạy thuộc Mall ${result.state.sellerMallId}, không phải shop hiện tại ${sellerMallId||'chưa xác định'}. Hãy Tạm dừng và quay về đúng shop. Không tiếp tục bằng Mall ID khác.`);
    $<HTMLElement>('seller-ops-status').className='seller-ops-status error';
  }
  const priceState=result.priceUpdate;
  const pricePlan=pricePlanForMall(priceState,sellerMallId);
  if(!sellerWorkspaceChosenByUser&&!sellerOpsSnapshot&&!initialSellerPreview&&!priceViewActive&&pricePlan
    &&['Ready','Running','Pausing','Paused','Completed'].includes(priceState!.status))displaySavedPriceUpdate();
  if(priceQueueLocksSeller(priceState)&&priceState?.plan?.sellerMallId!==sellerMallId){
    sellerOpsSnapshot=undefined;initialSellerPreview=undefined;selectSellerAction('ops-price');
    txt('seller-ops-status',`Hàng đợi giá thuộc Mall ${priceState?.plan?.sellerMallId}. Hãy tạm dừng và trở về đúng shop để tiếp tục.`);
    $<HTMLElement>('seller-ops-status').className='seller-ops-status error';
  }
  const priceRevision=JSON.stringify([sellerMallId,priceState?.plan?.id,priceState?.revision,priceState?.status]);
  if(priceViewActive&&priceRevision!==lastPriceRevision){lastPriceRevision=priceRevision;renderSellerOperations();}
  if(result.note&&result.note.includes('Pagination'))message(result.note,'normal');
  disableButtons();
}
async function refresh(showAlert=false):Promise<void> {
  const requestedMall=sellerMallId;
  const response=await send({type:'OVERVIEW',sellerMallId:requestedMall||undefined});
  if(requestedMall!==sellerMallId)return;
  updateOverview(response);
  if(showAlert)message(`Đã cập nhật. ${response.products?.length??0} sản phẩm trong dữ liệu cục bộ.`,'success');
}
async function loadShopTabs():Promise<void> {
  const data=await send({type:'SHOP_TABS'}),select=$<HTMLSelectElement>('shop-tabs'),previous=select.value;
  select.replaceChildren();for(const tab of data.tabs??[])select.add(new Option(`${tab.title.slice(0,65)} — ${new URL(tab.url).hostname}`,String(tab.id)));
  if(previous&&[...select.options].some(o=>o.value===previous))select.value=previous;
  if(!select.options.length)select.add(new Option('Hãy mở tab shop đối thủ Temu',''));
}
function synchronizePriceSelection():void {
  const next=reconcilePriceSelection(latest.priceUpdate,sellerMallId,priceSelectionKey,priceChosen);
  priceSelectionKey=next.key;priceChosen.clear();for(const id of next.selected)priceChosen.add(id);
}
function renderPriceControls():void {
  const state=latest.priceUpdate,plan=pricePlanForMall(state,sellerMallId);
  const initialRunning=initialListingBlocksPrice(latest.state);
  const controls=priceControlState(state,sellerMallId,priceChosen,busy,initialRunning);
  for(const [id,key] of [['price-update-start','start'],['price-update-pause','pause'],['price-update-resume','resume'],
    ['price-update-retry','retry'],['price-update-check','check'],['price-update-reset','reset']] as const)
    $<HTMLButtonElement>(id).disabled=!controls[key];
  for(const id of ['price-select-all','price-clear-selection'])$<HTMLButtonElement>(id).disabled=!controls.select;
  for(const checkbox of document.querySelectorAll<HTMLInputElement>('[data-price-item-id]'))
    checkbox.disabled=!controls.select||plan?.items.find(item=>item.id===checkbox.dataset.priceItemId)?.status!=='ready';
  txt('price-update-start',`Gửi cập nhật giá (${controls.selectedReady.length})`);
  txt('price-update-state',PRICE_QUEUE_LABELS[state?.status??'Idle']);
  const items=plan?.items??[],selected=new Set(['Ready','Completed'].includes(state?.status??'')?[...priceChosen]:state?.selectedIds??[]);
  // Progress belongs to the last submitted batch while Completed; the
  // selection controls meanwhile allow choosing untouched Ready items.
  const progressIds=state?.status==='Completed'?new Set(state.selectedIds):selected;
  const selectedItems=items.filter(item=>progressIds.has(item.id));
  const sent=selectedItems.filter(item=>item.status==='submitted').length;
  txt('price-update-progress',`${sent} / ${selectedItems.length} mục đã xác nhận gửi`);
  $<HTMLElement>('price-update-progress-bar').style.width=`${selectedItems.length?sent/selectedItems.length*100:0}%`;
  const current=items.find(item=>item.id===state?.currentItemId);
  txt('price-update-step',current?`${current.goodsId} · ${PRICE_STEP_LABELS[current.step]}`:'Chưa có bước đang chạy');
  const filteredIds=new Set(filterPriceItems(items,sellerOpsStage,sellerOpsQuery).map(item=>item.id));
  const hidden=selectedItems.filter(item=>!filteredIds.has(item.id)).length;
  txt('price-selection-note',`${selectedItems.length} đã chọn${hidden?` · ${hidden} mục đang ngoài bộ lọc vẫn được giữ trong lựa chọn`:''}`);
  let note=!plan?'Bấm Cập nhật giá để tải Inactive và đối chiếu sản phẩm nguồn.':
    `Mall ${plan.sellerMallId} · Bản giá lúc ${new Date(plan.capturedAt).toLocaleString('vi-VN')}. Giá trong batch được giữ cố định; đổi Base ở Thư viện thì tải lại bản giá trước khi gửi.`;
  if(state?.plan&&state.plan.sellerMallId!==sellerMallId)note=`Hàng đợi giá thuộc Mall ${state.plan.sellerMallId}. Trở về đúng shop để kiểm tra hoặc tiếp tục; Tạm dừng vẫn dùng được khi đang chạy.`;
  else if(state?.issue)note=issueVi(state.issue.code,state.issue.message);
  else if(current?.error)note=issueVi(current.error.code,current.error.message);
  else if(plan&&!pricePlanIsCurrent(plan)&&['Ready','Completed'].includes(state?.status??''))
    note='Bảng giá cũ chưa kiểm tra Review blocked reason và giá đề xuất Apply. Bấm Chỉnh sửa giá (tab Inactive) để quét lại trước khi gửi.';
  else if(state?.status==='Completed')note=`Đã gửi ${sent} mục trong lượt trước. Chọn và gửi tiếp ${items.filter(item=>item.status==='ready').length} mục còn lại mà không cần quét lại. Giá sẽ được kiểm tra trực tiếp trên Seller trước khi sửa; không xác nhận Temu đã duyệt.`;
  txt('price-update-note',note);
  $<HTMLElement>('price-update-note').classList.toggle('error-message',Boolean(state?.issue||current?.error||state?.plan&&state.plan.sellerMallId!==sellerMallId||plan&&!pricePlanIsCurrent(plan)&&['Ready','Completed'].includes(state?.status??'')));
}
function displaySavedPriceUpdate():void {
  initialSellerPreview=undefined;
  if(sellerOpsSnapshot?.operation!=='price'||sellerOpsSnapshot.sellerMallId!==sellerMallId)sellerOpsSnapshot=undefined;
  sellerOpsPage=1;sellerOpsStage='';sellerOpsQuery='';
  $<HTMLInputElement>('ops-search').value='';
  synchronizePriceSelection();selectSellerAction('ops-price');updateOperationFilters('price');renderSellerOperations();
  txt('seller-ops-status',`Hàng đợi giá hiện có · ${PRICE_QUEUE_LABELS[latest.priceUpdate?.status??'Idle']}.`);
  $<HTMLElement>('seller-ops-status').className='seller-ops-status';
}
function renderPriceOperations():void {
  const state=latest.priceUpdate,plan=pricePlanForMall(state,sellerMallId),items=plan?.items??[];
  const rows=filterPriceItems(items,sellerOpsStage,sellerOpsQuery),page=paginate(rows,sellerOpsPage,SELLER_OP_PAGE_SIZE);
  sellerOpsPage=page.page;
  const body=$<HTMLTableSectionElement>('seller-ops-rows');body.replaceChildren();
  const controls=priceControlState(state,sellerMallId,priceChosen,busy,initialListingBlocksPrice(latest.state));
  if(!rows.length){
    const tr=elem('tr'),td=elem('td','empty',plan?'Không có mục phù hợp. Bấm Hiện tất cả để xem các mục bị chặn và lý do.':'Chưa có bản giá cho shop hiện tại. Bấm Cập nhật giá để tải và đối chiếu Inactive.');
    td.setAttribute('colspan','7');tr.append(td);body.append(tr);
  }
  for(const item of page.rows){
    const tr=elem('tr',priceChosen.has(item.id)?'price-ops-row-selected':'');tr.dataset.goodsId=item.goodsId;tr.dataset.skuId=item.skuId;
    const rank=elem('td','rank'),choice=elem('label','price-row-choice'),checkbox=document.createElement('input');
    checkbox.type='checkbox';checkbox.dataset.priceItemId=item.id;checkbox.checked=priceChosen.has(item.id);checkbox.disabled=!controls.select||item.status!=='ready';
    checkbox.setAttribute('aria-label',`Chọn cập nhật giá Goods ID ${item.goodsId}, SKU ${item.skuId||'chưa xác định'}`);
    checkbox.addEventListener('change',()=>{
      if(!priceControlState(latest.priceUpdate,sellerMallId,priceChosen,busy,initialListingBlocksPrice(latest.state)).select||item.status!=='ready')return;
      if(checkbox.checked)priceChosen.add(item.id);else priceChosen.delete(item.id);
      tr.classList.toggle('price-ops-row-selected',checkbox.checked);renderPriceControls();
    });
    choice.append(checkbox,elem('span','',`${items.indexOf(item)+1} / ${item.page}`));rank.append(choice);tr.append(rank);
    const product=elem('td'),title=elem('div','ops-product-title',item.productTitle);title.title=item.productTitle;
    product.append(title,elem('div','ops-goods-id',`Goods ID: ${item.goodsId}`));
    const source=elem('div','price-row-mapping',item.sourceGoodsId?`Nguồn đối thủ: ${item.sourceGoodsId}`:'Chưa ghép được nguồn đã Submit');
    source.title=item.sourceKey??item.reason;product.append(source);tr.append(product);
    tr.append(elem('td','',item.skuIds.join(', ')||item.skuId||'—'));
    const original=sellerOpsSnapshot?.sellerMallId===sellerMallId?sellerOpsSnapshot.products.find(row=>row.goodsId===item.goodsId&&(item.skuId?row.skuIds.includes(item.skuId):true)):undefined;
    tr.append(elem('td','',original?.category||'—'));
    const status=elem('td'),style=item.status==='ready'?'ready':['error','uncertain','blocked'].includes(item.status)?'warn':'muted';
    status.append(elem('span','pill','Inactive'),elem('div',`ops-stage-badge ${style}`,priceItemLabel(item)));
    if(item.status==='running')status.append(elem('div','price-row-detail',PRICE_STEP_LABELS[item.step]));
    const reason=item.error?issueVi(item.error.code,item.error.message):item.reason;
    if(reason){const detail=elem('div',`price-row-detail${item.error?' error':''}`,reason);detail.title=reason;status.append(detail);}
    tr.append(status);
    const base=elem('td'),old=elem('div','price-old-value',item.oldBasePrice===null?'—':`$${item.oldBasePrice.toFixed(2)}`);
    base.append(old,elem('div','ops-goods-id','Base lúc quét'));
    base.append(elem('div','price-proposed-value',item.newBasePrice===null?'→ —':`→ $${item.newBasePrice.toFixed(2)}`));
    base.append(elem('div','ops-goods-id',item.priceOrigin==='manual'?'Base nhập tay':'Base đề xuất'));
    tr.append(base,elem('td','',original?.quantity||'—'));body.append(tr);
  }
  txt('ops-page-label',`Trang ${page.page} / ${page.totalPages}`);
  $<HTMLButtonElement>('ops-prev').disabled=busy||page.page<=1;
  $<HTMLButtonElement>('ops-next').disabled=busy||page.page>=page.totalPages;
  const metrics=$<HTMLElement>('ops-workflow-metrics');metrics.replaceChildren();
  for(const [status,label] of [['','Tất cả dòng'],['ready','Sẵn sàng cập nhật'],['submitted','Đã gửi giá'],['blocked','Chưa đủ điều kiện']] as const){
    const count=status?items.filter(item=>item.status===status).length:items.length;
    const button=document.createElement('button');button.type='button';button.className=`ops-metric ${sellerOpsStage===status?'current':''} ${status==='ready'?'good':status==='blocked'?'warn':''}`;
    button.append(elem('strong','',String(count)),elem('small','',label));
    button.addEventListener('click',()=>{sellerOpsStage=status;sellerOpsPage=1;$<HTMLSelectElement>('ops-stage-filter').value=status;renderSellerOperations();});metrics.append(button);
  }
  metrics.hidden=!plan;
  $<HTMLElement>('seller-ops-summary').hidden=!plan;
  txt('ops-count',`${rows.length} hiển thị / ${items.length} dòng đối chiếu · ${new Set(items.map(item=>item.goodsId)).size} Goods ID`);
  txt('ops-pages',`${new Set(items.map(item=>item.page)).size} trang Seller`);
  txt('ops-substatus','Ghép bằng Mall ID + Goods ID nguồn/đích');
  txt('ops-price-status',`${items.filter(item=>item.status==='pending'||item.status==='submitted').length} yêu cầu đã gửi / đang xử lý`);
  txt('ops-page-note',plan?`Mall ${plan.sellerMallId} · Inactive · Base đề xuất trong bảng là bản giá đã đối chiếu. Lựa chọn được giữ khi đổi bộ lọc hoặc chuyển trang.`:'Chưa có bản giá của shop này.');
  renderPriceControls();
}

/** All four action buttons share a single visual selection; this is navigation
 * only and is intentionally independent of queue running/paused states. */
function selectSellerAction(selected:SellerActionButton|undefined):void {
  for(const id of SELLER_ACTION_BUTTONS){
    const button=$<HTMLButtonElement>(id),active=id===selected;
    button.classList.toggle('current',active);
    button.setAttribute('aria-pressed',String(active));
  }
  // One Queue lives inside this workspace; do not duplicate it below 03.
  $<HTMLElement>('initial-listing-workspace').hidden=selected!=='ops-initial'&&selected!=='ops-inactive-edit';
  priceViewActive=selected==='ops-price';
  $<HTMLElement>('price-update-workspace').hidden=!priceViewActive;
  renderPriceControls();
}
/** Seller Operations keeps its snapshot separate from both queues. Never merge results from two tabs,
 * or infer that a missing local receipt proves the product has never been edited. */
function clearSellerOperations(note='Mở Seller Products rồi chọn chức năng.'):void {
  sellerOpsSnapshot=undefined;initialSellerPreview=undefined;sellerOpsPage=1;sellerOpsStage='';sellerOpsQuery='';lastInlineQueueRevision='';
  $<HTMLSelectElement>('ops-stage-filter').value='';
  $<HTMLInputElement>('ops-search').value='';
  $<HTMLElement>('ops-filters').hidden=true;
  $<HTMLElement>('ops-stage-field').hidden=false;
  $<HTMLElement>('ops-workflow-metrics').hidden=true;
  selectSellerAction(undefined);
  txt('seller-ops-status',note);$<HTMLElement>('seller-ops-status').className='seller-ops-status';
  $<HTMLElement>('batch-mall-status').hidden=true;
  txt('batch-mall-status','');
  $<HTMLElement>('seller-ops-summary').hidden=true;
  renderSellerOperations();
}
function updateOperationFilters():void {
  const selection=$<HTMLSelectElement>('ops-stage-filter');
  selection.replaceChildren(new Option('Tất cả giai đoạn xử lý',''));
  for(const [name,label] of Object.entries(PRICE_ITEM_LABELS))selection.add(new Option(label,name));
  $<HTMLElement>('ops-stage-field').hidden=false;
  selection.value=sellerOpsStage;
  $<HTMLElement>('ops-filters').hidden=false;
}
function renderSellerOperations():void {
  if(priceViewActive){renderPriceOperations();return;}
  const snap=sellerOpsSnapshot,initial=initialSellerPreview;
  const allRows=snap?.products??(initial?initialTargetPreviewRows(initial.targets):[]);
  const rows=snap?filterSellerWorkflow(allRows,sellerOpsStage,sellerOpsQuery)
    :initial?filterInitialTargetRows(allRows,sellerOpsQuery):[];
  const page=paginate(rows,sellerOpsPage,SELLER_OP_PAGE_SIZE);
  // Join by actual Seller Goods ID assigned by QueueEngine, never source rank.
  const queueByGoods=initial?initialQueueOverlayByGoodsId(initial.targets,latest.state,initial.sellerMallId):undefined;
  sellerOpsPage=page.page;
  const body=$<HTMLTableSectionElement>('seller-ops-rows');body.replaceChildren();
  if(!rows.length) {
    const row=elem('tr'),cell=elem('td','empty',initial&&!initial.targets.length
      ?initial.view==='Inactive'?'Không có sản phẩm Inactive đủ điều kiện. Các Goods ID có Review blocked reason hoặc giá đề xuất kèm Apply đã bị loại.':'Đã quét đủ Seller Incomplete nhưng không có mục nào đạt Product to be completed + giá Base có tích xanh hoặc có nút Edit hợp lệ.'
      :initial?'Không có mục đủ điều kiện phù hợp. Hãy xóa từ khóa tìm kiếm để xem toàn bộ.'
      :snap?'Không có sản phẩm phù hợp với bộ lọc. Bấm Hiện tất cả để xem toàn bộ.'
      :'Chưa tải sản phẩm Seller. Hãy kết nối shop và chọn chức năng.');
    cell.setAttribute('colspan','7');row.append(cell);body.append(row);
  } else for(const p of page.rows) {
    const tr=elem('tr');tr.dataset.goodsId=p.goodsId;
    const queueEntry=initial?queueByGoods?.get(p.goodsId):undefined;
    const assigned=queueEntry?.kind==='assigned'?queueEntry.item:undefined;
    tr.dataset.queueState=queueEntry?.kind==='assigned'?assigned!.status:(queueEntry?.kind??'unassigned');
    tr.append(elem('td','rank',`${p.orderIndex+1} / ${p.page}`));
    const prod=elem('td'),title=elem('div','ops-product-title',p.productTitle||'Chưa đọc được tên sản phẩm');
    title.title=p.productTitle;prod.append(title,elem('div','ops-goods-id',`Goods ID: ${p.goodsId}`));
    if(assigned){
      const source=elem('div','ops-row-source',`Nguồn #${assigned.sourceOrder+1}: ${assigned.productName}`);
      source.title=assigned.productName;
      prod.append(source);
    }
    tr.append(prod);
    tr.append(elem('td','',p.skuIds.join(', ')||'—'));
    tr.append(elem('td','',p.category||'—'));
    const status=elem('td');
    status.append(elem('span',`pill ${p.substatus==='In process'?'warn':''}`,p.status||'Chưa rõ'));
    if(p.substatus)status.append(elem('div','ops-goods-id',p.substatus));
    if(initial){
      const statusBadge=elem('span','ops-stage-badge ready',initial.view==='Inactive'?'Có thể chỉnh sửa · Inactive':'Đủ điều kiện chỉnh sửa');
      statusBadge.title=initial.view==='Inactive'?'Không yêu cầu tích xanh Base Price; các Goods ID có Review blocked reason hoặc giá đề xuất kèm Apply đã bị loại từ lúc quét. Editor vẫn cần xác minh đúng Goods ID và form.':p.initialPriceEvidence==='edit-action'
        ?'Product to be completed + giá Base hợp lệ + nút Edit. Chưa có tích xanh; Editor vẫn kiểm tra form trước khi sửa.'
        :'Product to be completed + giá Base tích xanh. Điều kiện này không đồng nghĩa đã Submit.';
      status.append(statusBadge);
      const queueBox=elem('div','ops-row-queue');
      if(queueEntry?.kind==='assigned'){
        const item=queueEntry.item;
        const stateClass=item.status==='Success'?'success':item.status==='Error'?'error':item.status==='Running'?'running':'pending';
        queueBox.append(elem('span',`ops-queue-badge ${stateClass}`,`Queue: ${ITEM_STATE_VI[item.status]??item.status}`));
        const stepText=STEP_LABELS[item.step]??item.step;
        if(item.status!=='Pending' && stepText)queueBox.append(elem('div','ops-row-queue-step',`Bước: ${stepText}`));
        if(item.error){
          const errorText=issueVi(item.error.code,item.error.message);
          const error=elem('div','ops-row-queue-error',errorText);
          error.title=`${item.error.code}: ${item.error.message}`;
          queueBox.append(error);
        }
      } else if(queueEntry?.kind==='skipped'){
        queueBox.append(elem('span','ops-queue-badge skipped','Queue: Bỏ qua'));
        const detail=elem('div','ops-row-queue-step',queueEntry.skipped.reason);
        detail.title=queueEntry.skipped.reason;queueBox.append(detail);
      } else if(queueEntry?.kind==='submitted-earlier'){
        queueBox.append(elem('span','ops-queue-badge success','Đã Submit trước đó'));
      } else if(queueEntry?.kind==='conflict'){
        queueBox.append(elem('span','ops-queue-badge error','Queue: Dữ liệu xung đột'));
        const error=elem('div','ops-row-queue-error',queueEntry.reason);
        error.title=queueEntry.reason;queueBox.append(error);
      } else if(latest.state?.sellerMallId===initial.sellerMallId && latest.state.items.length){
        queueBox.append(elem('span','ops-queue-badge unassigned','Chưa phân công nguồn'));
      }
      if(queueBox.hasChildNodes())status.append(queueBox);
    }
    if(snap){
      const stage=sellerWorkflowStage(p),label=SELLER_WORKFLOW_LABELS[stage];
      const pill=elem('span',`ops-stage-badge ${stage==='price-not-green'?'warn':'ready'}`,label);
      pill.title='Chỉ là trạng thái xem trước; chưa tự động xác nhận Temu đã áp dụng giá.';
      status.append(pill);
    }
    tr.append(status);
    const base=elem('td','',p.basePrice||'—');
    base.append(elem('div','ops-goods-id',initial?.view==='Inactive'?'Không lọc theo Base Price':p.initialPriceEvidence==='edit-action'?'Có nút Edit · không tích xanh':p.priceApproved?'✓ Giá Base tích xanh':'Chưa tích xanh / Không xác định'));
    tr.append(base,elem('td','',p.quantity||'—'));body.append(tr);
  }
  txt('ops-page-label',`Trang ${page.page} / ${page.totalPages}`);
  $<HTMLButtonElement>('ops-prev').disabled=busy||page.page<=1;
  $<HTMLButtonElement>('ops-next').disabled=busy||page.page>=page.totalPages;
  if(snap){
    const counts=workflowCounts(allRows);
    const metrics=$<HTMLElement>('ops-workflow-metrics');metrics.replaceChildren();
    for(const [stage,label] of [['','Tất cả sản phẩm'] as const,...SELLER_WORKFLOW_OPTIONS.map(value=>[value,SELLER_WORKFLOW_LABELS[value]] as const)]){
      const count=stage?(counts[stage]??0):allRows.length;
      const button=document.createElement('button');button.type='button';
      button.className=`ops-metric ${stage===sellerOpsStage?'current':''} ${stage==='price-green'?'good':''}`;
      button.append(elem('strong','',formatN(count)),elem('small','',label));
      button.title='Đếm theo số dòng SKU';
      button.addEventListener('click',()=>{sellerOpsStage=stage;sellerOpsPage=1;$<HTMLSelectElement>('ops-stage-filter').value=stage;renderSellerOperations();});
      metrics.append(button);
    }
    metrics.hidden=false;
    txt('ops-count',`${formatN(rows.length)} hiển thị / ${formatN(allRows.length)} dòng SKU/Seller · ${formatN(new Set(allRows.map(p=>p.goodsId)).size)} Goods ID`);
    txt('ops-pages',`${snap.pagesScanned} trang Seller`);
    txt('ops-substatus','Giá: đếm trạng thái theo SKU');
    txt('ops-price-status',`Giá Base tích xanh: ${allRows.filter(p=>p.priceApproved).length} · Còn lại: ${allRows.filter(p=>!p.priceApproved).length}`);
    $<HTMLElement>('seller-ops-summary').hidden=false;
    txt('ops-page-note',`Shop ${selectedSellerMall()?.shopLabel??'Chưa rõ'} · Mall ${snap.sellerMallId} (đọc từ Temu) · Tab ${snap.tabId} · ${snap.view} · ${new Date(snap.capturedAt).toLocaleString()} · Chỉ đọc. Bộ lọc không chỉnh sửa sản phẩm.`);
  } else if(initial){
    const scan=initial.scan;
    const metrics=$<HTMLElement>('ops-workflow-metrics');metrics.replaceChildren();
    const metricData=scan ? [
      [allRows.length,initial.view==='Inactive'?'Goods ID Inactive':'Đủ điều kiện chỉnh sửa','good'],
      [scan.rowsScanned,'Tổng dòng đã quét',''],
      [scan.skippedCount,'Không đủ điều kiện','warn']
    ] as const : [[allRows.length,'Goods ID trong checkpoint','good']] as const;
    for(const [count,label,cls] of metricData){
      const tile=elem('div',`ops-metric ops-metric-static ${cls}`);
      tile.append(elem('strong','',formatN(count)),elem('small','',label));metrics.append(tile);
    }
    metrics.hidden=false;
    txt('ops-count',`${formatN(rows.length)} hiển thị / ${formatN(allRows.length)} mục đủ điều kiện · ${formatN(new Set(allRows.map(p=>p.goodsId)).size)} Goods ID`);
    txt('ops-pages',scan?`${scan.pagesScanned} trang ${initial.view??'Incomplete'}`:'Bản quét trước không khả dụng');
    txt('ops-substatus',scan?`Đã quét ${scan.rowsScanned} dòng · Bỏ qua ${scan.skippedCount} dòng`:'Chỉ hiển thị checkpoint đã lưu; không xác nhận số dòng đã quét');
    txt('ops-price-status',initial.view==='Inactive'?'Không yêu cầu tích xanh; loại Review blocked / Apply':`Giá tích xanh: ${allRows.filter(p=>p.initialPriceEvidence!=='edit-action').length} · Giá hợp lệ + Edit: ${allRows.filter(p=>p.initialPriceEvidence==='edit-action').length}`);
    $<HTMLElement>('seller-ops-summary').hidden=false;
    txt('ops-page-note',`Shop ${initial.shopLabel} · Mall ${initial.sellerMallId} · ${scan?'Đã quét':'Checkpoint đã lưu'}.`);
  } else txt('ops-page-note','Chưa quét Seller của shop này. Kết quả tạm thời và độc lập với hàng đợi đăng bán ban đầu.');
}
function renderSelectedSellerShop():void {
  const tab=selectedSellerTab(),current=tab?.identity;
  const label=$<HTMLElement>('seller-tab-note'),badge=$<HTMLElement>('seller-shop-badge');
  badge.className=`seller-shop-badge${!current?' unavailable':''}`;
  if(!tab){
    label.textContent='Mở seller.temu.com/products.html.';
    badge.textContent='Chưa kết nối Seller · Mở Seller Products';
  }else if(!current){
    label.textContent=`Tab ${tab.id} · ${tab.syncError??'Đang chờ cập nhật shop'}`;
    badge.textContent='Chưa xác định shop · Đang chờ Temu';
  }else{
    label.textContent=`Tab ${tab.id} · Cập nhật ${new Date(current.observedAt).toLocaleTimeString('vi-VN')}`;
    badge.textContent=`● ${current.shopLabel}   |   Mall ${current.sellerMallId}`;
  }
  disableButtons();
}
async function applySelectedSellerTab():Promise<void> {
  const current=selectedSellerMall(),previous=sellerMallId;
  const next=current?.sellerMallId??'';
  // A Chrome tab may switch stores without changing its Tab ID or URL.
  // Scope local selections and snapshots strictly by the observed Mall ID.
  if(previous!==next){
    sellerMallId=next;
    submittedIds.clear();
    chosen.clear();saveChosen();lastFingerprint='';sellerWorkspaceChosenByUser=false;
    clearSellerOperations(next
      ?`Đã chuyển sang ${current!.shopLabel} (Mall ${next}). Chọn chức năng để tải dữ liệu.`
      :'Không đọc được Mall ID hiện tại. Hãy chờ Temu hoàn tất chuyển shop.');
    const state=latest.state;
    if(state?.batchId && state.sellerMallId!==next){
      message(`Shop hiện tại là ${current?.shopLabel??'Chưa xác định'}. Batch đăng bán ban đầu đã khóa theo Mall ${state.sellerMallId}; không thể tiếp tục tại shop này.`,'error');
    }
    await refresh();
  }
  renderSelectedSellerShop();
}
async function loadSellerTabs():Promise<void> {
  const data=await send({type:'SELLER_OP_TABS'});
  sellerTabsCache=data.sellerTabs??[];
  // Keep the active tab while available. If closed, select another live
  // Products tab, preferring the same Mall. URL or Tab ID never proves Mall.
  const previousTabId=activeSellerTabId;
  const candidate=chooseSellerProductsTab(sellerTabsCache,activeSellerTabId,sellerMallId);
  activeSellerTabId=candidate?.id;
  if(previousTabId!==undefined&&activeSellerTabId!==previousTabId &&
    candidate?.identity?.sellerMallId===sellerMallId){
    const checkpoint=latest.state;
    clearSellerOperations('Đã chuyển sang tab Seller khác cùng shop. Bấm chức năng để tải lại dữ liệu.');
    // After removing the old bottom panel, an active run must still expose
    // Pause/Retry on its inline Queue even if the selected tab was closed.
    if(checkpoint?.batchId&&checkpoint.sellerMallId===sellerMallId && !priceQueueLocksSeller(latest.priceUpdate) &&
      ['Running','Pausing','Ready','Paused'].includes(checkpoint.status))
      displaySavedInitialListing(checkpoint,latest.sellerScan,latest.targets??[]);
    else if(pricePlanForMall(latest.priceUpdate,sellerMallId)&&priceQueueLocksSeller(latest.priceUpdate))displaySavedPriceUpdate();
  }
  await applySelectedSellerTab();
}
/** Display the ONE existing Queue directly under the four action buttons.
 * A live checkpoint must not be replaced by an implicit Seller re-scan. */
function displaySavedInitialListing(state:AppState,scan:DashboardResponse['sellerScan'],targets:SellerTarget[]):void {
  if(state.sellerMallId!==sellerMallId || !selectedSellerMall() || !sellerMallId)
    throw new Error('Hàng đợi thuộc Mall ID khác. Hãy chuyển về đúng shop để xem và tiếp tục.');
  sellerOpsSnapshot=undefined;
  // The durable Queue target assignment is authoritative for a saved batch.
  // A scan snapshot might be absent or belong to a later Seller re-scan;
  // never lose the inline Goods ID / Error view when restoring a checkpoint.
  const savedTargets=state.targets.length?state.targets:targets;
  const sameScan=Boolean((latest.targetView??'Incomplete')===(state.targetView??'Incomplete') && scan?.complete && savedTargets.length===targets.length &&
    savedTargets.every((target,index)=>target.goodsId===targets[index]?.goodsId));
  initialSellerPreview=savedTargets.length?{
    sellerMallId,shopLabel:selectedSellerMall()!.shopLabel,tabId:selectedSellerTab()?.id??0,
    targets:savedTargets,scan:sameScan?scan:undefined,view:state.targetView??'Incomplete'
  }:undefined;
  sellerOpsPage=1;sellerOpsStage='';sellerOpsQuery='';
  $<HTMLInputElement>('ops-search').value='';
  $<HTMLElement>('ops-stage-field').hidden=true;
  $<HTMLElement>('ops-filters').hidden=!initialSellerPreview;
  selectSellerAction(state.targetView==='Inactive'?'ops-inactive-edit':'ops-initial');
  renderSellerOperations();
  txt('seller-ops-status',`Hàng đợi ${state.targetView??'Incomplete'} hiện có · ${state.items.length} nguồn · ${QUEUE_STATE_VI[state.status]??state.status}.`);
  $<HTMLElement>('seller-ops-status').className='seller-ops-status';
}
async function openInitialListing(view:'Incomplete'|'Inactive'='Incomplete'):Promise<void> {
  if(priceQueueLocksSeller(latest.priceUpdate))throw new Error('Hoàn tất hoặc xử lý hàng đợi giá trước khi mở luồng chỉnh sửa sản phẩm.');
  sellerWorkspaceChosenByUser=true;
  const state=latest.state;
  // Protect ready/paused checkpoints and make Pause/Retry accessible after a reload.
  if(state?.batchId && ['Running','Pausing','Ready','Paused'].includes(state.status)){
    displaySavedInitialListing(state,latest.sellerScan,latest.targets??[]);
    return;
  }
  await runInitialSellerScan(view);
}
/** The top button is the SINGLE Seller eligibility scanner. It uses the
 * original SCAN_SELLER snapshot and never calls CREATE_AND_START or Submit. */
async function runInitialSellerScan(view:'Incomplete'|'Inactive'='Incomplete'):Promise<void> {
  clearSellerOperations();
  const tab=selectedSellerTab(),currentMall=selectedSellerMall();
  if(!tab||!currentMall)throw new Error('Không nhận diện được Mall ID. Hãy đồng bộ shop trước.');
  const win=await chrome.windows.getCurrent();
  if(win.id!==tab.windowId)throw new Error('Đăng bán ban đầu cần tab Seller và Dashboard ở cùng cửa sổ Chrome.');
  const mallId=currentMall.sellerMallId;
  txt('seller-ops-status',`Đang quét ${view} của ${currentMall.shopLabel} · Mall ${mallId}...`);
  try {
    const result=await send({type:'SCAN_SELLER',windowId:win.id!,sellerMallId:mallId,tabId:tab.id,view});
    if(!result.sellerScan?.complete||!result.targets)throw new Error('Seller chưa xác nhận quét hoàn tất. Không hiển thị dữ liệu chưa đủ.');
    // A Seller tab can switch accounts while the URL remains unchanged.
    await loadSellerTabs();
    if(selectedSellerMall()?.sellerMallId!==mallId)throw new Error('Shop Seller đã thay đổi trong lúc quét. Dữ liệu không được hiển thị.');
    await refresh();
    if(sellerMallId!==mallId)throw new Error('Mall ID đã thay đổi trước khi hoàn tất. Hãy quét lại đúng shop.');
    initialSellerPreview={sellerMallId:mallId,shopLabel:currentMall.shopLabel,
      tabId:selectedSellerTab()?.id??tab.id,targets:result.targets,scan:result.sellerScan,view};
    sellerOpsPage=1;sellerOpsStage='';sellerOpsQuery='';
    $<HTMLInputElement>('ops-search').value='';
    $<HTMLElement>('ops-stage-field').hidden=true;
    $<HTMLElement>('ops-filters').hidden=false;
    renderSellerOperations();
    selectSellerAction(view==='Inactive'?'ops-inactive-edit':'ops-initial');
    txt('seller-ops-status',`Chỉnh sửa sản phẩm · ${result.targets.length} mục · ${result.sellerScan.rowsScanned} dòng / ${result.sellerScan.pagesScanned} trang.`);
    $<HTMLElement>('seller-ops-status').className='seller-ops-status success';
    message(`Đã quét Seller ${view}: ${result.targets.length} mục đủ điều kiện.`,'success');
  }catch(error){
    clearSellerOperations(`Không thể quét Seller ${view}: ${error instanceof Error?error.message:String(error)}.`);
    $<HTMLElement>('seller-ops-status').className='seller-ops-status error';
    throw error;
  }
}

async function runSellerOperations():Promise<void> {
  const tab=selectedSellerTab(),currentMall=selectedSellerMall();
  if(!tab||!currentMall)throw new Error('Không xác định được Seller Mall ID. Mở Seller Products rồi bấm Đồng bộ shop.');
  const {id:tabId,windowId}=tab,shopMall=currentMall.sellerMallId;
  txt('seller-ops-status',`Đang đọc Inactive của ${currentMall.shopLabel} · Mall ${shopMall}...`);
  try {
    const result=await send({type:'SELLER_OP_SCAN',tabId,windowId,sellerMallId:shopMall,operation:'price'});
    if(!result.sellerOperations?.complete)throw new Error('Chưa có kết quả quét Seller đầy đủ.');
    // A closed tab can be replaced by another verified tab of the same Mall.
    if(result.sellerOperations.tabId!==tabId)await loadSellerTabs();
    if(selectedSellerMall()?.sellerMallId!==shopMall || selectedSellerTab()?.id!==result.sellerOperations.tabId)
      throw new Error('Shop hoặc tab Seller đã đổi trong lúc quét. Kết quả được từ chối để bảo vệ dữ liệu.');
    sellerOpsSnapshot=result.sellerOperations;sellerOpsPage=1;sellerOpsStage='';sellerOpsQuery='';
    if(!result.priceUpdate?.plan||result.priceUpdate.plan.sellerMallId!==shopMall)throw new Error('Chưa nhận được bản đối chiếu giá của đúng shop.');
    latest.priceUpdate=result.priceUpdate;synchronizePriceSelection();
    updateOperationFilters();
    selectSellerAction('ops-price');renderSellerOperations();
    txt('seller-ops-status',`Cập nhật giá · ${formatN(new Set(sellerOpsSnapshot.products.map(p=>p.goodsId)).size)} Goods ID · ${sellerOpsSnapshot.pagesScanned} trang.`);
    $<HTMLElement>('seller-ops-status').className='seller-ops-status success';
    message(`${currentMall.shopLabel}: đã tải ${sellerOpsSnapshot.products.length} dòng Seller.`,'success');
  }catch(error){
    clearSellerOperations(`Seller Inactive quét lỗi: ${error instanceof Error?error.message:String(error)}.`);
    $<HTMLElement>('seller-ops-status').className='seller-ops-status error';
    throw error;
  }
}

function changeSelection(count:'all'|'page'|'clear'|'uncheck'):void {
  const selection=deleteMode?deleteChosen:chosen;
  if(count==='clear')selection.clear();
  else if(count==='uncheck')for(const p of pageProducts)selection.delete(p.key);
  else if(count==='page'){
    for(const p of pageProducts)if(deleteMode||(!isSubmitted(p)&&Boolean(p.imageUrl)))selection.add(p.key);
  }
  else {
    const rows=filtered().filter(p=>deleteMode||(!isSubmitted(p)&&Boolean(p.imageUrl)));
    for(const row of rows)selection.add(row.key);
  }
  if(!deleteMode)saveChosen();renderProducts();
}
function download(text:string,name:string,type='application/json'):void {
  const blob=new Blob([text],{type}),href=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),15_000);
}
async function permissionsForSelection(products:SourceProduct[]):Promise<void> {
  const origins=[...new Set(products.map(p=>imageOriginPattern(p.imageUrl)))];
  // Request immediately in the button's user activation. Do not await a
  // preceding permissions.contains call; the activation could expire.
  const granted=await chrome.permissions.request({origins});
  if(!granted)throw new Error('Cần cấp quyền truy cập nguồn ảnh để tải ảnh chính. Chưa bắt đầu đăng bán.');
}

function wire():void {
  // Open the independent Source Research page. No Temu/Seller state is shared.
  $<HTMLButtonElement>('open-source-research').addEventListener('click',()=>{void (async()=>{
    const url=chrome.runtime.getURL('source-research.html');
    const open=await chrome.tabs.query({url});
    const tab=open.find(t=>typeof t.id==='number');
    if(tab?.id){
      await chrome.tabs.update(tab.id,{active:true});
      if(typeof tab.windowId==='number')await chrome.windows.update(tab.windowId,{focused:true});
    }else await chrome.tabs.create({url,active:true});
  })().catch(error=>message(error instanceof Error?error.message:String(error),'error'));});
  $<HTMLButtonElement>('open-pricing').addEventListener('click',()=>{void (async()=>{
    const url=chrome.runtime.getURL('pricing.html');
    try{
      const tabs=await chrome.tabs.query({url});
      const existing=tabs.find(tab=>typeof tab.id==='number');
      if(existing?.id){
        await chrome.tabs.update(existing.id,{active:true});
        if(typeof existing.windowId==='number')await chrome.windows.update(existing.windowId,{focused:true});
      }else await chrome.tabs.create({url,active:true});
    }catch(error){message(error instanceof Error?error.message:String(error),'error');}
  })();});
  $<HTMLButtonElement>('delete-mode').addEventListener('click',()=>{
    deleteMode=!deleteMode;deleteChosen.clear();renderProducts();
  });
  $<HTMLButtonElement>('delete-selected').addEventListener('click',()=>{void action(async()=>{
    if(!deleteMode||!deleteChosen.size)throw new Error('Bật chế độ xóa và chọn ít nhất một sản phẩm trong Thư viện.');
    const entries=allProducts.filter(p=>deleteChosen.has(p.key));
    if(entries.length!==deleteChosen.size)throw new Error('Dữ liệu Thư viện đã thay đổi. Hãy làm mới lựa chọn và thử lại.');
    const preview=entries.slice(0,3).map(p=>`• [${p.shopName}] ${p.title.slice(0,85)}`).join('\n');
    const shops=new Map<string,number>();for(const p of entries)shops.set(p.mallId,(shops.get(p.mallId)??0)+1);
    const scope=[...shops].map(([mall,count])=>`Mall ${mall}: ${count}`).join('\n');
    if(!window.confirm(`Xóa ${entries.length} sản phẩm đã chọn khỏi Thư viện cục bộ?\n\nTheo shop:\n${scope}\n\n${preview}${entries.length>3?'\n• ...':''}\n\nThao tác sẽ xóa tên, hình ảnh và giá Base nhập tay đã lưu. Có thể quét lại để lấy sản phẩm.\n\nLỊCH SỬ SUBMIT ĐÃ XÁC NHẬN CỦA MỌI SHOP SẼ ĐƯỢC GIỮ NGUYÊN.\nKhông xóa hoặc chỉnh sửa sản phẩm nào trực tiếp trên Temu Seller.\n\nTiếp tục?`))return;
    const result=await send({type:'DELETE_LIBRARY_PRODUCTS',sourceKeys:entries.map(p=>p.key)});
    for(const p of entries)chosen.delete(p.key);
    saveChosen();deleteChosen.clear();deleteMode=false;lastFingerprint='';
    await refresh();message(`Đã xóa ${result.deletedCount??entries.length} sản phẩm khỏi Thư viện. Đã giữ nguyên lịch sử Submit.`,'success');
  });});
  $<HTMLButtonElement>('refresh').addEventListener('click',()=>{void action(()=>refresh(true));});
  $<HTMLButtonElement>('reload-tabs').addEventListener('click',()=>{void action(async()=>{await loadShopTabs();message('Đã cập nhật danh sách tab shop.','success');});});
  $<HTMLButtonElement>('reload-seller-tabs').addEventListener('click',()=>{void action(async()=>{
    await loadSellerTabs();
    if(selectedSellerMall())message(`Đã đồng bộ ${selectedSellerMall()!.shopLabel} · Mall ${sellerMallId} từ trang Temu Products.`,'success');
    else message('Chưa nhận diện được shop. Kiểm tra tab Seller Products và bấm Đồng bộ shop.','error');
  });});
  $<HTMLSelectElement>('ops-stage-filter').addEventListener('change',e=>{
    sellerOpsStage=(e.target as HTMLSelectElement).value;sellerOpsPage=1;renderSellerOperations();
  });
  $<HTMLInputElement>('ops-search').addEventListener('input',e=>{
    sellerOpsQuery=(e.target as HTMLInputElement).value;sellerOpsPage=1;renderSellerOperations();
  });
  $<HTMLButtonElement>('ops-clear-filters').addEventListener('click',()=>{
    sellerOpsStage='';sellerOpsQuery='';sellerOpsPage=1;
    $<HTMLSelectElement>('ops-stage-filter').value='';$<HTMLInputElement>('ops-search').value='';renderSellerOperations();
  });
  // One button opens the complete inline Queue. Idle: scan; paused/ready:
  // show the checkpoint without modifying its target snapshot.
  $<HTMLButtonElement>('ops-initial').addEventListener('click',()=>{void action(()=>openInitialListing('Incomplete'));});
  $<HTMLButtonElement>('ops-inactive-edit').addEventListener('click',()=>{void action(()=>openInitialListing('Inactive'));});
  $<HTMLButtonElement>('ops-price').addEventListener('click',()=>{sellerWorkspaceChosenByUser=true;void action(()=>runSellerOperations());});
  $<HTMLButtonElement>('price-update-start').addEventListener('click',()=>{void action(async()=>{
    const state=latest.priceUpdate,plan=pricePlanForMall(state,sellerMallId);
    if(!plan)throw new Error('Chưa có bản giá của shop hiện tại. Hãy tải lại Cập nhật giá.');
    const chosenIds=plan.items.filter(item=>item.status==='ready'&&priceChosen.has(item.id)).map(item=>item.id);
    if(!chosenIds.length)throw new Error('Chọn ít nhất một dòng đủ điều kiện để cập nhật giá.');
    const result=await send({type:'PRICE_UPDATE_START',planId:plan.id,itemIds:chosenIds});
    if(result.priceUpdate)latest.priceUpdate=result.priceUpdate;
    synchronizePriceSelection();await refresh();renderSellerOperations();
    message('Đã bắt đầu cập nhật các giá đã chọn. Theo dõi kết quả từng Goods ID / SKU trong bảng.','success');
  });});
  for(const [id,type,label] of [
    ['price-update-pause','PRICE_UPDATE_PAUSE','Đã yêu cầu tạm dừng tại bước an toàn.'],
    ['price-update-resume','PRICE_UPDATE_RESUME','Đã yêu cầu tiếp tục hàng đợi giá.'],
    ['price-update-retry','PRICE_UPDATE_RETRY','Đã yêu cầu thử lại bước an toàn.'],
    ['price-update-check','PRICE_UPDATE_CHECK','Đã kiểm tra bằng chứng cập nhật giá; xem trạng thái từng dòng.'],
    ['price-update-reset','PRICE_UPDATE_RESET','Đã xóa hàng đợi giá. Lịch sử yêu cầu đã gửi được giữ lại.']
  ] as const){
    $<HTMLButtonElement>(id).addEventListener('click',()=>{void action(async()=>{
      const result=await send({type});if(result.priceUpdate)latest.priceUpdate=result.priceUpdate;
      synchronizePriceSelection();await refresh();renderSellerOperations();message(label,'normal');
    });});
  }
  $<HTMLButtonElement>('price-select-all').addEventListener('click',()=>{
    if(!priceControlState(latest.priceUpdate,sellerMallId,priceChosen,busy,initialListingBlocksPrice(latest.state)).select)return;
    priceChosen.clear();for(const item of pricePlanForMall(latest.priceUpdate,sellerMallId)?.items??[])if(item.status==='ready')priceChosen.add(item.id);
    renderSellerOperations();
  });
  $<HTMLButtonElement>('price-clear-selection').addEventListener('click',()=>{
    if(!priceControlState(latest.priceUpdate,sellerMallId,priceChosen,busy,initialListingBlocksPrice(latest.state)).select)return;
    priceChosen.clear();renderSellerOperations();
  });
  $<HTMLButtonElement>('ops-prev').addEventListener('click',()=>{sellerOpsPage--;renderSellerOperations();});
  $<HTMLButtonElement>('ops-next').addEventListener('click',()=>{sellerOpsPage++;renderSellerOperations();});
  const startResearchScan=()=>{void action(async()=>{
    const tabId=Number($<HTMLSelectElement>('shop-tabs').value);if(!tabId)throw new Error('Hãy mở và chọn tab shop đối thủ Temu trước.');
    const res=await send({type:'SCAN_SHOP',tabId});message(noticeVi(res.note)??'Đã bắt đầu quét.','normal');await refresh();
  });};
  $<HTMLButtonElement>('scan-all').addEventListener('click',startResearchScan);
  $<HTMLButtonElement>('library-prev').addEventListener('click',()=>goLibraryPage(libraryPage-1));
  $<HTMLButtonElement>('library-next').addEventListener('click',()=>goLibraryPage(libraryPage+1));
  $<HTMLButtonElement>('cancel-scan').addEventListener('click',()=>{void action(async()=>{
    const tabId=Number($<HTMLSelectElement>('shop-tabs').value);if(!tabId)throw new Error('Hãy chọn đúng tab đang quét.');
    await send({type:'STOP_SCAN',tabId});message('Đã yêu cầu dừng.','normal');
  });});
  $<HTMLSelectElement>('shop-filter').addEventListener('change',()=>{selectedShop=$<HTMLSelectElement>('shop-filter').value;libraryPage=1;renderProducts();});
  const rerenderFiltered=()=>{libraryPage=1;renderProducts();};
  $<HTMLInputElement>('search-products').addEventListener('input',rerenderFiltered);
  for(const id of ['sold-filter','sort-products','listing-filter'])
    $<HTMLSelectElement>(id).addEventListener('change',rerenderFiltered);
  for(const id of ['minimum-sold','minimum-price','maximum-price'])
    $<HTMLInputElement>(id).addEventListener('input',rerenderFiltered);
  $<HTMLButtonElement>('reset-filters').addEventListener('click',()=>{
    selectedShop=DEFAULT_LIBRARY_FILTERS.shopId;
    $<HTMLSelectElement>('shop-filter').value='';
    $<HTMLInputElement>('search-products').value='';
    $<HTMLSelectElement>('sold-filter').value=DEFAULT_LIBRARY_FILTERS.sold;
    $<HTMLSelectElement>('sort-products').value=DEFAULT_LIBRARY_FILTERS.sort;
    $<HTMLSelectElement>('listing-filter').value=DEFAULT_LIBRARY_FILTERS.listing;
    for(const id of ['minimum-sold','minimum-price','maximum-price'])$<HTMLInputElement>(id).value='';
    rerenderFiltered();
  });
  $<HTMLInputElement>('select-visible').addEventListener('change',e=>changeSelection((e.target as HTMLInputElement).checked?'page':'uncheck'));
  for(const [id,actionCount] of [['select-all','all'],['clear-selection','clear']] as const)
    $<HTMLButtonElement>(id).addEventListener('click',()=>changeSelection(actionCount));
  $<HTMLButtonElement>('start').addEventListener('click',()=>{void action(async()=>{
    if(priceQueueLocksSeller(latest.priceUpdate))throw new Error('Hoàn tất hoặc xử lý hàng đợi giá trước khi chạy chỉnh sửa sản phẩm.');
    if(deleteMode)throw new Error('Thoát chế độ xóa trước khi đăng bán.');
    if(!selectedSellerMall()||selectedSellerMall()!.sellerMallId!==sellerMallId)throw new Error('Mall ID chưa nhận diện hoặc đã thay đổi. Hãy đồng bộ shop trước.');
    const selected=sortLibraryProducts(allProducts.filter(p=>chosen.has(p.key)),currentFilters().sort);
    if(selected.some(p=>isSubmitted(p)))throw new Error(`Có sản phẩm đã Submit vào Seller Mall ${sellerMallId}. Hãy làm mới trước khi đăng.`);
    if(!selected.length)throw new Error('Hãy tích chọn ít nhất một sản phẩm nguồn.');
    if(new Set(selected.map(p=>p.mallId)).size!==1)throw new Error('Mỗi batch chỉ chọn sản phẩm từ một shop đối thủ.');
    const eligible=latest.targets?.filter(t=>t.eligible).length??0;
    const targetView=latest.targetView??'Incomplete';
    if(initialSellerPreview?.view && initialSellerPreview.view!==targetView)throw new Error('Chế độ quét không khớp. Hãy mở lại Chỉnh sửa sản phẩm ở đúng tab.');
    if(!eligible)throw new Error(`Cần quét Seller ${targetView} trước, chưa có sản phẩm đích đủ điều kiện.`);
    if(!latest.sellerScan?.complete)throw new Error(`Chưa quét đầy đủ Seller ${targetView}. Hãy bấm Chỉnh sửa sản phẩm · ${targetView} để quét lại.`);
    const capacity=Math.min(selected.length,eligible),remaining=Math.max(0,selected.length-eligible);
    const visibleKeys=new Set(visibleProducts.map(p=>p.key));
    const hiddenSelected=selected.filter(p=>!visibleKeys.has(p.key)).length;
    if(!window.confirm(`Shop Seller hiện tại: ${selectedSellerMall()!.shopLabel} · Mall ${sellerMallId} (đọc trực tiếp từ trang Temu).\n\nĐã quét Seller: ${latest.sellerScan.rowsScanned} dòng trên ${latest.sellerScan.pagesScanned} trang.\nSản phẩm Seller đủ điều kiện: ${eligible}.\nSản phẩm đã chọn: ${selected.length}.\nThứ tự ưu tiên: ${$<HTMLSelectElement>('sort-products').selectedOptions[0]?.textContent??'Thứ tự hiển thị trên shop'} (cố định trong batch này).${hiddenSelected?'\n\nLƯU Ý: '+hiddenSelected+' sản phẩm đã chọn đang bị ẩn bởi bộ lọc nhưng VẪN được đưa vào batch.':''}\n\nTối đa ${capacity} sản phẩm sẽ được Submit trong đợt này.${remaining?'\n'+remaining+' nguồn còn lại sẽ không dùng nếu hết sản phẩm đích.':''}\n\nChỉ sử dụng thông tin sản phẩm chính xác và hình ảnh có quyền sử dụng.\n\nBắt đầu đăng bán theo thứ tự ngay bây giờ?`))return;
    await permissionsForSelection(selected);
    const win=await chrome.windows.getCurrent();
    const response=await send({type:'CREATE_AND_START',sourceKeys:selected.map(p=>p.key),windowId:win.id!,sellerMallId});
    message(noticeVi(response.note)??'Batch đã bắt đầu.','success');await refresh();
  });});
  $<HTMLButtonElement>('check-result').addEventListener('click',()=>{void action(async()=>{
    const result=await send({type:'CHECK_RESULT'});
    await refresh();
    const active=result.state?.items.find(i=>i.key===result.state?.currentItemKey);
    message(active?.submitConfirmed?'Đã xác minh Submit. Bấm Tiếp tục để hoàn tất an toàn.':'Chưa xác minh được Submit. Không gửi lại; giữ hàng đợi tạm dừng và kiểm tra tại Seller Incomplete / All.',active?.submitConfirmed?'success':'error');
  });});
  for(const cmd of ['PAUSE','RESUME','RETRY','RESET_QUEUE'] as const){
    const id=cmd==='RESET_QUEUE'?'reset':cmd.toLowerCase();
    $<HTMLButtonElement>(id).addEventListener('click',()=>{void action(async()=>{
      if(cmd==='RESET_QUEUE'&&!window.confirm('Xóa hàng đợi hiện tại? Sản phẩm đã lưu và lịch sử Submit xác nhận vẫn được giữ.'))return;
      await send({type:cmd});await refresh();message(`${({PAUSE:'Tạm dừng',RESUME:'Tiếp tục',RETRY:'Thử lại',RESET_QUEUE:'Xóa hàng đợi'})[cmd]} đã yêu cầu. Kiểm tra trạng thái hàng đợi bên dưới.`,'success');
    });});
  }
  $<HTMLButtonElement>('save-delays').addEventListener('click',()=>{void action(async()=>{
    const step=Number($<HTMLInputElement>('step-delay').value),item=Number($<HTMLInputElement>('item-delay').value);
    await send({type:'SET_TIMING',timing:{stepDelayMs:step*1000,itemDelayMs:item*1000}});
    await refresh();message('Đã lưu thời gian trễ.','success');
  });});
  $<HTMLButtonElement>('backup').addEventListener('click',()=>{void action(async()=>{const r=await send({type:'EXPORT_BACKUP'});download(r.backup??'{}',`temu-products-backup-${new Date().toISOString().slice(0,10)}.json`);});});
  $<HTMLButtonElement>('export-log').addEventListener('click',()=>{void action(async()=>{const r=await send({type:'EXPORT_LOG'});download(r.log??'{}',`temu-listing-log-${new Date().toISOString().slice(0,10)}.json`);});});
}
async function main():Promise<void> {
  galleryManager=attachGalleryManager(async(key,urls,mainUrl)=>{
    await send({type:'SAVE_IMAGE_SELECTION',sourceKey:key,includedUrls:urls,mainUrl});
    await refresh();message('Đã lưu bộ ảnh sử dụng cho Listing. Main Image đã cập nhật.','success');
  });
  wire();
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local'||!changes[COMPETITOR_PRICING_SETTINGS_KEY])return;
    try{competitorSettings=changes[COMPETITOR_PRICING_SETTINGS_KEY].newValue
      ?validateCompetitorPricingSettings(changes[COMPETITOR_PRICING_SETTINGS_KEY].newValue)
      :{...DEFAULT_COMPETITOR_PRICING};}
    catch{competitorSettings={...DEFAULT_COMPETITOR_PRICING};}
    lastFingerprint='';
    if(!busy)void refresh().catch(()=>undefined);
  });
  const data=await chrome.storage.local.get([selectedKey,COMPETITOR_PRICING_SETTINGS_KEY]);
  if(data[COMPETITOR_PRICING_SETTINGS_KEY]){
    try{competitorSettings=validateCompetitorPricingSettings(data[COMPETITOR_PRICING_SETTINGS_KEY]);}
    catch{competitorSettings={...DEFAULT_COMPETITOR_PRICING};}
  }
  for(const key of Array.isArray(data[selectedKey])?data[selectedKey]:[])if(typeof key==='string')chosen.add(key);
  await loadShopTabs();await refresh();await loadSellerTabs();
  // Refresh both the live Mall identity and its scoped Library/history; an
  // unchanged Products URL/Tab ID does NOT imply an unchanged shop.
  let syncing=false;
  setInterval(()=>{if(busy||syncing)return;syncing=true;void (async()=>{
    try{await loadSellerTabs();await refresh();}catch{/* Keep the previous UI until next sync. */}
    finally{syncing=false;}
  })();},4000);
}
void main().catch(error=>message(error instanceof Error?error.message:String(error),'error'));

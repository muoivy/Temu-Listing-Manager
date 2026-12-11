import {TEMU_ORIGIN} from '../shared/config';
import {AppError,toIssue} from '../shared/errors';
import type {ContentResult} from '../shared/types';
import type {PriceContentAction,PriceContentOutcome,PriceUpdateEvidence,PriceUpdateTarget} from '../seller/price-update-types';
import {parseVisibleSellerGoodsIds,parseVisibleSellerSkuIds,prepareSellerOperationsRead,readSellerOperationsPage,nextSellerOperationsPage,recordFromRow} from '../seller/operations-reader';
import {decideSellerOperationPage} from '../seller/operations';
import {inactiveRowRestriction} from '../seller/inactive-restrictions';
import {sellerProductsTabControl,sellerProductsTabState} from '../seller/tab-state';
import {basePriceCell,hasApprovedBasePrice,rowGoodsId} from './selectors';
import {clickControl,isBusy,isDisabled,isVisible,namedButton,normalizeText,notificationTexts,setTextInput,throwNewPageError,visibleValidationErrors,waitFor} from './dom';

const JOURNAL_KEY='topSalesManagerPriceEditorJournalV1';
const MODALS='[data-testid="beast-core-modal"],[role="dialog"]';
const PROCESSING_TITLE='A new base price you applied is being processed';
const MAX_PAGES=200;
type Phase='opening'|'prepared'|'submit-intent'|'confirmation'|'confirm-intent'|'processing'|'dismissed';
interface Journal {
  schema:1;runId:string;target:PriceUpdateTarget;phase:Phase;
  submitAttempted:boolean;confirmAttempted:boolean;observedAt:string;
}
interface PriceEditorOptions {timeoutMs?:number;stableMs?:number;}
const titleKey=(value:string)=>normalizeText(value).normalize('NFKC').toLocaleLowerCase('en-US');
const sameTitle=(a:string,b:string)=>titleKey(a)===titleKey(b);
const cents=(n:number)=>Math.round(n*100);
function moneyValues(text:string):number[] {
  const tokens=[...text.matchAll(/\$\s*([+-]?[\d,.]+)/g)];
  // Validate every complete currency token. A malformed decimal/grouping must
  // never degrade into its integer prefix or a different amount.
  if(tokens.length!==(text.match(/\$/g)??[]).length)return [];
  const pattern=/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/;
  if(tokens.some(m=>!pattern.test(m[1]!)))return [];
  return tokens.map(m=>Number(m[1]!.replace(/,/g,'')));
}
function money(text:string):number|undefined {
  const values=moneyValues(text);
  return values.length===1&&Number.isFinite(values[0])?values[0]:undefined;
}
function readyButton(scope:ParentNode,label:string):HTMLElement {
  const button=namedButton(scope,label);
  if(isDisabled(button))throw new AppError('CONTROL_DISABLED',`Nút ${label} chưa sẵn sàng. Chưa gửi yêu cầu giá.`);
  return button;
}
function isValidMoney(value:unknown):value is number {
  return typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=1_000_000&&Math.abs(value*100-Math.round(value*100))<1e-6;
}
function validateTarget(target:PriceUpdateTarget,runId:string):void {
  if(typeof runId!=='string'||!runId||runId.length>200||!target||typeof target!=='object'
    ||![target.sellerMallId,target.goodsId,target.skuId].every(id=>typeof id==='string'&&/^\d{1,40}$/.test(id))
    ||typeof target.productTitle!=='string'||target.productTitle.trim().length<3||target.productTitle.length>2000
    ||typeof target.sourceKey!=='string'||!/^\d{1,40}:\d{1,40}$/.test(target.sourceKey)
    ||!isValidMoney(target.oldBasePrice)||!isValidMoney(target.newBasePrice))
    throw new AppError('PRICE_TARGET_INVALID','Dữ liệu định danh hoặc giá cập nhật không hợp lệ.',undefined,false);
}
function targetKey(t:PriceUpdateTarget):string {
  return JSON.stringify([t.sellerMallId,t.goodsId,t.skuId,t.sourceKey,t.productTitle,t.oldBasePrice,t.newBasePrice,t.variantLabel??'']);
}
function sameOwner(j:Journal|undefined,runId:string,target:PriceUpdateTarget):j is Journal {
  return Boolean(j&&j.runId===runId&&targetKey(j.target)===targetKey(target));
}
function readJournal():Journal|undefined {
  let raw:string|null;
  try{raw=sessionStorage.getItem(JOURNAL_KEY);}catch{throw new AppError('PRICE_JOURNAL_UNAVAILABLE','Không đọc được checkpoint sửa giá trong tab Seller.');}
  if(raw===null)return undefined;
  try {
    const j=JSON.parse(raw) as Journal;
    validateTarget(j.target,j.runId);
    if(j.schema!==1||!['opening','prepared','submit-intent','confirmation','confirm-intent','processing','dismissed'].includes(j.phase)
      ||typeof j.submitAttempted!=='boolean'||typeof j.confirmAttempted!=='boolean'||!Number.isFinite(Date.parse(j.observedAt)))throw Error('Invalid journal');
    return j;
  }catch{throw new AppError('PRICE_JOURNAL_UNCERTAIN','Checkpoint sửa giá không hợp lệ. Không tự gửi lại giá.',undefined,false);}
}
function saveJournal(j:Journal):void {
  try {sessionStorage.setItem(JOURNAL_KEY,JSON.stringify({...j,observedAt:new Date().toISOString()}));}
  catch {throw new AppError('PRICE_JOURNAL_UNAVAILABLE','Không lưu được checkpoint trước thao tác giá; đã dừng.');}
}
function modals(doc:Document=document):HTMLElement[] {
  const candidates=[...doc.querySelectorAll<HTMLElement>(MODALS)].filter(isVisible);
  return candidates.filter(el=>!candidates.some(other=>other!==el&&other.contains(el)));
}
function hasExact(scope:ParentNode,text:string):boolean {
  return [...scope.querySelectorAll('h1,h2,h3,div,p,span')].some(el=>isVisible(el)&&normalizeText(el.textContent)===text);
}
function uniqueModal(predicate:(modal:HTMLElement)=>boolean):HTMLElement|undefined {
  const found=modals().filter(predicate);
  if(found.length>1)throw new AppError('PRICE_MODAL_AMBIGUOUS','Có nhiều popup giá cùng loại. Hãy kiểm tra tab Seller.');
  return found[0];
}
function editModal():HTMLElement|undefined {
  return uniqueModal(modal=>Boolean(modal.querySelector('[data-edit-price-modal="true"]'))&&hasExact(modal,'Edit base price'));
}
function confirmModal():HTMLElement|undefined {
  return uniqueModal(modal=>hasExact(modal,'Confirm price adjustment'));
}
function processingModal():HTMLElement|undefined {
  return uniqueModal(modal=>hasExact(modal,PROCESSING_TITLE));
}
function assertAllowedModals(allowed:HTMLElement[]):void {
  if(modals().some(modal=>!allowed.includes(modal)))
    throw new AppError('PRICE_FOREIGN_MODAL','Có popup khác đang mở trên Seller. Không tự bấm nút trong popup chưa xác định.');
}
function assertInactive():void {
  if(location.origin!==TEMU_ORIGIN||location.pathname!=='/products.html')
    throw new AppError('PRICE_PRODUCTS_REQUIRED','Cập nhật giá chỉ chạy trên trang Seller Products.');
  if(sellerProductsTabState('Inactive')!=='active')
    throw new AppError('PRICE_INACTIVE_REQUIRED','Tab Inactive không còn được chọn; đã dừng cập nhật giá.');
}
function productRows(target:PriceUpdateTarget):HTMLTableRowElement[] {
  return [...document.querySelectorAll<HTMLTableRowElement>('tr[data-testid="beast-core-table-body-tr"],tbody tr')]
    .filter(row=>isVisible(row)&&!row.closest(MODALS)&&rowGoodsId(row)===target.goodsId);
}
function liveRow(target:PriceUpdateTarget,requireOldPrice:boolean):HTMLTableRowElement {
  assertInactive();
  const rows=productRows(target);
  if(rows.length!==1)throw new AppError('PRICE_ROW_AMBIGUOUS','Không xác định được duy nhất dòng Goods ID cần sửa giá.');
  const row=rows[0]!,record=recordFromRow(row,target.goodsId,1,0);
  // Live pre-click guard: status/pricing may change AFTER a preview was scanned.
  // Also protects legacy saved plans when they are resumed after an upgrade.
  const restriction=inactiveRowRestriction(record);
  if(restriction)throw new AppError('PRICE_INACTIVE_BLOCKED',restriction.reason);
  if(record.skuIds.length!==1||record.skuIds[0]!==target.skuId)
    throw new AppError('PRICE_SKU_MISMATCH','SKU trên Seller không khớp mục đã chọn. Không áp giá cho nhóm SKU chưa xác định.');
  if(record.status!=='Inactive'||!sameTitle(record.productTitle,target.productTitle))
    throw new AppError('PRICE_ROW_CHANGED','Tên hoặc trạng thái sản phẩm Seller đã thay đổi. Hãy tải lại dữ liệu giá.');
  if(requireOldPrice) {
    const current=money(record.basePrice);
    if(current===undefined||cents(current)!==cents(target.oldBasePrice)||!record.priceApproved)
      throw new AppError('PRICE_CURRENT_CHANGED','Giá Base hiện tại hoặc trạng thái duyệt giá đã thay đổi. Hãy tải lại trước khi cập nhật.');
  }
  return row;
}
function exactProductTitle(scope:ParentNode,target:PriceUpdateTarget,kind:'edit'|'processing'):void {
  const selector=kind==='edit'?'[class*="goodName-"],[class*="goodNameWrap-"]':'[class*="nameWrap-"] [class*="name-"]';
  const titles=[...scope.querySelectorAll<HTMLElement>(selector)].filter(isVisible)
    .map(el=>normalizeText(el.getAttribute('title')||el.textContent));
  if(titles.length!==1||!sameTitle(titles[0]!,target.productTitle))
    throw new AppError('PRICE_MODAL_PRODUCT_MISMATCH','Sản phẩm trong popup giá không khớp dòng Goods ID/SKU đã chọn.');
  if(target.variantLabel) {
    const spec=scope.querySelector<HTMLElement>(kind==='edit'?'[class*="specName-"]':'[class*="sku-"]');
    if(!spec||normalizeText(spec.textContent)!==normalizeText(target.variantLabel))
      throw new AppError('PRICE_MODAL_VARIANT_MISMATCH','Biến thể trong popup không khớp mục đã chọn.');
  }
}
function editOldPrice(modal:HTMLElement):number|undefined {
  const candidates=[...modal.querySelectorAll<HTMLElement>('[class*="priceRow-"]')]
    .filter(el=>isVisible(el)&&normalizeText(el.textContent).startsWith('Current base price'));
  return candidates.length===1?money(candidates[0]!.textContent??''):undefined;
}
function verifyEdit(modal:HTMLElement,target:PriceUpdateTarget):HTMLInputElement {
  if(isBusy(modal))throw new AppError('PRICE_MODAL_BUSY','Popup giá đang tải dữ liệu.');
  exactProductTitle(modal,target,'edit');
  const old=editOldPrice(modal);
  if(old===undefined||cents(old)!==cents(target.oldBasePrice))
    throw new AppError('PRICE_MODAL_CURRENT_MISMATCH','Giá hiện tại trong popup khác giá đã chốt trên bảng.');
  const inputs=[...modal.querySelectorAll<HTMLInputElement>('[data-edit-price-modal="true"] [data-field="newPrice"] input[data-testid="beast-core-inputNumber-htmlInput"]')].filter(isVisible);
  if(inputs.length!==1)throw new AppError('PRICE_INPUT_MISSING','Không xác định được duy nhất ô New base price.');
  return inputs[0]!;
}
function verifyConfirmation(modal:HTMLElement,target:PriceUpdateTarget):void {
  if(isBusy(modal))throw new AppError('PRICE_MODAL_BUSY','Popup xác nhận giá đang tải.');
  const text=normalizeText(modal.textContent);
  const goods=parseVisibleSellerGoodsIds(text),skus=parseVisibleSellerSkuIds(text);
  if(goods.length!==1||goods[0]!==target.goodsId||skus.length!==1||skus[0]!==target.skuId)
    throw new AppError('PRICE_CONFIRM_ID_MISMATCH','Goods ID hoặc SKU ID trong Confirm price adjustment không khớp.');
  // The supplied confirmation shows Product info / Current base price / New
  // base price, then the old, new and optional reduction amounts in that order.
  if(!/Current base price/.test(text)||!/New base price/.test(text))
    throw new AppError('PRICE_CONFIRM_AMOUNT_MISSING','Không đọc được nhãn giá trong popup xác nhận.');
  const amounts=moneyValues(text);
  if(amounts.length<2||amounts.length>3||cents(amounts[0]!)!==cents(target.oldBasePrice)||cents(amounts[1]!)!==cents(target.newBasePrice))
    throw new AppError('PRICE_CONFIRM_AMOUNT_MISMATCH','Giá trong popup xác nhận không khớp giá đã chọn.');
  namedButton(modal,'Confirm');
}
function processingValues(modal:HTMLElement):{old:number;next:number;appliedAt:string}|undefined {
  const labels=['Current base price:','New base price:','Date applied:'];
  for(const node of modal.querySelectorAll<HTMLElement>('div')) {
    const children=[...node.children];
    if(children.length!==3||children.some((el,i)=>normalizeText(el.textContent)!==labels[i]))continue;
    const parent=node.parentElement;
    if(!parent)continue;
    const siblings=[...parent.children].filter(el=>el!==node&&el.children.length===3);
    if(siblings.length!==1)continue;
    const values=[...siblings[0]!.children].map(el=>normalizeText(el.textContent));
    const old=money(values[0]!),next=money(values[1]!);
    if(old!==undefined&&next!==undefined&&/^\d{4}[/-]\d{2}[/-]\d{2}\s+\d{2}:\d{2}(?::\d{2})?$/.test(values[2]!))
      return {old,next,appliedAt:values[2]!};
  }
  return undefined;
}
/** Temu can leave its spin overlay/spinner DOM mounted even after the final
 * processing receipt is completely rendered. These nodes must not veto an
 * otherwise complete receipt. Validation of the *exact* product, old/new
 * prices and owning journal still happens in processingEvidence(), before
 * the background persists a receipt and before any OK click. */
function resultContentReady(modal:HTMLElement):boolean {
  if (!isVisible(modal) || !hasExact(modal,PROCESSING_TITLE)) return false;
  if (!processingValues(modal)) return false;
  return [...modal.querySelectorAll<HTMLElement>('button,[role="button"]')]
    .some(el=>isVisible(el)&&normalizeText(el.textContent)==='OK'&&!isDisabled(el));
}
function processingEvidence(modal:HTMLElement,target:PriceUpdateTarget):PriceUpdateEvidence {
  if(!resultContentReady(modal))throw new AppError('PRICE_MODAL_BUSY','Temu đang tải kết quả yêu cầu giá.');
  exactProductTitle(modal,target,'processing');
  const values=processingValues(modal);
  if(!values||cents(values.old)!==cents(target.oldBasePrice)||cents(values.next)!==cents(target.newBasePrice))
    throw new AppError('PRICE_RESULT_AMOUNT_MISMATCH','Giá trong thông báo xử lý không khớp yêu cầu vừa gửi.');
  namedButton(modal,'OK');
  return {kind:'processing-popup',sellerMallId:target.sellerMallId,goodsId:target.goodsId,skuId:target.skuId,
    productTitle:target.productTitle,oldBasePrice:values.old,newBasePrice:values.next,
    observedAt:new Date().toISOString(),appliedAt:values.appliedAt,text:PROCESSING_TITLE};
}
function currentPriceEvidence(target:PriceUpdateTarget):PriceUpdateEvidence|undefined {
  if(modals().length)return undefined;
  const row=liveRow(target,false),cell=basePriceCell(row),value=cell?money(cell.textContent??''):undefined;
  if(value===undefined||cents(value)!==cents(target.newBasePrice)||!hasApprovedBasePrice(row))return undefined;
  return {kind:'current-price',sellerMallId:target.sellerMallId,goodsId:target.goodsId,skuId:target.skuId,
    productTitle:target.productTitle,oldBasePrice:target.oldBasePrice,newBasePrice:value,observedAt:new Date().toISOString(),
    text:'The exact Seller Goods ID and SKU show the requested approved base price.'};
}

/** One target-owned editor on a Products tab. Background persists financial
 * intent before each action and its receipt before requesting PRICE_DISMISS. */
export class PriceEditor {
  private readonly timeoutMs:number;
  private readonly stableMs:number;
  constructor(options:PriceEditorOptions={}) {this.timeoutMs=options.timeoutMs??30_000;this.stableMs=options.stableMs??180;}

  async execute(runId:string,action:PriceContentAction):Promise<ContentResult> {
    let clicked=false;
    try {
      validateTarget(action.target,runId);
      const journal=readJournal();
      if(sameOwner(journal,runId,action.target)) {
        if(action.type==='PRICE_SUBMIT')clicked=journal.submitAttempted;
        if(action.type==='PRICE_CONFIRM')clicked=journal.confirmAttempted;
        if(action.type==='PRICE_PREPARE')clicked=journal.submitAttempted||journal.confirmAttempted;
      }
      const markClicked=()=>{clicked=true;};
      let result:PriceContentOutcome;
      switch(action.type) {
        case 'PRICE_PREPARE': result=await this.prepare(runId,action.target);break;
        case 'PRICE_SUBMIT': result=await this.submit(runId,action.target,markClicked);break;
        case 'PRICE_CONFIRM': result=await this.confirm(runId,action.target,markClicked);break;
        case 'PRICE_CHECK': result=this.check(runId,action.target);break;
        case 'PRICE_DISMISS': result=await this.dismiss(runId,action.target,markClicked);break;
        case 'PRICE_CANCEL': result=await this.cancel(runId,action.target,markClicked);break;
        default:throw new AppError('PRICE_ACTION_INVALID','Thao tác cập nhật giá không được hỗ trợ.');
      }
      return {ok:true,data:{clicked,priceResult:{...result,clicked}}};
    }catch(error){
      const issue=toIssue(error);
      if(issue.code==='PRICE_JOURNAL_UNCERTAIN'&&['PRICE_SUBMIT','PRICE_CONFIRM','PRICE_PREPARE'].includes(action.type))clicked=true;
      return {ok:false,data:{clicked},error:issue};
    }
  }

  private owner(runId:string,target:PriceUpdateTarget):Journal {
    const j=readJournal();
    if(!sameOwner(j,runId,target))throw new AppError('PRICE_EDITOR_NOT_OWNED','Popup giá không thuộc mục hiện tại của hàng đợi.');
    return j;
  }
  /** Refresh only between successfully acknowledged products, never before an
   * owned processing receipt has been persisted and dismissed. This is an
   * operator-requested, single All -> Inactive round trip, NOT polling. */
  private async refreshInactiveBetweenItems():Promise<void> {
    assertInactive();
    assertAllowedModals([]);
    if(location.origin!==TEMU_ORIGIN||location.pathname!=='/products.html')
      throw new AppError('PRICE_PRODUCTS_REQUIRED','Seller Products tab has changed.');
    const all=sellerProductsTabControl('All');
    if(!all||!isVisible(all))throw new AppError('PRICE_REFRESH_TAB_MISSING','Không tìm thấy tab All để làm mới danh sách Seller.');
    clickControl(all);
    await waitFor(()=>sellerProductsTabState('All')==='active'&&sellerProductsTabState('Inactive')!=='active'?true:undefined,
      {timeoutMs:this.timeoutMs,stableMs:450,code:'PRICE_REFRESH_ALL_FAILED',message:'Không xác minh được Seller đã chuyển sang All; đã tạm dừng an toàn.'});
    const inactive=sellerProductsTabControl('Inactive');
    if(!inactive||!isVisible(inactive))throw new AppError('PRICE_REFRESH_TAB_MISSING','Không tìm thấy tab Inactive sau khi chuyển All.');
    clickControl(inactive);
    await waitFor(()=>{
      if(sellerProductsTabState('Inactive')!=='active'||sellerProductsTabState('All')==='active')return undefined;
      const table=document.querySelector('table');
      if(!table||isBusy(table))return undefined;
      const rows=[...document.querySelectorAll('tr[data-testid="beast-core-table-body-tr"]')].filter(isVisible);
      return rows.length>0?true:undefined;
    },{timeoutMs:this.timeoutMs,stableMs:650,code:'PRICE_REFRESH_INACTIVE_FAILED',message:'Tab Inactive chưa tải lại danh sách sau khi chuyển All; hàng đợi đã tạm dừng.'});
    assertInactive();
    assertAllowedModals([]);
  }

  private async prepare(runId:string,target:PriceUpdateTarget):Promise<PriceContentOutcome> {
    // Do not navigate away from a confirmation, result, or another user's form.
    const previous=readJournal(),current=editModal();
    if(sameOwner(previous,runId,target)&&previous.submitAttempted)
      throw new AppError('PRICE_ALREADY_ATTEMPTED','Giá đã được gửi hoặc chưa rõ kết quả. Hãy dùng Kiểm tra kết quả.');
    if(current) {
      if(!sameOwner(previous,runId,target)||!['opening','prepared'].includes(previous.phase))
        throw new AppError('PRICE_EDITOR_NOT_OWNED','Có form sửa giá khác đang mở. Hãy kiểm tra trên Seller.');
      assertAllowedModals([current]);liveRow(target,true);
      const input=verifyEdit(current,target);setTextInput(input,target.newBasePrice.toFixed(2));
      saveJournal({...previous,phase:'prepared'});
      return {state:'prepared'};
    }
    assertAllowedModals([]);
    if(previous&&previous.phase!=='dismissed'&&(previous.submitAttempted||previous.confirmAttempted))
      throw new AppError('PRICE_PREVIOUS_UNRESOLVED','Tab Seller còn một yêu cầu giá chưa xác minh. Không mở yêu cầu mới.');
    // A previous item's successful OK is the only safe checkpoint for a
    // navigation refresh. The next item's live row/old price are revalidated
    // below before opening any pencil, regardless of the refreshed DOM.
    if(previous?.phase==='dismissed'&&previous.runId===runId&&targetKey(previous.target)!==targetKey(target))
      await this.refreshInactiveBetweenItems();
    await prepareSellerOperationsRead('Inactive');
    let found=false,scanned=0,totalRows:number|undefined;
    for(let page=1;page<=MAX_PAGES;page++) {
      const snapshot=readSellerOperationsPage('Inactive');
      if(snapshot.totalRows!==undefined){
        if(totalRows!==undefined&&totalRows!==snapshot.totalRows)throw new AppError('PRICE_LIST_CHANGED','Danh sách Inactive thay đổi trong lúc tìm sản phẩm.');
        totalRows=snapshot.totalRows;
      }
      const matches=snapshot.products.filter(row=>row.goodsId===target.goodsId);
      if(matches.length) {
        if(matches.length!==1||matches[0]!.skuIds.length!==1||matches[0]!.skuIds[0]!==target.skuId)
          throw new AppError('PRICE_SKU_MISMATCH','Goods ID có nhiều SKU hoặc SKU đã thay đổi; cần xác minh phạm vi áp giá.');
        found=true;break;
      }
      scanned+=snapshot.products.length;
      const decision=decideSellerOperationPage({page,count:snapshot.products.length,scanned,totalRows,currentPage:snapshot.currentPage,
        hasNext:snapshot.hasNext,paginationUncertain:snapshot.paginationUncertain,maxPages:MAX_PAGES});
      if(decision==='done')break;
      if(!await nextSellerOperationsPage('Inactive',snapshot.pageSignature))break;
    }
    if(!found)throw new AppError('PRICE_TARGET_NOT_FOUND','Không tìm thấy đúng Goods ID/SKU trong tab Inactive.');
    const row=liveRow(target,true),cell=basePriceCell(row);
    const candidates=cell?[...cell.querySelectorAll<HTMLElement>('[class*="priceEditIcon-"]')]:[];
    if(candidates.length!==1)throw new AppError('PRICE_PENCIL_MISSING','Không xác định được duy nhất nút bút sửa Base price trên đúng dòng.');
    // Some Seller rows reveal their price pencil through hover event handlers.
    // Request that normal UI state; never force style or click an invisible icon.
    if(cell&&!isVisible(candidates[0]!)) {
      for(const node of [row,cell,candidates[0]!]){
        node.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
        node.dispatchEvent(new MouseEvent('mouseenter',{bubbles:false}));
      }
      await waitFor(()=>{liveRow(target,true);return isVisible(candidates[0]!)?true:undefined;},
        {timeoutMs:this.timeoutMs,code:'PRICE_PENCIL_HIDDEN',message:'Nút bút sửa Base price chưa hiện trên dòng Seller.'});
    }
    const pencils=candidates.filter(isVisible);
    if(pencils.length!==1)throw new AppError('PRICE_PENCIL_HIDDEN','Nút sửa Base price không hiển thị.');
    const journal:Journal={schema:1,runId,target:{...target},phase:'opening',submitAttempted:false,confirmAttempted:false,observedAt:new Date().toISOString()};
    saveJournal(journal);assertAllowedModals([]);liveRow(target,true);clickControl(pencils[0]!);
    const modal=await waitFor(()=>{
      assertInactive();const candidate=editModal();
      if(!candidate||isBusy(candidate))return undefined;
      assertAllowedModals([candidate]);verifyEdit(candidate,target);return candidate;
    },{timeoutMs:this.timeoutMs,stableMs:this.stableMs,code:'PRICE_EDITOR_TIMEOUT',message:'Popup Edit base price không hiển thị đúng sản phẩm.'});
    liveRow(target,true);
    const input=verifyEdit(modal,target);setTextInput(input,target.newBasePrice.toFixed(2));
    await waitFor(()=>{
      assertInactive();const active=editModal();if(active!==modal)return undefined;
      const value=verifyEdit(active,target).value.trim();
      return /^\d+(?:\.\d{1,2})?$/.test(value)&&cents(Number(value))===cents(target.newBasePrice)?true:undefined;
    },{timeoutMs:this.timeoutMs,stableMs:this.stableMs,code:'PRICE_INPUT_UNVERIFIED',message:'Temu chưa giữ đúng giá mới trong ô New base price.'});
    saveJournal({...journal,phase:'prepared'});return {state:'prepared'};
  }
  private async submit(runId:string,target:PriceUpdateTarget,markClicked:()=>void):Promise<PriceContentOutcome> {
    const journal=this.owner(runId,target);
    if(journal.submitAttempted)throw new AppError('PRICE_ALREADY_ATTEMPTED','Không gửi lại Submit khi chưa xác minh kết quả lần trước.');
    if(journal.phase!=='prepared')throw new AppError('PRICE_NOT_PREPARED','Chưa chuẩn bị đúng form và giá cần gửi.');
    liveRow(target,true);
    const modal=editModal();if(!modal)throw new AppError('PRICE_EDITOR_MISSING','Form sửa giá không còn mở.');
    assertAllowedModals([modal]);
    const input=verifyEdit(modal,target),value=input.value.trim();
    if(!/^\d+(?:\.\d{1,2})?$/.test(value)||cents(Number(value))!==cents(target.newBasePrice))
      throw new AppError('PRICE_INPUT_CHANGED','Giá trong form đã thay đổi. Không Submit giá khác với bảng đã chọn.');
    const errors=visibleValidationErrors(modal);if(errors.length)throw new AppError('PRICE_VALIDATION_ERROR',errors.join(' · '));
    const button=readyButton(modal,'Submit'),before=notificationTexts();
    saveJournal({...journal,phase:'submit-intent',submitAttempted:true});markClicked();clickControl(button);
    return this.awaitResult(runId,target,before,true);
  }
  private async confirm(runId:string,target:PriceUpdateTarget,markClicked:()=>void):Promise<PriceContentOutcome> {
    const journal=this.owner(runId,target);
    if(journal.confirmAttempted)throw new AppError('PRICE_CONFIRM_ALREADY_ATTEMPTED','Không nhấn Confirm lần nữa khi kết quả chưa rõ.');
    if(!journal.submitAttempted||!['confirmation','submit-intent'].includes(journal.phase))throw new AppError('PRICE_CONFIRM_NOT_OWNED','Chưa xác minh popup xác nhận của yêu cầu hiện tại.');
    liveRow(target,true);
    const modal=confirmModal();if(!modal)throw new AppError('PRICE_CONFIRM_MISSING','Không tìm thấy popup Confirm price adjustment của yêu cầu.');
    const edit=editModal();assertAllowedModals(edit?[edit,modal]:[modal]);verifyConfirmation(modal,target);
    const button=readyButton(modal,'Confirm'),before=notificationTexts();
    saveJournal({...journal,phase:'confirm-intent',confirmAttempted:true});markClicked();clickControl(button);
    return this.awaitResult(runId,target,before,false);
  }
  private async awaitResult(runId:string,target:PriceUpdateTarget,before:Set<string>,allowConfirmation:boolean):Promise<PriceContentOutcome> {
    return waitFor(()=>{
      assertInactive();throwNewPageError(before);
      const journal=this.owner(runId,target),result=processingModal(),confirmation=confirmModal(),edit=editModal();
      if(result) {
        if(!resultContentReady(result))return undefined;
        assertAllowedModals([result,...(edit?[edit]:[])]);
        const evidence=processingEvidence(result,target);
        saveJournal({...journal,phase:'processing'});return {state:'submitted',evidence} as PriceContentOutcome;
      }
      if(confirmation&&allowConfirmation) {
        if(isBusy(confirmation))return undefined;
        assertAllowedModals([confirmation,...(edit?[edit]:[])]);verifyConfirmation(confirmation,target);
        saveJournal({...journal,phase:'confirmation'});return {state:'confirmation-required'} as PriceContentOutcome;
      }
      if(edit) {
        const errors=visibleValidationErrors(edit);if(errors.length)throw new AppError('PRICE_VALIDATION_ERROR',errors.join(' · '));
      }
      assertAllowedModals([...(edit?[edit]:[]),...(confirmation?[confirmation]:[])]);
      return undefined;
    },{timeoutMs:this.timeoutMs,stableMs:this.stableMs,code:'PRICE_RESULT_UNKNOWN',message:'Chưa xác minh được kết quả yêu cầu giá. Không tự gửi lại Submit/Confirm.'});
  }
  private check(runId:string,target:PriceUpdateTarget):PriceContentOutcome {
    assertInactive();
    const journal=readJournal();
    // A processing popup has no Goods/SKU IDs. It is evidence only when this
    // tab's prior exact-row action owns it; title equality alone is insufficient.
    if(sameOwner(journal,runId,target)&&journal.submitAttempted) {
      const result=processingModal(),confirmation=confirmModal(),edit=editModal();
      if(result&&resultContentReady(result)) {
        assertAllowedModals([result,...(edit?[edit]:[])]);
        return {state:'submitted',evidence:processingEvidence(result,target)};
      }
      if(confirmation&&!isBusy(confirmation)&&!journal.confirmAttempted) {
        assertAllowedModals([confirmation,...(edit?[edit]:[])]);verifyConfirmation(confirmation,target);
        return {state:'confirmation-required'};
      }
    }
    if(!modals().length) {
      const evidence=currentPriceEvidence(target);if(evidence)return {state:'submitted',evidence};
    }
    return {state:'not-observed'};
  }
  private async cancel(runId:string,target:PriceUpdateTarget,markClicked:()=>void):Promise<PriceContentOutcome> {
    assertInactive();
    const journal=readJournal(),modal=editModal();
    if(!modal) {
      assertAllowedModals([]);
      if(journal&&journal.phase!=='dismissed'&&(!sameOwner(journal,runId,target)||journal.submitAttempted||journal.confirmAttempted))
        throw new AppError('PRICE_CANCEL_UNSAFE','Còn checkpoint yêu cầu giá chưa xác minh; không tự xóa.');
      if(sameOwner(journal,runId,target)&&!journal.submitAttempted&&!journal.confirmAttempted)saveJournal({...journal,phase:'dismissed'});
      return {state:'dismissed'};
    }
    if(!sameOwner(journal,runId,target))throw new AppError('PRICE_EDITOR_NOT_OWNED','Form giá đang mở không thuộc hàng đợi hiện tại.');
    if(journal.submitAttempted||journal.confirmAttempted)
      throw new AppError('PRICE_CANCEL_UNSAFE','Không hủy form đã có thao tác gửi giá.');
    assertAllowedModals([modal]);liveRow(target,true);
    const value=verifyEdit(modal,target).value.trim();
    if(value!==''&&(!/^\d+(?:\.\d{1,2})?$/.test(value)||cents(Number(value))!==cents(target.newBasePrice)))
      throw new AppError('PRICE_INPUT_CHANGED','Form giá đã được thay đổi ngoài hàng đợi; hãy kiểm tra trước khi hủy.');
    markClicked();clickControl(namedButton(modal,'Cancel'));
    await waitFor(()=>{assertInactive();return !isVisible(modal)&&!modals().length?true:undefined;},
      {timeoutMs:this.timeoutMs,stableMs:this.stableMs,code:'PRICE_CANCEL_UNVERIFIED',message:'Chưa xác minh form sửa giá đã được hủy.'});
    saveJournal({...journal,phase:'dismissed'});return {state:'dismissed'};
  }
  private async dismiss(runId:string,target:PriceUpdateTarget,markClicked:()=>void):Promise<PriceContentOutcome> {
    assertInactive();
    const journal=readJournal(),result=processingModal();
    if(!result) {
      assertAllowedModals([]);
      if(sameOwner(journal,runId,target)&&journal.submitAttempted) {
        // PRICE_DISMISS is an acknowledgement from the background after it
        // durably saved matching evidence. A user may already have clicked OK
        // between a read-only PRICE_CHECK and this cleanup action.
        saveJournal({...journal,phase:'dismissed'});return {state:'dismissed'};
      }
      if(currentPriceEvidence(target))return {state:'dismissed'};
      throw new AppError('PRICE_RESULT_NOT_OWNED','Chưa có kết quả đúng mục để đóng popup.');
    }
    if(!sameOwner(journal,runId,target)||!journal.submitAttempted)
      throw new AppError('PRICE_RESULT_NOT_OWNED','Không đóng thông báo giá không thuộc yêu cầu hiện tại.');
    const edit=editModal();assertAllowedModals([result,...(edit?[edit]:[])]);
    // The durable background receipt is already saved before this action.
    // Recheck exact title and both prices; never dismiss an unknown popup.
    processingEvidence(result,target);
    markClicked();clickControl(readyButton(result,'OK'));
    const closed=()=>{assertInactive();return !isVisible(result)&&!modals().length?true:undefined;};
    try {
      await waitFor(closed,{timeoutMs:3500,stableMs:this.stableMs,code:'PRICE_OK_STILL_OPEN',message:'Popup kết quả vẫn đang mở sau khi nhấn OK.'});
    } catch(error) {
      if(!(error instanceof AppError)||error.code!=='PRICE_OK_STILL_OPEN')throw error;
      // OK only acknowledges a previously persisted price receipt; a single
      // bounded retry is safe. Never repeat Submit or Confirm here.
      if(!isVisible(result))throw error;
      if(processingModal()!==result)throw error;
      assertAllowedModals([result,...(editModal()?[editModal()!]:[])]);
      processingEvidence(result,target);
      clickControl(readyButton(result,'OK'));
      await waitFor(closed,{timeoutMs:this.timeoutMs,stableMs:this.stableMs,code:'PRICE_RESULT_CLOSE_UNKNOWN',message:'Đã ghi nhận yêu cầu giá nhưng popup OK chưa đóng sau hai lần xác nhận.'});
    }
    saveJournal({...journal,phase:'dismissed'});return {state:'dismissed'};
  }
}

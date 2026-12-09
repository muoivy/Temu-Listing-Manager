/** Independent browser-only Search Research workspace; no Seller/Temu imports. */
import {APP_VERSION} from '../shared/config';
import {SOURCE_CONFIG,SOURCE_SITES,SOURCE_RESEARCH_KEY,
  normalizeKeyword,type SourceSite,
  type CaptureResult,type SourceSnapshot,type ResearchStorage} from './model';
import {scanUsingSyncedTab} from './tab-search';
import {DEFAULT_PAGE_SETTINGS,planResearchPages,mergePageCapture,type ResearchPageSettings} from './pagination';
import {sortResearchProducts,validSourceSort} from './sort';
import {keywordProducts,allKeywordProducts,type KeywordSearchProduct} from './keyword-view';
import {SOURCE_LAST_KEYWORD_KEY,keywordKey,ensureKeyword,saveSourceSnapshot,loadKeyword,listKeywords,deleteKeyword,importLegacyResearch,migratePageSettings,
  type KeywordResearchRecord} from './keyword-db';

const $=<T extends HTMLElement=HTMLElement>(id:string):T=>{
  const element=document.getElementById(id);
  if(!element)throw new Error(`Research UI element not found: ${id}`);
  return element as T;
};
type ResearchViewState={lastKeyword:string;snapshots:Partial<Record<SourceSite,SourceSnapshot>>;paging:ResearchPageSettings};
const blank=():ResearchViewState=>({lastKeyword:'',snapshots:{},paging:{...DEFAULT_PAGE_SETTINGS}});
let store:ResearchViewState=blank();
let viewingAllKeywords=false;
let savedKeywordRecords:KeywordResearchRecord[]=[];
let keywordSelectionRevision=0;
let activeRun=0,scanning=false;
let syncedTabs:Partial<Record<SourceSite,number>>={};
let activeAbort:AbortController|null=null;
const status:Record<SourceSite,string>={amazon:'Chưa quét',walmart:'Chưa quét'};
const matchingTab=(tab:chrome.tabs.Tab,site:SourceSite):boolean=>{
  try{return new URL(tab.url??'').origin===SOURCE_CONFIG[site].origin;}catch{return false;}
};
function setMessage(message:string,kind:'normal'|'error'|'success'='normal'):void{
  const element=$('research-message');element.textContent=message;
  element.className=`research-message ${kind==='normal'?'':kind}`;
}
function setStatus(source:SourceSite,message:string):void {
  status[source]=message;
  const indicator=$(`${source}-progress`);
  indicator.textContent=message;
  indicator.classList.toggle('error',message.startsWith('Lỗi:'));
}
function setScanning(value:boolean):void {
  scanning=value;
  $<HTMLButtonElement>('run-search').disabled=value;
  $<HTMLButtonElement>('stop-search').disabled=!value;
  $<HTMLInputElement>('keyword').disabled=value;
  $<HTMLInputElement>('site-amazon').disabled=value;
  $<HTMLInputElement>('site-walmart').disabled=value;
  for(const id of ['page-start','page-count','page-step'])$<HTMLInputElement>(id).disabled=value;
  $<HTMLSelectElement>('saved-keywords').disabled=value;
  updateDeleteButton();
}
function readPageSettings():ResearchPageSettings {
  return {startPage:Number($<HTMLInputElement>('page-start').value),
    pageCount:Number($<HTMLInputElement>('page-count').value),
    pageStep:Number($<HTMLInputElement>('page-step').value)};
}
function updatePagePlan():number[] {
  const el=$('page-plan-summary');
  try{
    const pages=planResearchPages(readPageSettings());
    const display=pages.length<=12?pages.join(', '):`${pages.slice(0,6).join(', ')}, …, ${pages.at(-1)}`;
    el.textContent=`Sẽ quét ${pages.length} trang/nguồn: ${display}`;
    el.classList.remove('error');
    return pages;
  }catch(error){
    el.textContent=error instanceof Error?error.message:String(error);
    el.classList.add('error');
    return [];
  }
}
async function pauseBeforeNextPage(signal:AbortSignal):Promise<void> {
  if(signal.aborted)throw new Error('Đã dừng tìm kiếm.');
  // A small gap avoids issuing dozens of navigation-free requests at once.
  await new Promise<void>((resolve,reject)=>{
    const stop=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop);reject(new Error('Đã dừng tìm kiếm.'));};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},1100);
    signal.addEventListener('abort',stop,{once:true});
  });
}
async function refreshTabs():Promise<chrome.tabs.Tab[]> {
  // Only read tabs here; the scan later uses isolated-world same-origin fetch without navigation.
  const tabs=await chrome.tabs.query({});
  for(const source of SOURCE_SITES){
    const matching=tabs.filter(tab=>matchingTab(tab,source)&&typeof tab.id==='number');
    const selected=matching.find(tab=>tab.id===syncedTabs[source])??matching.find(tab=>tab.active)??matching[0];
    if(selected&&typeof selected.id==='number')syncedTabs[source]=selected.id;
    else delete syncedTabs[source];
    $(`${source}-tab`).textContent=selected
      ?`Đã đồng bộ · ${matching.length} tab đang mở · Tab ${selected.id} (giữ nguyên)`
      :'Chưa kết nối · mở trang chủ rồi bấm Đồng bộ tab';
  }
  return tabs;
}
function setDbStatus(message:string):void{$('keyword-db-status').textContent=message;}
function updateDeleteButton():void{
  // Empty value always means 'Tất cả từ khóa' (or no saved keywords).
  const selected=$<HTMLSelectElement>('saved-keywords').value;
  $<HTMLButtonElement>('delete-keyword').disabled=scanning||!selected;
  $('delete-keyword').title=selected?'Xóa từ khóa đang chọn':'Chọn một từ khóa cụ thể để xóa';
}
function applyPageInputs(settings:ResearchPageSettings):void{
  for(const [id,value] of [['page-start',settings.startPage],['page-count',settings.pageCount],
    ['page-step',settings.pageStep]] as const)$<HTMLInputElement>(id).value=String(value);
  updatePagePlan();
}
function applyKeywordRecord(record:KeywordResearchRecord):void{
  viewingAllKeywords=false;
  savedKeywordRecords=[];
  store={lastKeyword:record.keyword,snapshots:record.snapshots??{},paging:migratePageSettings(record.paging)};
  $<HTMLInputElement>('keyword').value=record.keyword;
  applyPageInputs(store.paging);
  for(const source of SOURCE_SITES){
    const shot=store.snapshots[source];
    setStatus(source,shot?`${shot.complete?'Đã lưu':'Lưu dở'} · ${shot.products.length} sản phẩm${shot.completedPages?.length?` · ${shot.completedPages.length}/${shot.requestedPages?.length??shot.completedPages.length} trang`:''}${shot.error?' · Có lỗi trang quét':''}`
      :'Chưa có kết quả lưu');
  }
  renderProducts();
}
function applyAllKeywords(records:KeywordResearchRecord[]):void{
  viewingAllKeywords=true;
  savedKeywordRecords=records;
  for(const source of SOURCE_SITES){
    const matching=records.filter(record=>record.snapshots[source]);
    const count=matching.reduce((sum,record)=>sum+(record.snapshots[source]?.products.length??0),0);
    setStatus(source,`Trong DB: ${count} sản phẩm · ${matching.length} từ khóa`);
  }
  renderProducts();
}
async function refreshKeywordOptions(preferred?:string):Promise<void>{
  const dropdown=$<HTMLSelectElement>('saved-keywords'),previous=dropdown.value;
  const records=await listKeywords();
  dropdown.replaceChildren(new Option(records.length?`Tất cả từ khóa (${records.length})`:'Chưa có từ khóa',''));
  for(const entry of records){
    const count=SOURCE_SITES.reduce((sum,source)=>sum+(entry.snapshots[source]?.products.length??0),0);
    dropdown.add(new Option(`${entry.keyword} · ${count} sản phẩm`,entry.key));
  }
  dropdown.value='';
  if(!viewingAllKeywords){
    for(const candidate of [preferred,previous,store.lastKeyword].filter(Boolean) as string[]){
      const matched=records.find(row=>row.key===candidate||row.key===keywordKey(candidate));
      if(matched){dropdown.value=matched.key;break;}
    }
  }else{
    savedKeywordRecords=records;
    renderProducts();
  }
  setDbStatus(records.length?`${records.length} từ khóa đã lưu · Chọn để xem ngay`:'Chưa có từ khóa được lưu.');
  updateDeleteButton();
}
let selectionWriteQueue:Promise<void>=Promise.resolve();
function saveSelectedKeyword(keyword:string):Promise<void>{
  // Serialize UI selection writes; a slower earlier write cannot override the
  // latest chosen keyword when the user switches rapidly.
  const write=selectionWriteQueue.then(()=>chrome.storage.local.set({[SOURCE_LAST_KEYWORD_KEY]:keyword}));
  selectionWriteQueue=write.catch(()=>{});
  return write;
}
async function selectKeywordFromDb(value:string):Promise<void>{
  if(scanning)return;
  const revision=++keywordSelectionRevision;
  if(!value){
    const records=await listKeywords();
    if(revision!==keywordSelectionRevision||scanning)return;
    applyAllKeywords(records);
    await saveSelectedKeyword('');
    if(revision!==keywordSelectionRevision||scanning)return;
    setMessage(`Đang xem tất cả ${records.length} từ khóa · ${siteProducts().length} sản phẩm đã lưu. Không gửi yêu cầu Search.`,'success');
  }else{
    const record=await loadKeyword(value);
    if(revision!==keywordSelectionRevision||scanning)return;
    if(!record)throw new Error('Từ khóa không còn trong DB. Hãy chọn lại.');
    applyKeywordRecord(record);
    await saveSelectedKeyword(record.keyword);
    if(revision!==keywordSelectionRevision||scanning)return;
    setMessage(`Đã tải từ DB: "${record.keyword}" · ${siteProducts().length} sản phẩm. Không gửi yêu cầu Search.`,'success');
  }
  updateDeleteButton();
}
function siteProducts():KeywordSearchProduct[]{
  return viewingAllKeywords?allKeywordProducts(savedKeywordRecords):keywordProducts(store.lastKeyword,store.snapshots);
}
function readSourceSort(){
  return validSourceSort($<HTMLSelectElement>('source-sort').value);
}
function visibleProducts():KeywordSearchProduct[] {
  const selected=$<HTMLSelectElement>('filter-source').value;
  const products=sortResearchProducts(siteProducts(),readSourceSort()) as KeywordSearchProduct[];
  return selected==='all'?products:products.filter(p=>p.source===selected);
}
function formatCount(value:number|null|undefined):string {
  return typeof value==='number' && Number.isSafeInteger(value) && value>=0
    ?value.toLocaleString('en-US'):'—';
}
function shortBoughtText(value:string|undefined):string {
  return value?.replace(/\s+bought in (?:the )?past month$/i,'').trim()||'—';
}
function makeElement<K extends keyof HTMLElementTagNameMap>(tag:K,className='',text=''):HTMLElementTagNameMap[K]{
  const element=document.createElement(tag);element.className=className;
  if(text)element.textContent=text;
  return element;
}
function renderProducts():void {
  const all=siteProducts();
  const sortMode=readSourceSort();
  const selectedSource=$<HTMLSelectElement>('filter-source').value;
  // Walmart does not publish Bought/month; its Search order stays unchanged.
  const sortingActive=sortMode!=='default'&&!(selectedSource==='walmart'&&sortMode.startsWith('bought-'));
  const rows=visibleProducts();
  const body=$<HTMLTableSectionElement>('source-product-rows');body.replaceChildren();
  const snap=SOURCE_SITES.filter(source=>store.snapshots[source] && store.lastKeyword && keywordKey(store.snapshots[source]!.keyword)===keywordKey(store.lastKeyword))
    .map(source=>{
      const shot=store.snapshots[source]!;
      const pages=shot.completedPages?.length;
      return `${SOURCE_CONFIG[source].label}: ${shot.products.length}${pages?` (${pages}/${shot.requestedPages?.length??pages} trang${shot.complete?'':' · chưa đủ'})`:''}`;
    }).join(' · ');
  const fresh=store.snapshots.amazon && store.lastKeyword && keywordKey(store.snapshots.amazon.keyword)===keywordKey(store.lastKeyword)?store.snapshots.amazon.skippedFresh:0;
  const unavailable=store.snapshots.amazon && store.lastKeyword && keywordKey(store.snapshots.amazon.keyword)===keywordKey(store.lastKeyword)?(store.snapshots.amazon.skippedUnavailable??0):0;
  $('results-summary').textContent=viewingAllKeywords
    ?`Tất cả ${savedKeywordRecords.length} từ khóa · ${rows.length} hiển thị / ${all.length} sản phẩm · Amazon: ${all.filter(p=>p.source==='amazon').length} · Walmart: ${all.filter(p=>p.source==='walmart').length}${sortingActive?' · Đang sắp xếp':''}`
    :store.lastKeyword
      ?`"${store.lastKeyword}" · ${rows.length} hiển thị / ${all.length} sản phẩm${snap?` · ${snap}`:''}${fresh?` · Bỏ qua ${fresh} Amazon Fresh`:''}${unavailable?` · Bỏ qua ${unavailable} Currently unavailable`:''}${sortingActive?' · Đang sắp xếp':''}`
      :'Chưa có dữ liệu quét.';
  if(!rows.length){
    const tr=makeElement('tr'),td=makeElement('td','empty',viewingAllKeywords
      ?'Chưa có sản phẩm trong DB thuộc nguồn đang chọn.'
      :store.lastKeyword?'Chưa có sản phẩm thuộc nguồn đang chọn hoặc từ khóa này.':'Chưa có sản phẩm. Nhập từ khóa rồi bấm Quét sản phẩm.');
    td.colSpan=6;tr.append(td);body.append(tr);return;
  }
  for(const [index,product] of rows.entries()){
    const tr=makeElement('tr');
    tr.append(makeElement('td','',String(index+1)));
    const main=makeElement('td'),info=makeElement('div','source-product');
    if(product.imageUrl){
      const image=makeElement('img','source-thumbnail');image.loading='lazy';image.referrerPolicy='no-referrer';
      image.src=product.imageUrl;image.alt=product.title;info.append(image);
    }
    const titleBox=makeElement('div'),name=makeElement('a','product-name product-link',product.title);
    // Reuse the scanned product URL on its title, without a redundant Link column.
    // The check is also applied to previously stored snapshots loaded on startup.
    try {
      const url=new URL(product.productUrl);
      if(url.protocol==='https:' && url.origin===SOURCE_CONFIG[product.source].origin){
        name.href=url.href;name.target='_blank';name.rel='noopener noreferrer';
      }
    } catch { /* A missing/invalid saved URL leaves non-navigating title text. */ }
    const meta=makeElement('div','source-meta',`${product.sponsored?'Sponsored · ':''}${SOURCE_CONFIG[product.source].label}${viewingAllKeywords?` · Từ khóa: ${product.keyword}`:''} · Vị trí Search #${product.pageRank??product.rank} · Trang ${product.searchPage??1}`);
    titleBox.append(name,meta);info.append(titleBox);main.append(info);tr.append(main);
    tr.append(makeElement('td',product.mainPriceUsd===null?'money missing':'money',
      product.mainPriceUsd===null?'Chưa có giá':`$${product.mainPriceUsd.toFixed(2)}`));
    const bought=makeElement('td');
    bought.append(makeElement('div','metric-value',product.source==='amazon'?shortBoughtText(product.boughtPastMonthText):'—'));
    if(product.source==='amazon'&&product.boughtPastMonthMin!==undefined&&product.boughtPastMonthMin!==null)
      bought.append(makeElement('div','metric-subline','bought/tháng (≥)'));
    tr.append(bought);
    const ratings=makeElement('td');
    ratings.append(makeElement('div','metric-value',(product.ratingCountApproximate?'≈':'')+formatCount(product.ratingCount)));
    if(product.ratingAverage!==undefined&&product.ratingAverage!==null)
      ratings.append(makeElement('div','metric-subline metric-rating',`★ ${product.ratingAverage.toFixed(1)} / 5`));
    tr.append(ratings);
    tr.append(makeElement('td','',product.productId));
    body.append(tr);
  }
}
function checkCapture(result:unknown,source:SourceSite):CaptureResult{
  const reply=result as {ok?:boolean;data?:CaptureResult;error?:string}|undefined;
  if(!reply?.ok||!reply.data)throw new Error(reply?.error||'Content Script không trả kết quả.');
  const data=reply.data;
  if(data.source!==source||!Array.isArray(data.products))throw new Error('Dữ liệu trả về không hợp lệ.');
  // Never allow untrusted page text to generate javascript: links in extension UI.
  const products=data.products.filter(p=>{
    try{
      const url=new URL(p.productUrl),image=p.imageUrl?new URL(p.imageUrl):undefined;
      return p.source===source && typeof p.productId==='string' && typeof p.title==='string' &&
        url.protocol==='https:' && url.origin===SOURCE_CONFIG[source].origin &&
        (!image||image.protocol==='https:') &&
        (p.mainPriceUsd===null||(typeof p.mainPriceUsd==='number'&&Number.isFinite(p.mainPriceUsd)&&p.mainPriceUsd>0));
    }catch{return false;}
  }).slice(0,120).map(p=>{
    const validCount=(value:unknown):number|null=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=1_000_000_000?value:null;
    const ratingAverage=typeof p.ratingAverage==='number'&&Number.isFinite(p.ratingAverage)&&p.ratingAverage>=0&&p.ratingAverage<=5
      ?p.ratingAverage:null;
    return {...p,ratingCount:validCount(p.ratingCount),ratingCountApproximate:p.ratingCountApproximate===true,ratingAverage,
      boughtPastMonthMin:source==='amazon'?validCount(p.boughtPastMonthMin):null,
      boughtPastMonthText:source==='amazon'&&typeof p.boughtPastMonthText==='string'?p.boughtPastMonthText.slice(0,80):''};
  });
  return {source,products,seenCards:Math.max(0,Number(data.seenCards)||0),
    skippedFresh:Math.max(0,Number(data.skippedFresh)||0),
    skippedUnavailable:Math.max(0,Number(data.skippedUnavailable)||0),
    missingPrice:products.filter(p=>p.mainPriceUsd===null).length};
}
async function scanSource(
  source:SourceSite,keyword:string,pages:readonly number[],run:number,signal:AbortSignal,
):Promise<void> {
  let checkpoint:SourceSnapshot|undefined;
  let currentPage=pages[0]??1;
  try{
    const syncedId=syncedTabs[source];
    if(typeof syncedId!=='number')
      throw new Error(`Chưa đồng bộ tab ${SOURCE_CONFIG[source].label}. Mở trang chủ rồi bấm Đồng bộ tab.`);
    const tab=await chrome.tabs.get(syncedId).catch(()=>undefined);
    if(!tab||!matchingTab(tab,source))
      throw new Error(`Tab ${SOURCE_CONFIG[source].label} đã đóng hoặc đổi website. Hãy Đồng bộ tab lại.`);
    if(activeRun!==run)return;
    for(const [index,page] of pages.entries()){
      if(signal.aborted||activeRun!==run)return;
      currentPage=page;
      setStatus(source,`Đang quét ${index+1}/${pages.length} · Trang ${page}…`);
      const captured=await scanUsingSyncedTab(source,keyword,syncedId,{
        page,signal,
        onStage:message=>{
          if(activeRun===run)setStatus(source,`Đang quét ${index+1}/${pages.length} · ${message}`);
        },
      });
      if(signal.aborted||activeRun!==run)return;
      const data=checkCapture({ok:true,data:captured},source);
      checkpoint=mergePageCapture(checkpoint,data,page,pages,keyword,new Date().toISOString());
      // Checkpoint each completed page, so Stop or page failures never discard
      // the already captured unique products. Never mix with older scans.
      await saveSourceSnapshot(keyword,source,checkpoint);
      if(activeRun!==run)return;
      store.snapshots[source]=checkpoint;
      if(signal.aborted)return;
      renderProducts();
      const suffix=`${checkpoint.products.length} sản phẩm · ${checkpoint.missingPrice} chưa có giá`;
      setStatus(source,`Đang quét · ${checkpoint.completedPages!.length}/${pages.length} trang · ${suffix}`);
      if(index<pages.length-1)await pauseBeforeNextPage(signal);
    }
    if(signal.aborted||activeRun!==run)return;
    checkpoint={...checkpoint!,complete:true,error:undefined};
    await saveSourceSnapshot(keyword,source,checkpoint);
    if(signal.aborted||activeRun!==run)return;
    store.snapshots[source]=checkpoint;
    setStatus(source,`Hoàn tất ${pages.length}/${pages.length} trang · ${checkpoint!.products.length} sản phẩm · ${checkpoint!.missingPrice} chưa có giá${checkpoint!.skippedFresh?` · Bỏ qua ${checkpoint!.skippedFresh} Fresh`:''}${checkpoint!.skippedUnavailable?` · Bỏ qua ${checkpoint!.skippedUnavailable} Currently unavailable`:''}`);
    renderProducts();
  }catch(error){
    if(activeRun!==run||signal.aborted)return;
    const detail=error instanceof Error?error.message:String(error);
    const completed=checkpoint?.completedPages?.length??0;
    if(checkpoint){
      checkpoint={...checkpoint,complete:false,error:`Trang ${currentPage}: ${detail}`};
      try{await saveSourceSnapshot(keyword,source,checkpoint);store.snapshots[source]=checkpoint;}
      catch(storageError){setMessage(`Lỗi lưu checkpoint: ${String(storageError)}`,'error');}
      renderProducts();
    }
    setStatus(source,`Lỗi: Trang ${currentPage} · ${detail}${completed?` · Đã giữ ${completed}/${pages.length} trang (${checkpoint!.products.length} sản phẩm)`:''}`);
  }
}
async function searchWithPermission(
  sourceSites:SourceSite[],keyword:string,pages:readonly number[],settings:ResearchPageSettings,
):Promise<void>{
  const run=++activeRun,controller=new AbortController();
  keywordSelectionRevision++; // Invalidate any pending DB selection.
  activeAbort=controller;
  setScanning(true);
  try{
    // Keep previous keyword snapshots in a distinct IndexedDB record. For a
    // repeated keyword, show previous results until a new page is saved.
    const record=await ensureKeyword(keyword,settings);
    if(activeRun!==run)return;
    viewingAllKeywords=false;
    savedKeywordRecords=[];
    store={lastKeyword:keyword,snapshots:record.snapshots??{},paging:{...settings}};
    await saveSelectedKeyword(keyword);
    await refreshKeywordOptions(keyword);
    if(activeRun!==run)return;
    setMessage(`Đang tìm "${keyword}" · ${pages.length} trang/nguồn. Các tab Amazon/Walmart giữ nguyên.`);
    renderProducts();
    await Promise.all(sourceSites.map(source=>scanSource(source,keyword,pages,run,controller.signal)));
    if(activeRun===run){
      await refreshKeywordOptions(keyword);
      const failed=sourceSites.filter(source=>status[source].startsWith('Lỗi:'));
      setMessage(failed.length?`${sourceSites.length-failed.length}/${sourceSites.length} nguồn hoàn tất · ${failed.map(s=>SOURCE_CONFIG[s].label).join(', ')} lỗi. Các trang đã quét được giữ trong DB, không tự mở tab.`:
        `Đã hoàn tất ${sourceSites.length} nguồn · ${siteProducts().length} sản phẩm từ ${pages.length} trang/nguồn, đã lưu theo từ khóa.`,failed.length?'error':'success');
    }
  }finally{
    if(activeAbort===controller)activeAbort=null;
    if(activeRun===run){setScanning(false);void refreshTabs();}
  }
}
function exportCsv():void{
  const products=visibleProducts();
  if(!products.length){setMessage('Không có kết quả để xuất CSV.','error');return;}
  // Prefix spreadsheet-formula leading characters to avoid Excel/Sheets formula injection.
  const csvSafe=(value:string|number|null)=>{
    const text=String(value??'');const escaped=/^[\s]*[=+\-@]/.test(text)?`'${text}`:text;
    return '"'+escaped.replace(/"/g,'""')+'"';
  };
  const lines=[['Source','Keyword','Rank','Product ID','Title','Main Price USD','Bought Past Month','Bought Past Month Min','Rating Count','Rating Count Approximate','Average Stars','Image URL','Product URL','Search Page','Page Rank'].map(csvSafe).join(',')];
  for(const p of products)lines.push([SOURCE_CONFIG[p.source].label,p.keyword,p.rank,p.productId,p.title,p.mainPriceUsd,
    p.source==='amazon'?p.boughtPastMonthText??'':'',p.source==='amazon'?p.boughtPastMonthMin??'':'',
    p.ratingCount??'',p.ratingCountApproximate?'Yes':'',p.ratingAverage??'',p.imageUrl,p.productUrl,p.searchPage??1,p.pageRank??p.rank].map(csvSafe).join(','));
  const blob=new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`source-research-${new Date().toISOString().slice(0,10)}.csv`;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
async function main():Promise<void>{
  $('research-version').textContent=`v${APP_VERSION}`;
  $<HTMLButtonElement>('go-dashboard').addEventListener('click',()=>{window.location.assign(chrome.runtime.getURL('dashboard.html'));});
  $<HTMLButtonElement>('sync-tabs').addEventListener('click',()=>{void refreshTabs().then(()=>setMessage('Đã đồng bộ các tab nguồn đang mở.')).catch(e=>setMessage(String(e),'error'));});
  $<HTMLSelectElement>('filter-source').addEventListener('change',renderProducts);
  $<HTMLSelectElement>('source-sort').addEventListener('change',renderProducts);
  for(const id of ['page-start','page-count','page-step'])$<HTMLInputElement>(id).addEventListener('input',updatePagePlan);
  $<HTMLButtonElement>('stop-search').addEventListener('click',()=>{
    // Signal the in-tab AbortController: do not merely ignore the reply.
    activeAbort?.abort();activeAbort=null;
    activeRun++;setScanning(false);
    setMessage('Đã dừng tìm kiếm. Các trang quét thành công đã lưu trong DB; tab đang mở không thay đổi.');
    void refreshKeywordOptions().catch(e=>setMessage(String(e),'error'));
    for(const s of SOURCE_SITES)if(status[s].startsWith('Đang'))setStatus(s,'Đã dừng');
  });
  $<HTMLSelectElement>('saved-keywords').addEventListener('change',()=>{
    if(scanning)return;
    updateDeleteButton();
    const selected=$<HTMLSelectElement>('saved-keywords').value;
    void selectKeywordFromDb(selected).catch(e=>setMessage(e instanceof Error?e.message:String(e),'error'));
  });
  $<HTMLButtonElement>('delete-keyword').addEventListener('click',()=>{void (async()=>{
    if(scanning)return;
    const key=$<HTMLSelectElement>('saved-keywords').value;
    if(!key){setMessage('Hãy chọn một từ khóa cụ thể để xóa.','error');return;}
    const record=await loadKeyword(key);
    if(!record){await refreshKeywordOptions();return;}
    if(!window.confirm(`Xóa từ khóa "${record.keyword}" và kết quả Amazon/Walmart của từ khóa này trong DB? Không ảnh hưởng các từ khóa khác hay Product Library Temu.`))return;
    keywordSelectionRevision++;
    await deleteKeyword(key);
    store=blank();
    $<HTMLInputElement>('keyword').value='';
    const remaining=await listKeywords();
    applyAllKeywords(remaining);
    await saveSelectedKeyword('');
    await refreshKeywordOptions();
    setMessage(`Đã xóa từ khóa "${record.keyword}". Hiển thị ${remaining.length} từ khóa còn lại.`,'success');
  })().catch(e=>setMessage(e instanceof Error?e.message:String(e),'error'));});
  $<HTMLButtonElement>('export-csv').addEventListener('click',exportCsv);
  $<HTMLFormElement>('search-form').addEventListener('submit',event=>{
    event.preventDefault();if(scanning)return;
    let keyword:string,pages:number[],settings:ResearchPageSettings;
    try{
      keyword=normalizeKeyword($<HTMLInputElement>('keyword').value);
      settings=readPageSettings();pages=planResearchPages(settings);
    }catch(e){setMessage(e instanceof Error?e.message:String(e),'error');return;}
    const selected=SOURCE_SITES.filter(s=>$<HTMLInputElement>(`site-${s}`).checked);
    if(!selected.length){setMessage('Hãy chọn ít nhất Amazon hoặc Walmart.','error');return;}
    const unsynced=selected.filter(source=>typeof syncedTabs[source]!=='number');
    if(unsynced.length){
      setMessage(`Chưa đồng bộ: ${unsynced.map(s=>SOURCE_CONFIG[s].label).join(', ')}. Hãy mở trang chủ và bấm Đồng bộ tab.`, 'error');
      return;
    }
    // Called synchronously from user submit; the browser owns permission prompt.
    const origins=selected.map(s=>`${SOURCE_CONFIG[s].origin}/*`);
    void chrome.permissions.request({origins}).then(granted=>{
      if(!granted){setMessage('Chưa cấp quyền truy cập trang Search; không quét.','error');return;}
      void searchWithPermission(selected,keyword,pages,settings).catch(e=>{setScanning(false);setMessage(String(e),'error');});
    }).catch(e=>setMessage(String(e),'error'));
  });
  const saved=await chrome.storage.local.get([SOURCE_RESEARCH_KEY,SOURCE_LAST_KEYWORD_KEY]);
  const legacy=saved[SOURCE_RESEARCH_KEY] as ResearchStorage|undefined;
  if(legacy?.schema===1 && legacy.snapshots && typeof legacy.lastKeyword==='string'){
    // Preserve all available legacy snapshots, including different keywords
    // saved for Amazon and Walmart. Remove the old key only after DB commit.
    await importLegacyResearch(legacy);
    if(!saved[SOURCE_LAST_KEYWORD_KEY] && legacy.lastKeyword)
      await saveSelectedKeyword(legacy.lastKeyword);
    await chrome.storage.local.remove(SOURCE_RESEARCH_KEY);
  }
  const words=await listKeywords();
  // Persist the explicit 'All keywords' choice as an empty string. An absent
  // key (first install) still opens the latest saved individual keyword.
  const savedSelection=saved[SOURCE_LAST_KEYWORD_KEY];
  if(savedSelection===''&&Object.prototype.hasOwnProperty.call(saved,SOURCE_LAST_KEYWORD_KEY)&&words.length){
    applyAllKeywords(words);
    applyPageInputs(DEFAULT_PAGE_SETTINGS);
    await refreshKeywordOptions();
  }else{
    const selected=savedSelection || legacy?.lastKeyword || words[0]?.keyword;
    let record:KeywordResearchRecord|undefined;
    if(selected){try{record=await loadKeyword(selected);}catch{}}
    record??=words[0];
    if(record)applyKeywordRecord(record);
    else {applyPageInputs(DEFAULT_PAGE_SETTINGS);renderProducts();}
    await refreshKeywordOptions(record?.key);
  }
  await refreshTabs();
}
void main().catch(e=>setMessage(e instanceof Error?e.message:String(e),'error'));

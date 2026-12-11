import {eligibleInactiveEditTargets} from '../seller/inactive-edit-policy';
import {QueueEngine} from './engine';
import {PriceUpdateService} from './price-update-service';
import {openSellerProductsTabs,readSellerOperations} from './seller-operations';
import {sellerTabsWithLiveMall,requireSellerShopTab,replacementSellerTab,sellerTabIsClosed} from './seller-mall-sync';
import {chooseSellerTab} from '../seller/tab-choice';
import {checkScanPage} from '../seller/scan-policy';
import {chromeDependencies} from './chrome-gateway';
import {exportLog} from './log';
import {normalizeScan,isTemuShopUrl,validateSelectionOrder} from '../database/models';
import {saveScan,saveCapturedProduct,saveImageSelection,productsAll,scanSessions,addBatch,saveListingHistory,listingsForMall,exportBackup,saveSuggestedBaseOverride,deleteLibraryProducts,databaseConnectionRevision} from '../database/indexed-db';
import {normalizeProductCapture,isTemuDetailPage,type CapturedPageFields} from '../product-capture/model';
import {assertLibraryDeleteAvailable,validLibraryDeleteKeys} from '../library/deletion';
import {confirmedReceiptInputs,legacyReceiptInputs,requireSellerMallId,submittedSourceIds} from '../listings/history';
import {DEFAULT_SELLER_MALL_ID} from '../shared/config';
import {AppError,toIssue} from '../shared/errors';
import type {DashboardRequest,DashboardResponse,DashboardCommand,SourceProduct,ScanSession,SellerTarget,ListingTargetView,ContentRequest,EvidenceEvent} from '../shared/types';

const engine=new QueueEngine(chromeDependencies);
const priceUpdates=new PriceUpdateService(engine);
const TARGET_KEY='topSalesManagerTargetSnapshot';
const SCAN_KEY='topSalesManagerScanStatus';
const LEGACY_MIGRATION_KEY='topSalesManagerListingHistoryMigratedV1';
const MAX_SELLER_PAGES=200;
type TargetSnapshot={view?:ListingTargetView;windowId:number;tabId:number;capturedAt:string;targets:SellerTarget[];sellerMallId?:string;
  complete:boolean;rowsScanned:number;skippedCount:number;pagesScanned:number;totalRows?:number};
type ScanStatus={status:'idle'|'running'|'success'|'partial'|'error';tabId?:number;message?:string;startedAt?:string;lastProgressAt?:string;count?:number;seeMoreClicks?:number};
let controllerPromise:Promise<unknown>=Promise.resolve();
const serialize=<T>(fn:()=>Promise<T>):Promise<T>=>{
  const current=controllerPromise.catch(()=>undefined).then(fn);controllerPromise=current;return current;
};
const uuid=()=>crypto.randomUUID();
async function recoverTargetAnchor(target:TargetSnapshot,mallId:string,windowId:number):Promise<TargetSnapshot> {
  if(target.windowId!==windowId||target.sellerMallId!==mallId)
    throw new AppError('BATCH_MALL_LOCKED','Snapshot Seller không thuộc Mall hoặc cửa sổ của batch hiện tại.');
  if(!await sellerTabIsClosed(target.tabId)) {
    await requireSellerShopTab({tabId:target.tabId,windowId,sellerMallId:mallId});
    return target;
  }
  const replacement=await replacementSellerTab({sellerMallId:mallId,excludeTabId:target.tabId,windowId});
  if(!replacement)throw new AppError('SELLER_MALL_ANCHOR_LOST','Tab Seller ban đầu đã đóng và không có tab dự phòng đúng Mall ID trong cùng cửa sổ.');
  const updated={...target,tabId:replacement.tabId};
  await chrome.storage.local.set({[TARGET_KEY]:updated});
  return updated;
}
async function getTargetSnapshot():Promise<TargetSnapshot|undefined> {
  const saved=await chrome.storage.local.get(TARGET_KEY);
  const snapshot=saved[TARGET_KEY] as TargetSnapshot|undefined;
  // v1.3.28 snapshots did not check Temu's suggested Base Price / Apply.
  // Never reuse older Inactive eligibility decisions after this rule change.
  if(snapshot?.view==='Inactive' && snapshot.targets.some(t=>
    t.inactiveReviewChecked!==true || typeof t.inactivePriceOfferBlocked!=='boolean'))return undefined;
  return snapshot;
}
async function getScanStatus():Promise<ScanStatus> {
  const data=await chrome.storage.local.get(SCAN_KEY),status=data[SCAN_KEY] as ScanStatus|undefined;
  const lastActivity=status?.lastProgressAt??status?.startedAt;
  // Full-catalog research can take a long time. Progress heartbeats
  // prevent marking a healthy scan as stale.
  if(status?.status==='running'&&lastActivity&&Date.now()-Date.parse(lastActivity)>90*60_000)
    return {status:'error',tabId:status.tabId,message:'Previous scan stopped reporting progress. Check the shop tab and scan again.'};
  return status??{status:'idle'};
}
async function setScanStatus(data:ScanStatus):Promise<void> {await chrome.storage.local.set({[SCAN_KEY]:data});}
/** Synchronize durable engine receipts with the per-Seller-Mall listing ledger.
 * All migrated v0.1.8 records are attributed ONLY to the user-confirmed
 * legacy Seller Mall ID. New receipts carry their batch's locked Mall ID. */
const synchronizedReceipts=new Set<string>();
let reconciledConnectionRevision=databaseConnectionRevision();
async function reconcileProductReceipts():Promise<void> {
  const [state,products]=await Promise.all([engine.snapshot(),productsAll()]);
  // A user can delete IndexedDB while this MV3 worker remains alive. The
  // in-memory receipt cache may then refer to rows that no longer exist.
  // Recheck the durable ledger whenever the database connection is replaced;
  // saveListingHistory is idempotent and never overwrites confirmed receipts.
  if(reconciledConnectionRevision!==databaseConnectionRevision()){
    synchronizedReceipts.clear();
    reconciledConnectionRevision=databaseConnectionRevision();
  }
  const migration=await chrome.storage.local.get(LEGACY_MIGRATION_KEY);
  if(!migration[LEGACY_MIGRATION_KEY]) {
    const imported=legacyReceiptInputs(products,state.completionHistory,DEFAULT_SELLER_MALL_ID);
    await saveListingHistory(imported);
    // Set the checkpoint ONLY after database commit, so reloads are safe.
    await chrome.storage.local.set({[LEGACY_MIGRATION_KEY]:{
      sellerMallId:DEFAULT_SELLER_MALL_ID,count:imported.length,migratedAt:new Date().toISOString()
    }});
  }
  const confirmed=confirmedReceiptInputs(products,state.completionHistory,DEFAULT_SELLER_MALL_ID);
  const pending=confirmed.filter(r=>!synchronizedReceipts.has(`${r.sellerMallId}:${r.sourceGoodsId}:${r.targetGoodsId}`));
  await saveListingHistory(pending);
  for(const r of pending)synchronizedReceipts.add(`${r.sellerMallId}:${r.sourceGoodsId}:${r.targetGoodsId}`);
}
async function overview(sellerMallId?:string):Promise<DashboardResponse> {
  const mallId=sellerMallId===undefined?undefined:requireSellerMallId(sellerMallId);
  await reconcileProductReceipts();
  const [state,products,sessions,snapshot,scan,history,migration,priceUpdate]=await Promise.all([
    engine.snapshot(),productsAll(),scanSessions(),getTargetSnapshot(),getScanStatus(),
    mallId?listingsForMall(mallId):Promise.resolve([]),chrome.storage.local.get(LEGACY_MIGRATION_KEY),priceUpdates.engine.snapshot()
  ]);
  return {ok:true,sellerMallId:mallId,submittedSourceGoodsIds:mallId?[...submittedSourceIds(history,mallId)]:[],
    legacyImportedCount:Number(migration[LEGACY_MIGRATION_KEY]?.count??0),
    state,products,sessions,priceUpdate,targetView:snapshot?.complete && snapshot.sellerMallId===mallId?(snapshot.view??'Incomplete'):undefined,targets:snapshot?.complete && snapshot.sellerMallId===mallId?snapshot.targets:[],
    sellerScan:snapshot?.complete && snapshot.sellerMallId===mallId?{complete:true,rowsScanned:snapshot.rowsScanned,eligibleCount:snapshot.targets.length,
      skippedCount:snapshot.skippedCount,pagesScanned:snapshot.pagesScanned,totalRows:snapshot.totalRows}:undefined,scan};
}
async function shopTabs():Promise<DashboardResponse> {
  const tabs=await chrome.tabs.query({});
  return {ok:true,tabs:tabs.filter(tab=>tab.id!==undefined&&isTemuShopUrl(tab.url??'')).map(tab=>({id:tab.id!,title:tab.title??'Temu Shop',url:tab.url!}))};
}
async function scanShop(tabId:number):Promise<DashboardResponse> {
  const tab=await chrome.tabs.get(tabId);
  if(!tab.url||!isTemuShopUrl(tab.url))throw new AppError('SHOP_TAB_REQUIRED','Select an open Temu competitor shop tab.');
  const scan=await getScanStatus();
  if(scan.status==='running')throw new AppError('SCAN_RUNNING','A research scan is already running. Use Stop before starting another scan.');
  await setScanStatus({status:'running',tabId,startedAt:new Date().toISOString(),message:'Scanning the full shop catalog (including products without Sold)...'});
  try {await chrome.scripting.executeScript({target:{tabId},files:['collector.js'],world:'ISOLATED'});}
  catch(error) {await setScanStatus({status:'error',tabId,message:String(error)});throw new AppError('SCAN_INJECTION_FAILED','Could not run the scan on this Temu shop tab.');}
  return {ok:true,scan:await getScanStatus(),note:'All Items scan started. Open the shop tab to see progress.'};
}
async function stopScan(tabId:number):Promise<DashboardResponse> {
  const scan=await getScanStatus();
  if(scan.status!=='running'||scan.tabId!==tabId)throw new AppError('SCAN_NOT_RUNNING','Choose the tab currently being scanned to stop it.');
  await chrome.scripting.executeScript({target:{tabId},world:'ISOLATED',func:()=>{
    (window as unknown as Record<string,unknown>).__TEMU_TOP_SALES_SCANNER_CANCELLED__=true;
  }});
  return {ok:true,note:'Cancel requested. The scanner will stop at its next safe checkpoint.'};
}
async function scanSeller(windowId:number,sellerMallId:string,selectedTabId?:number,view:ListingTargetView='Incomplete'):Promise<DashboardResponse> {
  const mallId=requireSellerMallId(sellerMallId);
  if(!Number.isInteger(windowId)||windowId<0)throw new AppError('WINDOW_REQUIRED','Open the Dashboard from the same Chrome window as Seller Center.');
  const state=await engine.snapshot();
  if(state.status==='Running'||state.status==='Pausing')throw new AppError('RUN_ACTIVE','Pause the active listing run before scanning Seller rows.');
  if(['Paused','Ready'].includes(state.status)&&state.sellerMallId&&state.sellerMallId!==mallId)
    throw new AppError('BATCH_MALL_LOCKED','The unfinished batch belongs to a different Seller Mall ID. Resume or resolve that batch first.');
  const candidates=(await chrome.tabs.query({windowId,url:'https://seller.temu.com/products.html*'})).filter(t=>t.id!==undefined);
  if(selectedTabId!==undefined && !candidates.some(t=>t.id===selectedTabId))
    throw new AppError('SELLER_TAB_CHANGED','The selected Seller tab is not an open Products tab in this Chrome window.');
  if(!candidates.length)throw new AppError('SELLER_TAB_REQUIRED','Open seller.temu.com/products.html, switch to Incomplete, and try again.');
  // Do not choose the first matching Products tab: multiple Seller tabs can be
  // open in one window, and the first may be displaying All or Active.
  // An explicit tab choice is authoritative; never probe other Seller tabs
  // (possibly belonging to different shops) when the operator selected one.
  const tab=selectedTabId!==undefined?candidates.find(t=>t.id===selectedTabId)!:chooseSellerTab(await Promise.all(candidates.map(async candidate=>{
    try {
      const request:ContentRequest={channel:'top-sales-manager/content',runId:'target-scan',commandId:`probe:${uuid()}`,action:{type:'PROBE_SELLER_TAB'}};
      const result=await chromeDependencies.send(candidate.id!,request);
      return {tab:candidate,state:result.ok?result.data?.sellerTabState??'unknown':'unknown'};
    }catch {return {tab:candidate,state:'unknown' as const};}
  })));
  return chromeDependencies.lease(async()=>{
    // Never reuse an old/partial snapshot after a new scan was requested.
    // This does not touch the durable engine batch already being processed.
    await chrome.storage.local.remove(TARGET_KEY);
    const assertShop=()=>requireSellerShopTab({tabId:tab.id!,windowId,sellerMallId:mallId});
    await assertShop();
    const reset:ContentRequest={channel:'top-sales-manager/content',runId:'target-scan',
      commandId:`first:${uuid()}`,action:{type:'RESET_TARGET_PAGE',view}};
    const prepared=await chromeDependencies.send(tab.id!,reset);
    await assertShop();
    if(!prepared.ok)throw prepared.error??new AppError('SELLER_FIRST_PAGE_FAILED','Could not reset Seller to page 1.');
    const eligible:SellerTarget[]=[],inactiveRows:SellerTarget[]=[],ids=new Set<string>();
    let totalRows:number|undefined,rowsScanned=0,pagesScanned=0;
    for(let page=1;page<=MAX_SELLER_PAGES;page++) {
      await assertShop();
      const request:ContentRequest={channel:'top-sales-manager/content',runId:'target-scan',commandId:`target-scan:${uuid()}`,action:{type:'SCAN_TARGET_PAGE',view}};
      const result=await chromeDependencies.send(tab.id!,request);
      await assertShop();
      if(!result.ok)throw result.error??new AppError('SELLER_SCAN_FAILED','Seller page scan failed.');
      const data=result.data;
      if(!data?.targets?.length||!data.pageSignature)throw new AppError('SELLER_SCAN_EMPTY','Could not read Seller targets on this page.');
      if(data.totalRows!==undefined){
        if(totalRows!==undefined&&totalRows!==data.totalRows)throw new AppError('SELLER_TOTAL_CHANGED','Seller total changed during scanning. Scan again.');
        totalRows=data.totalRows;
      }
      for(const item of data.targets){
        if(!/^\d{1,40}$/.test(item.goodsId))throw new AppError('SELLER_ID_INVALID','A Seller row had no valid Goods ID; the scan was not saved.');
        if(view==='Inactive'){
          // Keep ALL SKU rows through the last page: a blocked SKU may appear
          // after an editable one for the same Goods ID. Filter as a group.
          inactiveRows.push({...item,page,orderIndex:rowsScanned});
          rowsScanned++;continue;
        }
        if(ids.has(item.goodsId))throw new AppError('SELLER_PAGE_REPEATED',
          'Duplicate Seller Goods IDs were found across pages. Scan stopped to protect order.');
        ids.add(item.goodsId);
        if(item.eligible)eligible.push({...item,page,orderIndex:rowsScanned});
        rowsScanned++;
      }
      pagesScanned=page;
      const decision=checkScanPage({page,scannedRows:rowsScanned,newRows:data.targets.length,expectedTotal:totalRows,
        currentPage:data.currentPage,hasNext:Boolean(data.hasNext),paginationUncertain:Boolean(data.paginationUncertain),maxPages:MAX_SELLER_PAGES});
      if(decision==='done')break;
      const next:ContentRequest={channel:'top-sales-manager/content',runId:'target-scan',commandId:`next:${uuid()}`,action:{type:'NEXT_TARGET_PAGE',expectedSignature:data.pageSignature,view}};
      const moved=await chromeDependencies.send(tab.id!,next);
      await assertShop();
      if(!moved.ok)throw moved.error??new AppError('SELLER_NEXT_FAILED','Cannot advance Seller pagination.');
      if(!moved.data?.clicked)throw new AppError('SELLER_NEXT_FAILED','Seller Next did not move; the target queue was not saved.');
    }
    if(!rowsScanned)throw new AppError('SELLER_TARGETS_EMPTY','No Seller target rows found.');
    // Only eligible Seller IDs enter the queue. One blocked-review SKU or
    // one Base Price Apply suggestion excludes the entire Inactive Goods ID.
    const queueTargets=view==='Inactive'?eligibleInactiveEditTargets(inactiveRows):eligible;
    const snapshot:TargetSnapshot={view,windowId,tabId:tab.id!,sellerMallId:mallId,capturedAt:new Date().toISOString(),
      targets:queueTargets,rowsScanned,skippedCount:rowsScanned-queueTargets.length,pagesScanned,totalRows,complete:true};
    await requireSellerShopTab({tabId:tab.id!,windowId,sellerMallId:mallId});
    await chrome.storage.local.set({[TARGET_KEY]:snapshot});
    if(state.status==='Paused'&&state.targetView===view&&state.notice?.includes('targets exhausted')&&queueTargets.length)
      await engine.command({type:'ADD_TARGETS',targets:queueTargets});
    // Return Seller to page 1 so the next action begins from a predictable view.
    // A failure here must not invalidate the verified snapshot already saved.
    try {const restore:ContentRequest={channel:'top-sales-manager/content',runId:'target-scan',commandId:`restore:${uuid()}`,action:{type:'RESET_TARGET_PAGE',view}};
      await chromeDependencies.send(tab.id!,restore);}catch{/* Snapshot is already complete. */}
    return {ok:true,targetView:view,targets:queueTargets,sellerScan:{rowsScanned,eligibleCount:queueTargets.length,skippedCount:rowsScanned-queueTargets.length,pagesScanned,totalRows,complete:true},
      note:`Scanned ${rowsScanned} Seller rows across ${pagesScanned} page(s); queued ${queueTargets.length} eligible targets (${rowsScanned-queueTargets.length} filtered).`};
  });
}
async function createAndStart(keys:string[],windowId:number,sellerMallId:string):Promise<DashboardResponse> {
  const mallId=requireSellerMallId(sellerMallId);
  if(!Array.isArray(keys)||!keys.length||keys.length>3000||keys.some(k=>typeof k!=='string'))throw new AppError('SELECTION_INVALID','Select between 1 and 3,000 unique source products.');
  await reconcileProductReceipts();
  const [products,history]=await Promise.all([productsAll(),listingsForMall(mallId)]);
  const alreadySubmitted=submittedSourceIds(history,mallId),lookup=new Map(products.map(p=>[p.key,p]));
  if(new Set(keys).size!==keys.length)throw new AppError('SELECTION_DUPLICATE','Source selection contains duplicates.');
  const selected=keys.map(k=>lookup.get(k));
  if(selected.some(p=>!p))throw new AppError('SOURCE_MISSING','Some selected products no longer exist in the database.');
  const chosen=validateSelectionOrder(selected as SourceProduct[]);
  if(new Set(chosen.map(p=>p.sourceGoodsId)).size!==chosen.length)throw new AppError('SOURCE_DUPLICATE_GOODS_ID','Only one product record per Source Goods ID can be submitted to this Seller Mall.');
  for(const p of chosen){
    if(alreadySubmitted.has(p.sourceGoodsId))throw new AppError('SOURCE_ALREADY_USED',`Goods ID ${p.sourceGoodsId} has already been submitted to Seller Mall ${mallId}.`);
    if(!p.imageUrl)throw new AppError('IMAGE_MISSING',`No valid Main image URL: ${p.title.slice(0,75)}`);
    if(p.title.length>500)throw new AppError('TITLE_TOO_LONG','Source title exceeds the Seller editor length limit.');
  }
  const snap=await getTargetSnapshot();
  if(!snap?.complete||snap.windowId!==windowId||snap.sellerMallId!==mallId)throw new AppError('SELLER_SCAN_REQUIRED','Read all Seller Incomplete pages for the selected Seller Mall ID before starting.');
  if(Date.now()-Date.parse(snap.capturedAt)>30*60_000)throw new AppError('SELLER_SCAN_STALE','Seller target snapshot is over 30 minutes old. Scan again before starting.');
  if(!snap.targets.length)throw new AppError('NO_ELIGIBLE_TARGETS',snap.view==='Inactive'?'No Inactive Seller target rows were found.':'No Seller rows have Product to be completed and a verified green Base price or valid Edit action.');
  const batchId=uuid();
  const items=chosen.map((p,index)=>({goodsId:'',sourceKey:p.key,sourceOrder:index,productName:p.title,imageSource:'URL' as const,images:[p.imageUrl]}));
  await engine.command({type:'LOAD_BATCH',batchId,sellerMallId:mallId,targetView:snap.view??'Incomplete',items,targets:snap.targets});
  await addBatch({id:batchId,createdAt:new Date().toISOString(),sellerMallId:mallId,sourceKeys:chosen.map(p=>p.key),sellerTargetCount:snap.targets.length,status:'created'});
  const state=await engine.command({type:'START',windowId});
  return {ok:true,state,note:`Started ${chosen.length} selected sources for Seller Mall ${mallId} with ${snap.targets.length} eligible targets.`};
}
async function removeLibraryProducts(rawKeys:unknown):Promise<DashboardResponse> {
  const keys=validLibraryDeleteKeys(rawKeys);
  const [state,scan]=await Promise.all([engine.snapshot(),getScanStatus()]);
  assertLibraryDeleteAvailable(state.status,scan.status);
  // Persist old receipts before their source records are removed from the Library.
  await reconcileProductReceipts();
  const deletedCount=await deleteLibraryProducts(keys);
  return {ok:true,deletedCount,note:`Deleted ${deletedCount} research product(s) from Product Library. Confirmed Seller listing history remains intact.`};
}
async function route(command:DashboardCommand):Promise<DashboardResponse> {
  if(['SELLER_OP_SCAN','SCAN_SELLER','CREATE_AND_START','RESUME','RETRY','CHECK_RESULT'].includes(command.type))
    await priceUpdates.assertOtherOperationAllowed();
  switch(command.type) {
    case 'PRICE_UPDATE_STATE':return {ok:true,priceUpdate:await priceUpdates.engine.snapshot()};
    case 'PRICE_UPDATE_START':return {ok:true,priceUpdate:await priceUpdates.start(command.planId,command.itemIds)};
    case 'PRICE_UPDATE_PAUSE':return {ok:true,priceUpdate:await priceUpdates.engine.pause()};
    case 'PRICE_UPDATE_RESUME':return {ok:true,priceUpdate:await priceUpdates.engine.resume()};
    case 'PRICE_UPDATE_RETRY':return {ok:true,priceUpdate:await priceUpdates.engine.retry()};
    case 'PRICE_UPDATE_CHECK':return {ok:true,priceUpdate:await priceUpdates.engine.checkResult()};
    case 'PRICE_UPDATE_RESET':return {ok:true,priceUpdate:await priceUpdates.engine.reset()};
    case 'OVERVIEW':return overview(command.sellerMallId);
    case 'SHOP_TABS':return shopTabs();
    case 'SELLER_OP_TABS':{
      const found=await sellerTabsWithLiveMall();
      return {ok:true,sellerTabs:found.tabs};
    }
    case 'SELLER_OP_SCAN': {
      const state=await engine.snapshot();
      if(['Running','Pausing'].includes(state.status))throw new AppError('LISTING_RUN_ACTIVE','Pause the Initial Listing Queue before scanning Seller Operations in a Seller tab.');
      // Confirmed receipt mapping is required for Price Update. Reject removed
      // operations before scanning so stale clients cannot invoke them.
      if(command.operation!=='price')throw new AppError('SELLER_OPERATION_INVALID','Only Base Price Update is supported.');
      await reconcileProductReceipts();
      // A closed Products tab is replaceable. Restart the read from page 1
      // on another tab with a verified identical Mall; NEVER merge partial rows.
      let active={...command};
      let snapshot:Awaited<ReturnType<typeof readSellerOperations>>|undefined;
      for(let attempt=0;attempt<2;attempt++){
        try {
          const linked=await requireSellerShopTab(active);
          const verifyShop=()=>requireSellerShopTab({tabId:active.tabId,windowId:active.windowId,sellerMallId:linked.sellerMallId}).then(()=>undefined);
          snapshot=await readSellerOperations({...active,sellerMallId:linked.sellerMallId},verifyShop);
          await verifyShop(); // never return rows from a switched Mall
          break;
        }catch(error){
          if(attempt!==0||!await sellerTabIsClosed(active.tabId))throw error;
          const next=await replacementSellerTab({sellerMallId:command.sellerMallId,excludeTabId:active.tabId});
          if(!next)throw new AppError('SELLER_TAB_CLOSED','Tab Seller đang quét đã đóng; không tìm thấy tab khác thuộc cùng Mall ID. Không lưu dữ liệu chưa đủ.');
          active={...active,tabId:next.tabId,windowId:next.windowId};
        }
      }
      if(!snapshot)throw new AppError('SELLER_READ_INVALID','Không nhận được danh sách Seller hợp lệ.');
      return {ok:true,sellerOperations:snapshot,priceUpdate:await priceUpdates.prepare(snapshot)};
    }
    case 'SCAN_SHOP':return scanShop(command.tabId);
    case 'STOP_SCAN':return stopScan(command.tabId);
    case 'SCAN_SELLER':{
      if(command.tabId===undefined)throw new AppError('SELLER_TAB_REQUIRED','Choose a Seller Products tab with a detected Mall ID before scanning Initial Listing targets.');
      let tabId=command.tabId;
      // When a tab closes DURING an Incomplete scan, retry a full scan from
      // page one on a verified same-Mall tab; never merge partial target rows.
      for(let attempt=0;attempt<2;attempt++){
        try {
          if(await sellerTabIsClosed(tabId))throw new AppError('SELLER_TAB_CLOSED','Tab Seller đang quét đã đóng.');
          const link=await requireSellerShopTab({tabId,windowId:command.windowId,sellerMallId:command.sellerMallId});
          return await scanSeller(command.windowId,link.sellerMallId,tabId,command.view??'Incomplete');
        }catch(error){
          if(attempt!==0||!await sellerTabIsClosed(tabId))throw error;
          const alternate=await replacementSellerTab({sellerMallId:command.sellerMallId,excludeTabId:tabId,windowId:command.windowId});
          if(!alternate)throw new AppError('SELLER_TAB_CLOSED','Tab Seller đã đóng, không có tab dự phòng cùng Mall ID trong cửa sổ. Không lưu kết quả quét thiếu.');
          tabId=alternate.tabId;
        }
      }
      throw new AppError('SELLER_SCAN_FAILED','Không thể quét Seller từ các tab cùng shop.');
    }
    case 'CREATE_AND_START':{
      const target=await getTargetSnapshot();
      if(!target?.tabId)throw new AppError('SELLER_SCAN_REQUIRED','Read Seller Incomplete from the current Seller Shop Tab first.');
      const anchor=await recoverTargetAnchor(target,command.sellerMallId,target.windowId);
      if(anchor.windowId!==command.windowId)throw new AppError('BATCH_MALL_LOCKED','Cửa sổ Seller hiện tại khác cửa sổ đã quét.');
      return createAndStart(command.sourceKeys,command.windowId,command.sellerMallId);
    }
    case 'PAUSE':case 'RESET_QUEUE':return {ok:true,state:await engine.command({type:command.type})};
    case 'RESUME':case 'RETRY':case 'CHECK_RESULT':{
      const state=await engine.snapshot();
      if(!state.sellerMallId||state.windowId===undefined)
        throw new AppError('BATCH_MALL_MISSING','The existing batch has no valid Seller Mall context.');
      const target=await getTargetSnapshot();
      if(!target?.tabId||target.sellerMallId!==state.sellerMallId||target.windowId!==state.windowId)
        throw new AppError('BATCH_MALL_LOCKED','Saved target snapshot does not match the current batch Mall. No command was executed.');
      await recoverTargetAnchor(target,state.sellerMallId,state.windowId);
      return {ok:true,state:await engine.command({type:command.type})};
    }
    case 'SET_TIMING':return {ok:true,state:await engine.command({type:'SET_TIMING',timing:command.timing})};
    case 'DELETE_LIBRARY_PRODUCTS':return removeLibraryProducts(command.sourceKeys);
    case 'SET_SUGGESTED_BASE':await saveSuggestedBaseOverride(command.sourceKey,command.basePrice);return {ok:true,note:'Suggested Base saved.'};
    case 'SAVE_IMAGE_SELECTION':await saveImageSelection(command.sourceKey,command.includedUrls,command.mainUrl);return {ok:true,note:'Đã lưu lựa chọn ảnh.'};
    case 'EXPORT_BACKUP':{
      const backup=JSON.parse(await exportBackup()) as Record<string,unknown>;
      backup.priceUpdate=await priceUpdates.engine.snapshot();
      return {ok:true,backup:JSON.stringify(backup,null,2)};
    }
    case 'EXPORT_LOG':return {ok:true,log:exportLog(await engine.snapshot())};
    default:throw new AppError('UNKNOWN_COMMAND','Dashboard command is not supported.');
  }
}
async function handleScanResult(payload:unknown,sender:chrome.runtime.MessageSender,tabId:number):Promise<unknown> {
  const scan=await getScanStatus();
  if(scan.status!=='running'||scan.tabId!==tabId)throw new AppError('SCAN_NOT_REQUESTED','A scan was not started from this Dashboard.');
  const {session,products}=normalizeScan(payload as Record<string,unknown>,sender.tab?.url??'');
  if(session.scanMode!=='All items')throw new AppError('SCAN_MODE_MISMATCH','Only the All items scanner may save research results.');
  await saveScan(session,products);
  const pricedCount=products.filter(p=>typeof p.price==='number'&&Number.isFinite(p.price)).length;
  const priceIncomplete=pricedCount<products.length;
  const priceInfo=`Giá đối thủ: ${pricedCount}/${products.length} sản phẩm`;
  const priceWarning=priceIncomplete?' · Một số giá chưa đọc được từ Temu; kiểm tra trang shop và quét lại nếu cần.':'';
  const message=session.complete===false
    ?`Quét chưa đầy đủ: lưu ${products.length} sản phẩm. ${session.warning} · ${priceInfo}${priceWarning}`
    :`Đã lưu ${products.length} sản phẩm (${session.productsWithSold} có lượt bán). ${priceInfo}${priceWarning}`;
  await setScanStatus({status:session.complete===false?'partial':'success',tabId,message,count:products.length,seeMoreClicks:session.seeMoreClicks});
  await chrome.tabs.sendMessage(tabId,{type:'TEMU_SAVE_STATUS',ok:true,partial:session.complete===false,priceIncomplete,message}).catch(()=>undefined);
  return {ok:true,count:products.length,complete:session.complete!==false};
}
async function handleScanError(reason:string,tabId:number):Promise<unknown> {
  const scan=await getScanStatus();
  if(scan.status==='running'&&scan.tabId===tabId)await setScanStatus({...scan,status:'error',message:reason.slice(0,500)});
  return {ok:true};
}
async function handleScanProgress(tabId:number,count:unknown,clicks:unknown):Promise<unknown> {
  const scan=await getScanStatus();
  if(scan.status!=='running'||scan.tabId!==tabId)return {ok:false};
  const items=Math.max(0,Math.min(15_000,Number(count)||0));
  const seeMoreClicks=Math.max(0,Math.min(1000,Number(clicks)||0));
  await setScanStatus({...scan,lastProgressAt:new Date().toISOString(),count:items,seeMoreClicks,
    message:`All Items: ${items} items read · See more ${seeMoreClicks} times. Scan continues...`});
  return {ok:true};
}
/** Only detail tabs show Get Product; elsewhere the original icon still opens Dashboard. */
async function syncCapturePopup(tabId:number,url:string|undefined):Promise<void> {
  try {await chrome.action.setPopup({tabId,popup:url&&isTemuDetailPage(url)?'product-capture.html':''});}
  catch {/* The tab may have closed during navigation. */}
}
chrome.tabs.onActivated.addListener(({tabId})=>{void chrome.tabs.get(tabId).then(tab=>syncCapturePopup(tabId,tab.url),()=>undefined);});
chrome.tabs.onUpdated.addListener((tabId,changes,tab)=>{
  if(changes.url!==undefined || changes.status==='complete')void syncCapturePopup(tabId,tab.url);
});
chrome.runtime.onStartup.addListener(()=>{void chrome.tabs.query({}).then(tabs=>Promise.all(tabs.filter(t=>t.id!==undefined).map(t=>syncCapturePopup(t.id!,t.url))),()=>undefined);});
void chrome.tabs.query({}).then(tabs=>Promise.all(tabs.filter(t=>t.id!==undefined).map(t=>syncCapturePopup(t.id!,t.url))),()=>undefined);
chrome.action.onClicked.addListener(()=>{void (async()=>{
  const url=chrome.runtime.getURL('dashboard.html');const existing=await chrome.tabs.query({url});
  const tab=existing.find(t=>t.id!==undefined);
  if(tab?.id!==undefined){await chrome.tabs.update(tab.id,{active:true});if(tab.windowId!==undefined)await chrome.windows.update(tab.windowId,{focused:true});}
  else await chrome.tabs.create({url,active:true});
})().catch(()=>undefined);});
chrome.runtime.onMessage.addListener((message:unknown,sender,sendResponse)=>{
  if(!message||typeof message!=='object'||sender.id!==chrome.runtime.id||!('channel' in message)&&!('type' in message))return false;
  if((message as {channel?:string}).channel==='top-sales-manager/product-capture') {
    if(sender.url!==chrome.runtime.getURL('product-capture.html'))return false;
    const data=message as {type?:string;tabId?:number;fields?:CapturedPageFields};
    if(data.type!=='SAVE_CAPTURE'||!Number.isSafeInteger(data.tabId)||!data.fields)return false;
    void serialize(async()=>{
      const tab=await chrome.tabs.get(data.tabId!);
      if(!tab.url||!isTemuDetailPage(tab.url))throw new AppError('CAPTURE_TAB_INVALID','Tab sản phẩm không còn mở trên Temu.');
      const product=normalizeProductCapture(data.fields!,tab.url);
      const result=await saveCapturedProduct(product);
      return {ok:true,result};
    }).then(sendResponse,error=>sendResponse({ok:false,error:toIssue(error)}));
    return true;
  }
  if((message as {channel?:string}).channel==='top-sales-manager/dashboard') {
    if(sender.url!==chrome.runtime.getURL('dashboard.html')||!sender.tab)return false;
    const request=message as DashboardRequest;
    const valid=['PRICE_UPDATE_STATE','PRICE_UPDATE_START','PRICE_UPDATE_PAUSE','PRICE_UPDATE_RESUME','PRICE_UPDATE_RETRY','PRICE_UPDATE_CHECK','PRICE_UPDATE_RESET','OVERVIEW','SHOP_TABS','SELLER_OP_TABS','SELLER_OP_SCAN','SCAN_SHOP','STOP_SCAN','SCAN_SELLER','CREATE_AND_START','PAUSE','RESUME','RETRY','CHECK_RESULT','RESET_QUEUE','SET_TIMING','EXPORT_BACKUP','EXPORT_LOG','SET_SUGGESTED_BASE','SAVE_IMAGE_SELECTION','DELETE_LIBRARY_PRODUCTS'];
    if(!request.command||!valid.includes(request.command.type))return false;
    void serialize(()=>route(request.command)).then(sendResponse,error=>sendResponse({ok:false,error:toIssue(error)} satisfies DashboardResponse));return true;
  }
  if((message as {channel?:string}).channel==='top-sales-manager/evidence'&&sender.tab?.id!==undefined&&sender.tab.url?.startsWith('https://seller.temu.com/')) {
    const request=message as EvidenceEvent;
    if(!request.evidence||typeof request.runId!=='string'||typeof request.goodsId!=='string')return false;
    void engine.acceptEvidence(sender.tab.id,request.runId,request.goodsId,request.evidence).then(()=>sendResponse({ok:true}),()=>sendResponse({ok:false}));return true;
  }
  const type=(message as {type?:string}).type,tabId=sender.tab?.id;
  if(type==='TEMU_SCAN_STARTED'&&tabId!==undefined) {sendResponse({ok:true});return false;}
  if(type==='TEMU_SCAN_CONFIG'&&tabId!==undefined&&isTemuShopUrl(sender.tab?.url??'')) {
    void getScanStatus().then(scan=>sendResponse(scan.status==='running'&&scan.tabId===tabId?{ok:true}:{ok:false}),()=>sendResponse({ok:false}));
    return true;
  }
  if(type==='TEMU_SCAN_PROGRESS'&&tabId!==undefined&&isTemuShopUrl(sender.tab?.url??'')) {
    const m=message as {count?:unknown;seeMoreClicks?:unknown};
    void serialize(()=>handleScanProgress(tabId,m.count,m.seeMoreClicks)).then(sendResponse,()=>sendResponse({ok:false}));return true;
  }
  if(type==='TEMU_SCAN_ERROR'&&tabId!==undefined) {
    const reason=String((message as {error?:unknown}).error??'Unknown scan failure');
    void serialize(()=>handleScanError(reason,tabId)).then(sendResponse,()=>sendResponse({ok:false}));return true;
  }
  if(type==='TEMU_SCAN_RESULT'&&tabId!==undefined) {
    void serialize(()=>handleScanResult((message as {payload?:unknown}).payload,sender,tabId)).then(sendResponse,async error=>{
      const issue=toIssue(error);
      const detail=issue.detail?` · ${issue.detail}`:'';
      const reason=`${issue.code}: ${issue.message}${detail}`.slice(0,550);
      // A second storage error must not hide the ORIGINAL scan-save error or
      // leave the collector stuck waiting for its Save Status acknowledgement.
      try {await setScanStatus({status:'error',tabId,message:reason});} catch {/* Surface original error anyway. */}
      await chrome.tabs.sendMessage(tabId,{type:'TEMU_SAVE_STATUS',ok:false,message:reason}).catch(()=>undefined);
      sendResponse({ok:false,error:issue});
    });return true;
  }
  return false;
});
chrome.tabs.onRemoved.addListener(tabId=>{
  void engine.onTabRemoved(tabId);
  // A closed competitor tab cannot finish the current research scan.
  void serialize(async()=>{
    const scan=await getScanStatus();
    if(scan.status==='running'&&scan.tabId===tabId)
      await setScanStatus({...scan,status:'error',message:'Competitor tab closed while scanning. Open the shop and scan again.'});
  });
});


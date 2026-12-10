import {DB_NAME,DB_VERSION} from '../shared/config';
import {AppError} from '../shared/errors';
import type {SourceProduct,ScanSession,BatchRecord,ListingHistoryRecord} from '../shared/types';
import {listingHistoryKey,type ListingReceiptInput,requireSellerMallId} from '../listings/history';
import {validateBaseOverride} from '../pricing/competitor';
import {mergeProduct,withImageSelection} from './product-merge';
const PRODUCTS='products',SESSIONS='scanSessions',BATCHES='batches',LISTINGS='listingHistory';
let connection:Promise<IDBDatabase>|undefined;
let activeDatabase:IDBDatabase|undefined;
let connectionRevision=0;
/** Allows the receipt synchronizer to re-check durable receipts after a DB reset. */
export function databaseConnectionRevision():number{return connectionRevision;}

/** When a user deletes this extension's IndexedDB through DevTools, a cached
 * IDBDatabase may be closed even though the MV3 service worker is still alive.
 * Only invalidate a connection owned by this module; never delete/rebuild an
 * existing database, which may contain irreplaceable Seller receipts. */
function invalidate(db:IDBDatabase):void {
  if(activeDatabase!==db)return;
  activeDatabase=undefined;
  connection=undefined;
  connectionRevision++;
  try {db.close();} catch {/* It may already be closed. */}
}
function errorName(error:unknown):string {
  return error && typeof error==='object' && 'name' in error ? String((error as {name?:unknown}).name) : 'Error';
}
function errorDetail(error:unknown):string {
  return error instanceof Error ? error.message.slice(0,240) : String(error).slice(0,240);
}
function storageError(error:unknown):AppError {
  if(error instanceof AppError)return error;
  const name=errorName(error),detail=`${name}: ${errorDetail(error)}`;
  const messages:Record<string,[string,string]>={
    InvalidStateError:['DATABASE_CONNECTION_CLOSED','Kết nối IndexedDB đã bị đóng. Hãy thử quét lại hoặc Reload extension.'],
    NotFoundError:['DATABASE_SCHEMA_MISSING','IndexedDB thiếu bảng dữ liệu cần thiết. Hãy Reload extension để kiểm tra lại.'],
    VersionError:['DATABASE_VERSION_CONFLICT','Phiên bản IndexedDB không tương thích. Không tự xóa dữ liệu; hãy kiểm tra bản extension.'],
    QuotaExceededError:['DATABASE_QUOTA_EXCEEDED','Chrome không đủ dung lượng lưu IndexedDB. Hãy giải phóng bộ nhớ mà không xóa lịch sử Listing.'],
    SecurityError:['DATABASE_ACCESS_DENIED','Chrome đang chặn quyền truy cập IndexedDB của extension.'],
    AbortError:['DATABASE_TRANSACTION_ABORTED','Giao dịch IndexedDB bị hủy. Dữ liệu quét chưa được xác nhận đã lưu.'],
    UnknownError:['DATABASE_WRITE_FAILED','Chrome báo lỗi lưu IndexedDB. Hãy xem mã lỗi trong Nhật ký chẩn đoán.']
  };
  const [code,message]=messages[name]??['DATABASE_OPERATION_FAILED','Không thể truy cập dữ liệu IndexedDB của extension.'];
  return new AppError(code,message,detail);
}
function isStaleTransactionError(error:unknown):boolean {
  // Only retry BEFORE a transaction is created. Never retry an ambiguous
  // write/Commit error: an accepted Submit receipt must not be duplicated.
  return ['InvalidStateError','NotFoundError'].includes(errorName(error));
}
function req<T>(request:IDBRequest<T>):Promise<T> {
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(storageError(request.error||new Error('IndexedDB request failed')));
  });
}
function finished(tx:IDBTransaction):Promise<void> {
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve();
    tx.onerror=()=>reject(storageError(tx.error||new Error('IndexedDB transaction failed')));
    tx.onabort=()=>reject(storageError(tx.error||new DOMException('IndexedDB transaction aborted','AbortError')));
  });
}
function open():Promise<IDBDatabase> {
  if(connection)return connection;
  let cancelled=false;
  const opening=new Promise<IDBDatabase>((resolve,reject)=>{
    let request:IDBOpenDBRequest;
    try {request=indexedDB.open(DB_NAME,DB_VERSION);}
    catch(error){reject(storageError(error));return;}
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains(PRODUCTS)){const s=db.createObjectStore(PRODUCTS,{keyPath:'key'});s.createIndex('mallId','mallId');}
      if(!db.objectStoreNames.contains(SESSIONS)){const s=db.createObjectStore(SESSIONS,{keyPath:'scanId'});s.createIndex('capturedAt','capturedAt');}
      if(!db.objectStoreNames.contains(BATCHES))db.createObjectStore(BATCHES,{keyPath:'id'});
      if(!db.objectStoreNames.contains(LISTINGS)){
        const store=db.createObjectStore(LISTINGS,{keyPath:'key'});
        store.createIndex('sellerMallId','sellerMallId');
        store.createIndex('sourceGoodsId','sourceGoodsId');
      }
    };
    request.onsuccess=()=>{
      const db=request.result;
      if(cancelled){db.close();return;}
      activeDatabase=db;
      db.onversionchange=()=>invalidate(db);
      db.onclose=()=>invalidate(db);
      resolve(db);
    };
    request.onerror=()=>reject(storageError(request.error||new Error('Could not open IndexedDB')));
    request.onblocked=()=>{
      cancelled=true;
      reject(new AppError('DATABASE_BLOCKED','IndexedDB đang bị tab cũ hoặc DevTools khóa. Hãy đóng tab cũ, Reload extension và thử lại.'));
    };
  });
  const cached=opening.catch(error=>{
    if(connection===cached)connection=undefined;
    throw error;
  });
  connection=cached;
  return cached;
}
/** Recreate a connection after an external Delete Database or version change.
 * A second failure is surfaced unchanged with a useful diagnostic error code.
 * In-flight transactions are NEVER blindly replayed. */
async function beginTransaction(stores:string|string[],mode:IDBTransactionMode):Promise<IDBTransaction> {
  const db=await open();
  try {return db.transaction(stores,mode);}
  catch(error) {
    if(!isStaleTransactionError(error))throw storageError(error);
    invalidate(db);
    const reopened=await open();
    try{return reopened.transaction(stores,mode);}
    catch(nextError){throw storageError(nextError);}
  }
}
export async function saveScan(session:ScanSession,products:SourceProduct[]):Promise<void> {
  const tx=await beginTransaction([PRODUCTS,SESSIONS],'readwrite');const done=finished(tx);void done.catch(()=>undefined);
  const store=tx.objectStore(PRODUCTS);
  // Queued Get requests are resolved before writes, preserving any success receipt.
  const previous=await Promise.all(products.map(p=>req(store.get(p.key) as IDBRequest<SourceProduct|undefined>)));
  for(let i=0;i<products.length;i++){
    const p=products[i]!,old=previous[i];store.put(mergeProduct(old,p));
  }
  tx.objectStore(SESSIONS).put(session);await done;
}

/** Save one product from its detail page into the SAME products store as shop scans.
 * The single read/write transaction prevents a capture/scan race overwriting
 * image choices, manual Base or Submit metadata. */
export async function saveCapturedProduct(product:SourceProduct):Promise<'added'|'updated'> {
  const tx=await beginTransaction(PRODUCTS,'readwrite');const done=finished(tx);void done.catch(()=>undefined);
  const store=tx.objectStore(PRODUCTS);
  const existing=await req(store.get(product.key) as IDBRequest<SourceProduct|undefined>);
  store.put(mergeProduct(existing,product));await done;
  return existing?'updated':'added';
}
export async function saveImageSelection(sourceKey:string,includedUrls:string[],mainUrl:string):Promise<void> {
  if(typeof sourceKey!=='string'||sourceKey.length>150||!/^\d{1,40}:\d{1,40}$/.test(sourceKey))
    throw new AppError('SOURCE_KEY_INVALID','Khóa sản phẩm không hợp lệ.');
  const tx=await beginTransaction(PRODUCTS,'readwrite');const done=finished(tx);void done.catch(()=>undefined);
  const store=tx.objectStore(PRODUCTS);
  const existing=await req(store.get(sourceKey) as IDBRequest<SourceProduct|undefined>);
  if(!existing)throw new AppError('SOURCE_MISSING','Sản phẩm không còn trong Thư viện.');
  let updated:SourceProduct;
  try {updated=withImageSelection(existing,includedUrls,mainUrl,new Date().toISOString());}
  catch(error){throw new AppError('GALLERY_SELECTION_INVALID',error instanceof Error?error.message:'Bộ ảnh không hợp lệ.');}
  store.put(updated);await done;
}

export async function productsAll():Promise<SourceProduct[]> {
  const tx=await beginTransaction(PRODUCTS,'readonly');const items=await req(tx.objectStore(PRODUCTS).getAll() as IDBRequest<SourceProduct[]>);
  return items.sort((a,b)=>b.scannedAt.localeCompare(a.scannedAt)||a.mallId.localeCompare(b.mallId)||a.rank-b.rank);
}
/** Operator override is stored on the source product so rescan, mall switches,
 * Submit receipts cannot delete it. Null resets to Auto.
 */
export async function saveSuggestedBaseOverride(sourceKey:string,basePrice:number|null):Promise<void> {
  if(typeof sourceKey!=='string'||!sourceKey||sourceKey.length>150)throw new AppError('SOURCE_KEY_INVALID','Invalid source key.');
  const validated=basePrice===null?null:validateBaseOverride(basePrice);
  const tx=await beginTransaction(PRODUCTS,'readwrite');const done=finished(tx);void done.catch(()=>undefined);const store=tx.objectStore(PRODUCTS);
  const product=await req(store.get(sourceKey) as IDBRequest<SourceProduct|undefined>);
  if(!product)throw new AppError('SOURCE_MISSING','Product not found when saving Suggested Base.');
  const pricing=validated===null?undefined:{manualBasePrice:validated,updatedAt:new Date().toISOString()};
  store.put({...product,pricing});await done;
}


/** Delete research records only, in one IndexedDB transaction. Listing history,
 * completion receipts, scan-session audit records and Seller queues are untouched.
 * Require every requested key to exist; never report a partial deletion as success.
 */
export async function deleteLibraryProducts(keys:string[]):Promise<number> {
  const tx=await beginTransaction(PRODUCTS,'readwrite');const done=finished(tx);void done.catch(()=>undefined);
  const store=tx.objectStore(PRODUCTS);
  const existing=await Promise.all(keys.map(key=>req(store.get(key) as IDBRequest<SourceProduct|undefined>)));
  if(existing.some(product=>!product)){
    await done;
    throw new AppError('LIBRARY_DELETE_STALE','Some selected products no longer exist. Refresh the Library and select again.');
  }
  for(const key of keys)store.delete(key);
  await done;
  return keys.length;
}

export async function scanSessions():Promise<ScanSession[]> {
  const tx=await beginTransaction(SESSIONS,'readonly');const items=await req(tx.objectStore(SESSIONS).getAll() as IDBRequest<ScanSession[]>);
  return items.sort((a,b)=>b.capturedAt.localeCompare(a.capturedAt));
}
export async function addBatch(batch:BatchRecord):Promise<void> {
  const tx=await beginTransaction(BATCHES,'readwrite');const done=finished(tx);void done.catch(()=>undefined);tx.objectStore(BATCHES).put(batch);await done;
}
/** Immutable receipts for a specific Seller Mall; source key is NOT a Seller target ID. */
export async function listingsForMall(sellerMallId:string):Promise<ListingHistoryRecord[]> {
  requireSellerMallId(sellerMallId);
  const tx=await beginTransaction(LISTINGS,'readonly');
  return req(tx.objectStore(LISTINGS).index('sellerMallId').getAll(sellerMallId) as IDBRequest<ListingHistoryRecord[]>);
}
export async function allListingHistory():Promise<ListingHistoryRecord[]> {
  const tx=await beginTransaction(LISTINGS,'readonly');
  return req(tx.objectStore(LISTINGS).getAll() as IDBRequest<ListingHistoryRecord[]>);
}
/** Idempotent insert. A previously confirmed Seller/source pair is never overwritten. */
export async function saveListingHistory(receipts:ListingReceiptInput[]):Promise<number> {
  if(!receipts.length)return 0;
  const unique=new Map<string,ListingHistoryRecord>();
  for(const r of receipts) {
    const key=listingHistoryKey(r.sellerMallId,r.sourceGoodsId);
    if(!/^\d{1,40}$/.test(r.targetGoodsId) && r.targetGoodsId!=='')
      throw new AppError('RECEIPT_TARGET_INVALID','Invalid target Goods ID in listing history.');
    if(!Number.isFinite(Date.parse(r.submittedAt)))throw new AppError('RECEIPT_DATE_INVALID','Invalid Submit date in listing history.');
    if(!unique.has(key))unique.set(key,{...r,key});
  }
  const tx=await beginTransaction(LISTINGS,'readwrite');const done=finished(tx);void done.catch(()=>undefined);const store=tx.objectStore(LISTINGS);
  const rows=[...unique.values()];
  const previous=await Promise.all(rows.map(r=>req(store.get(r.key) as IDBRequest<ListingHistoryRecord|undefined>)));
  let added=0;
  for(let i=0;i<rows.length;i++)if(!previous[i]){store.put(rows[i]!);added++;}
  await done;return added;
}
export async function exportBackup():Promise<string> {
  const [products,sessions,listingHistory]=await Promise.all([productsAll(),scanSessions(),allListingHistory()]);
  const tx=await beginTransaction(BATCHES,'readonly');const batches=await req(tx.objectStore(BATCHES).getAll() as IDBRequest<BatchRecord[]>);
  return JSON.stringify({format:'temu-top-sales-manager-backup',version:2,exportedAt:new Date().toISOString(),products,sessions,batches,listingHistory},null,2);
}

/** Dedicated IndexedDB for source-keyword research. It is NOT the Temu product
 * database, and uses no Seller state or Temu Library storage. Each keyword is
 * updated in one readwrite transaction so simultaneous site scans cannot
 * overwrite one another. */
import {normalizeKeyword, SOURCE_SITES, type ResearchStorage, type SourceSite, type SourceSnapshot} from './model';
import {DEFAULT_PAGE_SETTINGS,planResearchPages,type ResearchPageSettings} from './pagination';

export const SOURCE_KEYWORD_DB='temu-source-keyword-research-v1';
const DB_VERSION=1;
const STORE='keywords';
export const SOURCE_LAST_KEYWORD_KEY='temuSourceResearchSelectedKeywordV1';

export interface KeywordResearchRecord {
  key:string;
  keyword:string;
  createdAt:number;
  updatedAt:number;
  snapshots:Partial<Record<SourceSite,SourceSnapshot>>;
  paging?:ResearchPageSettings;
}

export function keywordKey(input:string):string {
  return normalizeKeyword(input).toLocaleLowerCase('en-US');
}

/** Old page-max was a UI limit, not a scanner requirement. Preserve only the
 * three actual criteria; fall back to defaults if an old plan exceeds 60. */
export function migratePageSettings(value:unknown):ResearchPageSettings {
  if(!value||typeof value!=='object')return {...DEFAULT_PAGE_SETTINGS};
  const raw=value as Partial<ResearchPageSettings>;
  const settings={startPage:raw.startPage,pageCount:raw.pageCount,pageStep:raw.pageStep};
  try {planResearchPages(settings as ResearchPageSettings);return settings as ResearchPageSettings;}
  catch{return {...DEFAULT_PAGE_SETTINGS};}
}

let opening:Promise<IDBDatabase>|undefined;
function openDatabase():Promise<IDBDatabase>{
  if(opening)return opening;
  opening=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(SOURCE_KEYWORD_DB,DB_VERSION);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'key'});
    };
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>{db.close();opening=undefined;};
      db.onclose=()=>{opening=undefined;};
      resolve(db);
    };
    request.onerror=()=>reject(request.error??new Error('Không mở được database từ khóa.'));
    request.onblocked=()=>reject(new Error('Database từ khóa đang bị phiên khác chặn cập nhật.'));
  }).catch(error=>{opening=undefined;throw error;});
  return opening;
}

function transactionDone<T>(db:IDBDatabase,mode:IDBTransactionMode,
  action:(store:IDBObjectStore,resolveValue:(value:T)=>void)=>void):Promise<T>{
  return new Promise<T>((resolve,reject)=>{
    let transaction:IDBTransaction;
    try {transaction=db.transaction(STORE,mode);}
    catch(error){opening=undefined;reject(error);return;}
    let value:T;
    transaction.oncomplete=()=>resolve(value);
    transaction.onerror=()=>reject(transaction.error??new Error('Giao dịch database thất bại.'));
    transaction.onabort=()=>reject(transaction.error??new Error('Giao dịch database bị hủy.'));
    try {action(transaction.objectStore(STORE),v=>{value=v;});}
    catch(error){try{transaction.abort();}catch{}reject(error);}
  });
}

async function run<T>(mode:IDBTransactionMode,
  action:(store:IDBObjectStore,resolveValue:(value:T)=>void)=>void):Promise<T>{
  let db=await openDatabase();
  try{return await transactionDone(db,mode,action);}
  catch(error){
    // A deleted IndexedDB can leave an open but invalid connection. Retry once.
    if(error instanceof DOMException && ['InvalidStateError','NotFoundError','TransactionInactiveError'].includes(error.name)){
      db.close();opening=undefined;db=await openDatabase();
      return transactionDone(db,mode,action);
    }
    throw error;
  }
}

export async function listKeywords():Promise<KeywordResearchRecord[]>{
  const items=await run<KeywordResearchRecord[]>('readonly',(table,done)=>{
    const req=table.getAll();req.onsuccess=()=>done(req.result as KeywordResearchRecord[]);
  });
  return items.sort((a,b)=>b.updatedAt-a.updatedAt || a.keyword.localeCompare(b.keyword));
}

export async function loadKeyword(keyword:string):Promise<KeywordResearchRecord|undefined>{
  const key=keywordKey(keyword);
  return run<KeywordResearchRecord|undefined>('readonly',(table,done)=>{
    const req=table.get(key);req.onsuccess=()=>done(req.result as KeywordResearchRecord|undefined);
  });
}

/** Atomic read/modify/write: the other marketplace is kept on every update. */
function updateKeyword(keyword:string,
  mutate:(current:KeywordResearchRecord)=>KeywordResearchRecord):Promise<KeywordResearchRecord>{
  const normalized=normalizeKeyword(keyword),key=keywordKey(normalized);
  return run<KeywordResearchRecord>('readwrite',(table,done)=>{
    const req=table.get(key);
    req.onsuccess=()=>{
      const now=Date.now();
      const original=(req.result as KeywordResearchRecord|undefined)??{
        key,keyword:normalized,createdAt:now,updatedAt:now,snapshots:{},paging:{...DEFAULT_PAGE_SETTINGS},
      };
      const updated=mutate({...original,keyword:normalized,updatedAt:now});
      table.put(updated);
      done(updated);
    };
  });
}

export function ensureKeyword(keyword:string,paging:ResearchPageSettings):Promise<KeywordResearchRecord>{
  planResearchPages(paging);
  return updateKeyword(keyword,current=>({...current,paging:{...paging}}));
}

export function saveSourceSnapshot(keyword:string,source:SourceSite,snapshot:SourceSnapshot):Promise<KeywordResearchRecord>{
  if(keywordKey(snapshot.keyword)!==keywordKey(keyword)||snapshot.source!==source)
    return Promise.reject(new Error('Không thể lưu kết quả thuộc từ khóa hoặc nguồn khác.'));
  return updateKeyword(keyword,current=>({...current,snapshots:{...current.snapshots,[source]:snapshot}}));
}

/** Import the old Chrome Storage v1 snapshot once, without overwriting a
 * newer IndexedDB record. The old snapshot map could contain 2 keywords. */
export async function importLegacyResearch(legacy:ResearchStorage):Promise<void>{
  if(!legacy||legacy.schema!==1)return;
  const settings=migratePageSettings(legacy.paging);
  let preferred='';
  try{preferred=normalizeKeyword(legacy.lastKeyword);}catch{}
  if(preferred)await ensureKeyword(preferred,settings);
  for(const source of SOURCE_SITES){
    const shot=legacy.snapshots?.[source];
    if(!shot||shot.source!==source||!Array.isArray(shot.products))continue;
    let keyword='';
    try{keyword=normalizeKeyword(shot.keyword||preferred);}catch{continue;}
    await updateKeyword(keyword,current=>current.snapshots[source]
      ?current:{...current,snapshots:{...current.snapshots,[source]:shot},paging:{...settings}});
  }
}

export async function deleteKeyword(keyword:string):Promise<void>{
  const key=keywordKey(keyword);
  await run<void>('readwrite',(table)=>{table.delete(key);});
}

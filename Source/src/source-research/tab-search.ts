/**
 * Same-origin Search request using the existing synced Amazon/Walmart browser tab.
 * This does not open/reload/navigate the tab, read its cookies, modify its DOM or
 * try to evade access checks. The site can still reject same-origin fetch (503).
 * Only the returned HTML is parsed by the existing adapters in the extension page.
 */
import {SOURCE_CONFIG,searchUrl,type SourceSite,type CaptureResult} from './model';
import {MAX_SEARCH_HTML_BYTES,validateAndScanSearchHtml,type SearchHtmlReply} from './search-html';

const DEFAULT_TIMEOUT_MS=40_000;
interface TabFetchArgs { origin:string; url:string; requestId:string; timeoutMs:number; maxBytes:number; }
type AbortRegistry=Record<string,AbortController>;

/** Self-contained: Chrome serializes this function for isolated-world injection. */
export async function fetchSearchWithinSyncedTab(args:TabFetchArgs):Promise<SearchHtmlReply> {
  const blank=(error:string,status=0):SearchHtmlReply=>({ok:false,status,url:'',contentType:'',html:'',error});
  try {
    const target=new URL(args.url);
    if(location.origin!==args.origin || target.origin!==args.origin || !/^https:$/.test(target.protocol))
      return blank('Tab đã chuyển sang website khác hoặc URL Search không hợp lệ.');
  }catch{return blank('URL Search không hợp lệ.');}

  const namespace='__temuListingManagerSearchRequestsV138';
  const shared=globalThis as typeof globalThis & {[key:string]:unknown};
  const registry=(shared[namespace]??=Object.create(null)) as AbortRegistry;
  const controller=new AbortController();
  // A newer request for the same ID should never overlap its predecessor.
  registry[args.requestId]?.abort();
  registry[args.requestId]=controller;
  const timeout=setTimeout(()=>controller.abort(),args.timeoutMs);
  try{
    const response=await fetch(args.url,{
      method:'GET',credentials:'same-origin',cache:'no-store',redirect:'follow',
      headers:{Accept:'text/html,application/xhtml+xml'},signal:controller.signal,
    });
    const result:SearchHtmlReply={ok:response.ok,status:response.status,url:response.url,
      contentType:response.headers.get('content-type')||'',html:''};
    if(!response.ok)return result;
    // Never forward a redirect to a different origin to the extension page.
    try{if(new URL(response.url).origin!==args.origin)return blank('Trang tìm kiếm chuyển sang website khác.');}
    catch{return blank('URL trả về không hợp lệ.');}
    const length=Number(response.headers.get('content-length'));
    if(Number.isFinite(length)&&length>args.maxBytes)return blank('HTML Search vượt giới hạn 16 MB.');
    if(!response.body){
      const html=await response.text();
      if(new TextEncoder().encode(html).byteLength>args.maxBytes)return blank('HTML Search vượt giới hạn 16 MB.');
      result.html=html;
      return result;
    }
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let received=0;const parts:string[]=[];
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        received+=value.byteLength;
        if(received>args.maxBytes){await reader.cancel().catch(()=>undefined);return blank('HTML Search vượt giới hạn 16 MB.');}
        parts.push(decoder.decode(value,{stream:true}));
      }
      parts.push(decoder.decode());
      result.html=parts.join('');
      return result;
    }finally{reader.releaseLock();}
  }catch(error){
    return blank(controller.signal.aborted?'Yêu cầu tìm kiếm đã bị dừng hoặc quá thời gian.':
      `Lỗi mạng trong tab đang mở: ${error instanceof Error?error.message:String(error)}`);
  }finally{
    clearTimeout(timeout);
    if(registry[args.requestId]===controller)delete registry[args.requestId];
  }
}

/** Self-contained cancellation in the same isolated world as the fetch. */
export function cancelSyncedTabSearch(requestId:string):boolean {
  const shared=globalThis as typeof globalThis & {[key:string]:unknown};
  const registry=shared['__temuListingManagerSearchRequestsV138'] as AbortRegistry|undefined;
  const controller=registry?.[requestId];
  if(!controller)return false;
  controller.abort();return true;
}

export interface SyncedTabSearchOptions {
  signal?:AbortSignal;
  timeoutMs?:number;
  page?:number;
  onStage?:(message:string)=>void;
  parseHtml?:(html:string)=>ParentNode;
  /** Injected for unit tests. Production always calls the Chrome scripting API. */
  execute?:typeof chrome.scripting.executeScript;
  getTab?:(tabId:number)=>Promise<chrome.tabs.Tab|undefined>;
}

export async function scanUsingSyncedTab(
  source:SourceSite,keyword:string,tabId:number,options:SyncedTabSearchOptions={},
):Promise<CaptureResult>{
  if(options.signal?.aborted)throw new Error('Đã dừng tìm kiếm.');
  const origin=SOURCE_CONFIG[source].origin;
  const getTab=options.getTab??(id=>chrome.tabs.get(id));
  const tab=await getTab(tabId);
  try{if(!tab || new URL(tab.url||'').origin!==origin)throw Error();}
  catch{throw new Error(`Tab ${SOURCE_CONFIG[source].label} không còn đúng website. Hãy đồng bộ lại.`);}
  const execute=options.execute??((details)=>chrome.scripting.executeScript(details));
  const requestId=crypto.randomUUID();
  const stop=()=>{
    // A separate scripting call can abort the in-flight same-origin network request.
    // No tab navigation or DOM change is performed, even during Stop.
    void execute({target:{tabId},world:'ISOLATED',func:cancelSyncedTabSearch,args:[requestId]}).catch(()=>undefined);
  };
  options.signal?.addEventListener('abort',stop,{once:true});
  try{
    if(options.signal?.aborted)throw new Error('Đã dừng tìm kiếm.');
    const page=options.page??1;
    options.onStage?.(`Đang tải Search trang ${page} qua tab đã đồng bộ (không tải lại)…`);
    const executions=await execute({target:{tabId},world:'ISOLATED',
      func:fetchSearchWithinSyncedTab,
      args:[{origin,url:searchUrl(source,keyword,page),requestId,
        timeoutMs:options.timeoutMs??DEFAULT_TIMEOUT_MS,maxBytes:MAX_SEARCH_HTML_BYTES}]});
    if(options.signal?.aborted)throw new Error('Đã dừng tìm kiếm.');
    const reply=executions[0]?.result as SearchHtmlReply|undefined;
    if(!reply)throw new Error('Tab không trả kết quả tìm kiếm. Có thể tab đã đóng hoặc không được cấp quyền.');
    options.onStage?.('Đang đọc sản phẩm từ HTML tìm kiếm…');
    return validateAndScanSearchHtml(source,keyword,reply,options.parseHtml,page);
  }catch(error){
    if(options.signal?.aborted)throw new Error('Đã dừng tìm kiếm.');
    // Permission/context errors aren't website HTTP errors; expose both clearly.
    const text=error instanceof Error?error.message:String(error);
    if(/Cannot access contents|Missing host permission|Cannot access a chrome/i.test(text))
      throw new Error(`Không có quyền đọc tab ${SOURCE_CONFIG[source].label}. Hãy cấp quyền website rồi đồng bộ lại.`);
    throw error;
  }finally{options.signal?.removeEventListener('abort',stop);}
}

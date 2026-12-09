/** Shared validation and DOM extraction for Search HTML returned by an approved
 * same-origin request in an existing synced marketplace tab. */
import {SOURCE_CONFIG,isSourceSearchUrl,normalizeKeyword,
  type SourceSite,type CaptureResult} from './model';
import {scanAmazonDocument} from './amazon';
import {scanWalmartDocument} from './walmart';
import {makeSearchHtmlInert} from './html-safety';

export const MAX_SEARCH_HTML_BYTES=16*1024*1024;

export interface SearchHtmlReply {
  ok:boolean;
  status:number;
  url:string;
  contentType:string;
  html:string;
  error?:string;
}

/** No accept on CAPTCHA redirects, changed keyword, cross-domain or non-HTML. */
export function isExpectedSearchResponse(urlText:string,source:SourceSite,keyword:string,page=1):boolean {
  if(!isSourceSearchUrl(urlText,source))return false;
  try {
    const url=new URL(urlText);
    const value=url.searchParams.get(SOURCE_CONFIG[source].param)||'';
    const rawPage=url.searchParams.get('page');
    const actualPage=rawPage===null?1:Number(rawPage);
    return Number.isSafeInteger(actualPage)&&actualPage===page&&
      normalizeKeyword(value).toLowerCase()===normalizeKeyword(keyword).toLowerCase();
  }catch{return false;}
}

export function validateAndScanSearchHtml(
  source:SourceSite,keyword:string,reply:SearchHtmlReply,
  parseHtml:(html:string)=>ParentNode=(content)=>new DOMParser().parseFromString(content,'text/html'),
  page=1,
):CaptureResult {
  if(!reply.ok){
    if([401,403,429,503].includes(reply.status))
      throw new Error(`${SOURCE_CONFIG[source].label} từ chối yêu cầu ngay trong tab đã đồng bộ (HTTP ${reply.status}). Không mở tab hoặc vượt xác minh.`);
    throw new Error(reply.error||`${SOURCE_CONFIG[source].label} không trả kết quả tìm kiếm (HTTP ${reply.status||'không xác định'}).`);
  }
  if(!isExpectedSearchResponse(reply.url,source,keyword,page))
    throw new Error(`Website chuyển hướng khỏi trang Search hoặc trả sai từ khóa/trang ${page}; không ghép nhầm dữ liệu.`);
  const type=reply.contentType.toLowerCase();
  if(type&&!type.includes('text/html')&&!type.includes('application/xhtml+xml'))
    throw new Error('Website không trả HTML Search hợp lệ.');
  if(!reply.html||new TextEncoder().encode(reply.html).length>MAX_SEARCH_HTML_BYTES)
    throw new Error('HTML Search trống hoặc vượt giới hạn 16 MB.');
  // Never expose raw third-party inline handlers/scripts to the extension CSP.
  // DOMParser is inert for scripts but may still report event-handler CSP errors.
  const root=parseHtml(makeSearchHtmlInert(reply.html));
  const capture=source==='amazon'?scanAmazonDocument(root):scanWalmartDocument(root);
  if(!capture.seenCards){
    const document=root as Document;
    const sample=((document.title||'')+' '+(document.body?.textContent||'').slice(0,1600));
    if(/captcha|robot check|automated access|access denied|verify.*human|unusual traffic/i.test(sample))
      throw new Error('Website yêu cầu xác minh hoặc chặn trang Search. Không tự mở tab hay vượt xác minh.');
    throw new Error('HTML trả về không có Product Card. Trang có thể cần JavaScript hoặc chặn tìm kiếm ngầm.');
  }
  if(!capture.products.length&&capture.seenCards>capture.skippedFresh+(capture.skippedUnavailable??0))
    throw new Error('HTML Search có card nhưng không đọc được thông tin sản phẩm.');
  if(capture.products.length&&capture.missingPrice===capture.products.length)
    throw new Error('Không đọc được Main Price của các sản phẩm; giữ nguyên dữ liệu đã lưu.');
  return capture;
}

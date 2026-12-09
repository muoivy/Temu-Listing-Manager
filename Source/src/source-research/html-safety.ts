/**
 * Amazon/Walmart search HTML is third-party input, not an extension document.
 * DOMParser('text/html') disables <script> execution, but event-handler
 * attributes on elements (notably images and SVG) can still trigger MV3 CSP
 * reports when parsed or when resources fire events. Remove executable/resource
 * markup BEFORE passing it to the browser's HTML parser. Never loosen CSP.
 *
 * Keep data-* attributes, text, alt text and product-card structure untouched.
 * A parsed image must not fetch its remote URL: keep the string in a data
 * attribute which our read-only adapters use instead of img.src.
 */
const CONTAINERS_TO_SKIP=new Set(['script','style','iframe','object','video','audio']);
const TAGS_TO_SKIP=new Set(['base','link','meta','embed','source','track','input']);
const ORIGINAL_IMAGE_SRC='data-source-scan-original-src';
const ORIGINAL_IMAGE_SRCSET='data-source-scan-original-srcset';

export {ORIGINAL_IMAGE_SRC,ORIGINAL_IMAGE_SRCSET};

function tagEnd(markup:string,start:number):number {
  let quote='';
  for(let pos=start+1;pos<markup.length;pos++){
    const char=markup[pos];
    if(quote){if(char===quote)quote='';}
    else if(char==='"'||char==="'")quote=char;
    else if(char==='>')return pos;
  }
  return -1;
}

/** Remove HTML event handlers and active URL-bearing attributes from one tag. */
function inertStartTag(tag:string,name:string,prefixEnd:number):string {
  const chunks=[tag.slice(0,prefixEnd)];
  const end=tag.length-1;
  let cursor=prefixEnd;
  while(cursor<end){
    const whitespaceStart=cursor;
    while(cursor<end&&/\s/.test(tag[cursor]!))cursor++;
    if(cursor>=end)break;
    if(tag[cursor]==='/'){
      chunks.push(tag.slice(whitespaceStart,end));
      break;
    }
    const attributeStart=cursor;
    while(cursor<end&&!/[\s=/>]/.test(tag[cursor]!))cursor++;
    if(cursor===attributeStart){cursor++;continue;}
    const attribute=tag.slice(attributeStart,cursor),lower=attribute.toLowerCase();
    while(cursor<end&&/\s/.test(tag[cursor]!))cursor++;
    let rawValue='';
    if(tag[cursor]==='='){
      cursor++;
      while(cursor<end&&/\s/.test(tag[cursor]!))cursor++;
      const valueStart=cursor;
      if(tag[cursor]==='"'||tag[cursor]==="'"){
        const quote=tag[cursor++];
        while(cursor<end&&tag[cursor]!==quote)cursor++;
        if(cursor<end)cursor++;
      }else{
        while(cursor<end&&!/[\s>]/.test(tag[cursor]!))cursor++;
      }
      rawValue=tag.slice(valueStart,cursor).replace(/^["']|["']$/g,'');
    }
    const rawAttribute=tag.slice(attributeStart,cursor);
    // These are never needed by the Search Adapters. Do not parse executable
    // handlers, srcdoc documents or CSS resource URLs in an extension page.
    if(/^on[a-z]/i.test(lower)||lower==='srcdoc'||lower==='style'||lower==='formaction'||lower==='action')continue;
    if((lower==='href'||lower==='xlink:href')&&/^\s*(?:javascript|vbscript)\s*:/i.test(rawValue))continue;
    if(name==='img'&&lower==='src'){
      chunks.push(tag.slice(whitespaceStart,attributeStart),ORIGINAL_IMAGE_SRC,rawAttribute.slice(attribute.length));
      continue;
    }
    if(name==='img'&&lower==='srcset'){
      chunks.push(tag.slice(whitespaceStart,attributeStart),ORIGINAL_IMAGE_SRCSET,rawAttribute.slice(attribute.length));
      continue;
    }
    chunks.push(tag.slice(whitespaceStart,cursor));
  }
  chunks.push('>');
  return chunks.join('');
}

/**
 * A linear, quote-aware HTML pre-pass. It is not a general-purpose HTML
 * sanitizer and MUST NOT be used to insert remote HTML into the live DOM.
 * Its sole output is passed to an inert DOMParser and queried read-only.
 */
export function makeSearchHtmlInert(markup:string):string {
  const parts:string[]=[];
  let cursor=0;
  while(cursor<markup.length){
    const open=markup.indexOf('<',cursor);
    if(open<0){parts.push(markup.slice(cursor));break;}
    parts.push(markup.slice(cursor,open));
    if(markup.startsWith('<!--',open)){
      const end=markup.indexOf('-->',open+4);
      cursor=end<0?markup.length:end+3;
      continue;
    }
    const match=/^<\s*(\/?)\s*([a-z][a-z0-9:-]*)/i.exec(markup.slice(open,open+96));
    if(!match){parts.push('<');cursor=open+1;continue;}
    const end=tagEnd(markup,open);
    if(end<0)break; // malformed, incomplete tag: fail closed
    const closing=Boolean(match[1]),name=match[2]!.toLowerCase();
    if(!closing&&(CONTAINERS_TO_SKIP.has(name)||TAGS_TO_SKIP.has(name))){
      cursor=end+1;
      if(CONTAINERS_TO_SKIP.has(name)&&!markup.slice(open,end+1).trimEnd().endsWith('/>')){
        const closingTag=new RegExp(`<\\/\\s*${name}\\s*>`,'gi');
        closingTag.lastIndex=cursor;
        const endMatch=closingTag.exec(markup);
        cursor=endMatch?closingTag.lastIndex:markup.length;
      }
      continue;
    }
    if(closing){
      if(!CONTAINERS_TO_SKIP.has(name))parts.push(markup.slice(open,end+1));
    }else{
      parts.push(inertStartTag(markup.slice(open,end+1),name,match[0].length));
    }
    cursor=end+1;
  }
  return parts.join('');
}

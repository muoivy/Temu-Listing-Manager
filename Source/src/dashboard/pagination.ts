/** Local-only Product Library pagination. Selection and listing queues still work
 * on the full filtered list; only table rendering is limited to 25 rows. */
export const LIBRARY_PAGE_SIZE=25;
export interface PageView<T> {rows:T[];page:number;totalPages:number;total:number;from:number;to:number;}
export function paginate<T>(items:readonly T[],requestedPage:number,pageSize=LIBRARY_PAGE_SIZE):PageView<T> {
  if(!Number.isInteger(pageSize)||pageSize<1)throw new Error('INVALID_PAGE_SIZE');
  const total=items.length,totalPages=Math.max(1,Math.ceil(total/pageSize));
  const page=Number.isFinite(requestedPage)?Math.max(1,Math.min(totalPages,Math.trunc(requestedPage))):1;
  const start=(page-1)*pageSize;
  return {rows:items.slice(start,start+pageSize),page,totalPages,total,from:total===0?0:start+1,to:Math.min(total,start+pageSize)};
}
/** Concise page numbers: first/last plus one neighbor on each side. */
export function pageNumbers(page:number,totalPages:number):(number|'...')[] {
  const pages=[...new Set([1,totalPages,page-1,page,page+1].filter(n=>n>=1&&n<=totalPages))].sort((a,b)=>a-b);
  const result:(number|'...')[]=[];
  for(let i=0;i<pages.length;i++){
    if(i&&pages[i]!-pages[i-1]!>1)result.push('...');
    result.push(pages[i]!);
  }
  return result;
}

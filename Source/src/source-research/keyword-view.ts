/** Read-only projection of saved keyword results. Never writes to IndexedDB
 * and never merges identical products across different search keywords. */
import {SOURCE_SITES,type SearchProduct,type SourceSite,type SourceSnapshot} from './model';
import {keywordKey,type KeywordResearchRecord} from './keyword-db';

export type KeywordSearchProduct=SearchProduct&{keyword:string};

export function keywordProducts(keyword:string,snapshots:Partial<Record<SourceSite,SourceSnapshot>>):KeywordSearchProduct[]{
  if(!keyword)return [];
  const key=keywordKey(keyword);
  const result:KeywordSearchProduct[]=[];
  for(const source of SOURCE_SITES){
    const snapshot=snapshots[source];
    if(!snapshot||keywordKey(snapshot.keyword)!==key||!Array.isArray(snapshot.products))continue;
    for(const product of snapshot.products){
      if(product?.source!==source)continue;
      result.push({...product,keyword});
    }
  }
  return result;
}

export function allKeywordProducts(records:readonly KeywordResearchRecord[]):KeywordSearchProduct[]{
  return records.flatMap(record=>record.key===keywordKey(record.keyword)
    ?keywordProducts(record.keyword,record.snapshots):[]);
}

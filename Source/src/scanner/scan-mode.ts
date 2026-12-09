/** One active scanner: all shop cards. Keep the historical sort label only
 * for old IndexedDB records; legacy Top Sales scans are never started again. */
export type SortMode = 'Top sales' | 'All items';
export const ACTIVE_SCAN_MODE='All items' as const;
export function sortScannedRows<T extends {rank:number;sourceGoodsId:string}>(rows:T[]):T[] {
  return [...rows].sort((a,b)=>a.rank-b.rank||a.sourceGoodsId.localeCompare(b.sourceGoodsId));
}

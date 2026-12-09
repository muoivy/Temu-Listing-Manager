/** Seller Shop selection is automatic. The Mall ID belongs to Temu page data,
 * NOT the Chrome Tab ID. Multiple products.html tabs are allowed; preserve
 * the current tab while alive, and reattach to another verified tab if closed.
 * Never adopt an unavailable tab or infer a Mall from the URL alone. */
export interface LiveSellerTab {
  id:number;windowId:number;
  identity?:{sellerMallId:string};
  syncState?:'ready'|'unavailable';
}
export function chooseSellerProductsTab<T extends LiveSellerTab>(
  tabs:readonly T[],preferredTabId?:number,preferredMallId?:string
):T|undefined {
  const ready=tabs.filter(tab=>tab.identity && tab.syncState!=='unavailable');
  if(!ready.length)return undefined;
  // Reuse the same tab if it exists. A Switch stores event on this tab will
  // be handled by the dashboard as a Mall switch, never a stale cached link.
  const previous=ready.find(tab=>tab.id===preferredTabId);
  if(previous)return previous;
  // On tab close, prefer another tab with the same live Mall identity.
  return ready.find(tab=>tab.identity?.sellerMallId===preferredMallId)??ready[0];
}

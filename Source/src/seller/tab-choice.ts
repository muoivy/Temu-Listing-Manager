import {AppError} from '../shared/errors';
import type {SellerTabState} from './tab-state';

/** Prefer a verified Incomplete Seller tab; never silently choose the first
 * Products tab when another tab may point to a different listing view. */
export function chooseSellerTab<T extends {id?:number}>(inspected:Array<{tab:T;state:SellerTabState}>):T {
  if(!inspected.length)throw new AppError('SELLER_TAB_REQUIRED','Open Seller Products in the same Chrome window as the Dashboard.');
  const active=inspected.filter(candidate=>candidate.state==='active');
  if(active.length>1)throw new AppError('MULTIPLE_INCOMPLETE_TABS','More than one Seller Products tab is on Incomplete. Close extra Seller tabs and scan again.');
  if(active.length===1)return active[0]!.tab;
  const unknown=inspected.filter(candidate=>candidate.state==='unknown');
  if(unknown.length===1)return unknown[0]!.tab;
  if(inspected.length===1)return inspected[0]!.tab;
  throw new AppError('SELLER_TAB_AMBIGUOUS','Multiple Seller Products tabs are open and none could be confirmed as Incomplete. Keep only the intended Seller tab open, then retry.');
}

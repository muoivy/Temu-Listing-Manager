/** Search-card metrics are observations, not verified sales or a source of cost. */
import {normalizeText} from './model';

/** Parse precise counts (8,786), or abbreviated counts (8.7K / 10K+).
 * The plus notation denotes a LOWER BOUND, never an exact sales number. */
export function countFromLabel(input:string|null|undefined):number|null {
  const text=normalizeText(input);
  const match=/^(\d+(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?\s*([KMB])?\+?$/i.exec(text);
  if(!match || (match[2]&&!match[3]))return null;
  const base=Number(match[1].replace(/,/g,'')+(match[2]?'.'+match[2]:''));
  const factor=match[3]?.toUpperCase()==='B'?1_000_000_000:match[3]?.toUpperCase()==='M'?1_000_000:match[3]?.toUpperCase()==='K'?1_000:1;
  const count=Math.round(base*factor);
  return Number.isSafeInteger(count)&&count>=0?count:null;
}
export function ratingCountFromLabel(value:string|null|undefined):number|null {
  const label=normalizeText(value);
  const match=/(?:^|\s|\()([\d,.]+\s*[KMB]?)\s*(?:ratings?|reviews?)(?:\b|$)/i.exec(label);
  return match?countFromLabel(match[1]):null;
}
export function ratingAverageFromLabel(value:string|null|undefined):number|null {
  const label=normalizeText(value);
  const match=/\b([0-5](?:\.\d{1,2})?)\s+out of\s+5\s+stars?\b/i.exec(label);
  if(!match)return null;
  const rating=Number(match[1]);
  return Number.isFinite(rating)&&rating>=0&&rating<=5?rating:null;
}
export function boughtPastMonthFromLabel(value:string|null|undefined):{label:string;min:number}|null {
  const text=normalizeText(value);
  const match=/^([\d,.]+\s*[KMB]?\+?)\s+bought in (?:the )?past month$/i.exec(text);
  if(!match)return null;
  const min=countFromLabel(match[1]);
  return min===null?null:{label:text,min};
}

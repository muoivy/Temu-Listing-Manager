import type {CompetitorPricingAssumptions} from '../pricing/competitor';
import type {Issue} from '../shared/types';

export const PRICE_UPDATE_STORAGE_KEY='topSalesManagerPriceUpdateStateV1';

export interface PriceUpdateTarget {
  sellerMallId:string;
  goodsId:string;
  skuId:string;
  productTitle:string;
  variantLabel?:string;
  sourceKey:string;
  oldBasePrice:number;
  newBasePrice:number;
}

export interface PriceUpdateEvidence {
  kind:'processing-popup'|'current-price';
  sellerMallId:string;
  goodsId:string;
  skuId:string;
  productTitle:string;
  oldBasePrice:number;
  newBasePrice:number;
  observedAt:string;
  appliedAt?:string;
  text:string;
}

export type PriceContentAction={
  type:'PRICE_PREPARE'|'PRICE_SUBMIT'|'PRICE_CONFIRM'|'PRICE_CHECK'|'PRICE_DISMISS'|'PRICE_CANCEL';
  target:PriceUpdateTarget;
};

export interface PriceContentOutcome {
  state:'prepared'|'confirmation-required'|'submitted'|'not-observed'|'dismissed';
  evidence?:PriceUpdateEvidence;
  clicked?:boolean;
}

export type PriceItemStatus='ready'|'blocked'|'unchanged'|'pending'|'running'|'submitted'|'error'|'uncertain';
export type PriceUpdateStep='prepare'|'submit'|'confirm'|'dismiss'|'done';
export interface PriceUpdateItem {
  id:string;
  goodsId:string;
  skuId:string;
  skuIds:string[];
  productTitle:string;
  sourceKey?:string;
  sourceGoodsId?:string;
  oldBasePrice:number|null;
  newBasePrice:number|null;
  priceOrigin?:'manual'|'estimated';
  page:number;
  status:PriceItemStatus;
  reason:string;
  step:PriceUpdateStep;
  submitAttempted:boolean;
  confirmAttempted:boolean;
  evidence?:PriceUpdateEvidence;
  error?:Issue;
}

export interface PriceUpdatePlan {
  /** Missing from previews created before the shared Inactive edit restrictions. */
  inactiveRestrictionsVersion?:number;
  id:string;
  sellerMallId:string;
  tabId:number;
  windowId:number;
  capturedAt:string;
  settings:CompetitorPricingAssumptions;
  items:PriceUpdateItem[];
}

export interface PriceUpdateReceipt extends PriceUpdateEvidence {
  sourceKey:string;
  runId:string;
  recordedAt:string;
}

export interface PriceUpdateState {
  schema:1;
  revision:number;
  status:'Idle'|'Ready'|'Running'|'Pausing'|'Paused'|'Completed';
  plan?:PriceUpdatePlan;
  runId?:string;
  selectedIds:string[];
  currentItemId?:string;
  pauseRequested:boolean;
  receipts:PriceUpdateReceipt[];
  issue?:Issue;
  updatedAt:string;
}

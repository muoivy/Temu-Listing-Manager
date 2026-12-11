import type {SellerOperation,SellerProductsView,SellerOperationPage,SellerOperationSnapshot} from '../seller/operations';
import type {SortMode} from '../scanner/scan-mode';
import type {PriceContentAction,PriceContentOutcome,PriceUpdateState} from '../seller/price-update-types';
export type ListingTargetView = 'Incomplete' | 'Inactive';
export type ImageSource = 'LOCAL' | 'URL';
export type ItemStatus = 'Pending' | 'Running' | 'Paused' | 'Success' | 'Error';
export type SessionStatus = 'Idle' | 'Ready' | 'Running' | 'Pausing' | 'Paused' | 'Completed';
export type Step = 'preflight' | 'open' | 'description' | 'image' | 'details' | 'variations' | 'offer' | 'safety' | 'submit' | 'confirm' | 'close' | 'done';
export interface Issue { code:string; message:string; step?:Step; detail?:string; retryable:boolean; goodsId?:string; }
export interface SourceProduct {
  key:string; mallId:string; sourceGoodsId:string; shopName:string; scanId:string;
  rank:number; sold:number; soldText:string; title:string; imageUrl:string;
  /** Visible [data-type="price"] > span amount; absent for pre-v0.1.5 scans. */
  price?:number|null; priceText?:string;
  /** Full, ordered Temu product gallery (original URLs, not thumbnails). */
  imageUrls?:string[];
  /** Operator-owned image choices. Excluded photos remain recoverable in imageUrls. */
  imageSelection?:{includedUrls:string[];mainUrl:string;updatedAt:string};
  captureMethod?:'product-detail';capturedAt?:string;
  /** Last research scan that updated this product; All items rank is page order, not bestseller rank. */
  scanMode?:SortMode;
  productUrl:string; scannedAt:string; usedAt?:string; targetGoodsId?:string;
  /** An operator-edited Suggested Base; computed estimates are not persisted. */
  pricing?:{manualBasePrice:number;updatedAt:string};
}
export interface ListingHistoryRecord {
  /** UNIQUE (Seller Mall ID, competitor Source Goods ID). */
  key:string; sellerMallId:string; sourceGoodsId:string; sourceKey:string;
  targetGoodsId:string; submittedAt:string; legacyImported?:boolean;
  /** Frozen confirmed Seller title used for price mapping and receipt verification. */
  submittedTitle?:string;
}
export interface ScanSession {
  scanId:string; mallId:string; shopName:string; pageUrl:string; capturedAt:string;
  productsWithSold:number; seeMoreClicks:number; scanMode?:SortMode; productsCount?:number;
  /** Explicitly distinguish a finished shop scan from a See-more timeout. */
  complete?:boolean; warning?:string;
}
export interface SellerTarget {goodsId:string; orderIndex:number; eligible:boolean; statusText:string; approvedBasePrice:boolean; page:number;
  /** Optional read-only row metadata for the Initial Listing workspace preview.
   * These fields never influence target eligibility, queue order or Submit. */
  productTitle?:string; skuIds?:string[]; category?:string; basePrice?:string; quantity?:string;
  /** How the Incomplete price was accepted: green icon or editable numeric Base. */
  initialPriceEvidence?:'green-check'|'edit-action';
  /** Inactive edit status was checked for Review blocked reason on the live Seller row. */
  inactiveReviewChecked?:true;
  /** Explicit check result for the price suggestion's Apply control.
   * Undefined means an old checkpoint; never trust it for Inactive edits. */
  inactivePriceOfferBlocked?:boolean;
}
export interface SkippedTarget {goodsId:string; orderIndex:number; reason:string; skippedAt:string; }
export interface BatchRecord {id:string; createdAt:string; sourceKeys:string[]; sellerTargetCount:number; sellerMallId?:string; status:'created'|'running'|'paused'|'completed';}
export interface InputItem {goodsId:string; productName:string; imageSource:ImageSource; images:string[]; sourceKey:string; sourceOrder:number;}
export type TabCleanup = 'closed' | 'already-closed' | 'kept-open';
export interface SubmissionEvidence {kind:'success-message'|'listing-status'; text:string; url:string; observedAt:string; goodsId:string;}
export interface QueueItem extends InputItem {
  key:string; status:ItemStatus; step:Step; error?:Issue; workingTabId?:number;
  submitAttempted:boolean; submitConfirmed:boolean; evidence?:SubmissionEvidence; completedAt?:string;
  imageFingerprint?:string; tabCleanup?:TabCleanup; completionReason?:'submitted'|'already-submitted';
}
export interface TimingSettings {stepDelayMs:number;itemDelayMs:number;}
export interface QueueWait {itemKey:string;step:Step;reason:'step'|'item';until:string;remainingMs?:number;}
export interface CompletionRecord {goodsId:string;sourceKey?:string;completedAt:string;sellerMallId?:string;evidence?:SubmissionEvidence;
  /** Immutable title used for that confirmed Initial Listing Submit. */
  submittedTitle?:string;}
export interface InFlight {itemKey:string;step:Step;commandId:string;startedAt:string;}
export interface AppState {
  schemaVersion:2; revision:number; status:SessionStatus; items:QueueItem[]; batchId?:string; sellerMallId?:string;
  targetView?:ListingTargetView; targets:SellerTarget[]; targetCursor:number; skippedTargets:SkippedTarget[];
  runId?:string;windowId?:number;anchorTabId?:number;currentItemKey?:string;
  pauseRequested:boolean;runItemKeys:string[];timing:TimingSettings;
  /** Optional so pre-v1.2.12 checkpoints can be normalized without a schema migration.
   * legacy-default is retained during an active/paused batch and migrated only
   * after clearing the queue. */
  timingPreset?:'default-3-5'|'legacy-default'|'custom';
  waiting?:QueueWait;
  completionHistory:Record<string,CompletionRecord>;inFlight?:InFlight;
  issue?:Issue;notice?:string;updatedAt:string;
}
export interface ImagePayload {name:string;mime:string;base64:string;size:number;width:number;height:number;sha256:string;}
export type ContentAction =
  | PriceContentAction
  | {type:'PING'}
  | {type:'PROBE_SELLER_TAB'}
  | {type:'RESET_TARGET_PAGE';view?:ListingTargetView}
  | {type:'SCAN_TARGET_PAGE';view?:ListingTargetView}
  | {type:'NEXT_TARGET_PAGE';view?:ListingTargetView;expectedSignature:string}
  | {type:'PREPARE_SELLER_OP';view:SellerProductsView}
  | {type:'READ_SELLER_OP_PAGE';view:SellerProductsView}
  | {type:'NEXT_SELLER_OP_PAGE';view:SellerProductsView;expectedSignature:string}
  | {type:'RESTORE_SELLER_OP_PAGE';view:SellerProductsView}
  | {type:'DESCRIBE';goodsId:string;productName:string}
  | {type:'NAVIGATE_DESCRIPTION';goodsId:string}
  | {type:'UPLOAD_MAIN';goodsId:string;image:ImagePayload}
  | {type:'ADVANCE';goodsId:string;fromTab:1|2|3|4}
  | {type:'SUBMIT';goodsId:string}
  | {type:'CHECK_SUBMISSION';goodsId:string;lookup?:boolean};
export interface ContentRequest {channel:'top-sales-manager/content';runId:string;commandId:string;action:ContentAction;}
export interface ContentResult {ok:boolean;data?:{
  eligible?:boolean;alreadySubmitted?:boolean;clicked?:boolean;currentTab?:number;
  evidence?:SubmissionEvidence;text?:string;targets?:SellerTarget[];
  pageSignature?:string;hasNext?:boolean;paginationUncertain?:boolean;currentPage?:number;totalRows?:number;
  sellerTabState?:'active'|'inactive'|'unknown';operationPage?:SellerOperationPage;
  priceResult?:PriceContentOutcome;
};error?:Issue;}
export type EngineCommand =
  | {type:'GET_STATE'}
  | {type:'LOAD_BATCH';batchId:string;sellerMallId?:string;targetView?:ListingTargetView;items:InputItem[];targets:SellerTarget[]}
  | {type:'ADD_TARGETS';targets:SellerTarget[]}
  | {type:'RESET_QUEUE'}
  | {type:'SET_TIMING';timing:TimingSettings}
  | {type:'START';windowId:number}
  | {type:'PAUSE'} | {type:'RESUME'} | {type:'RETRY'} | {type:'CHECK_RESULT'} | {type:'EXPORT_LOG'};
export interface EvidenceEvent {channel:'top-sales-manager/evidence';runId:string;commandId:string;goodsId:string;evidence:SubmissionEvidence;}
export type DashboardCommand =
  | {type:'PRICE_UPDATE_STATE'}
  | {type:'PRICE_UPDATE_START';planId:string;itemIds:string[]}
  | {type:'PRICE_UPDATE_PAUSE'} | {type:'PRICE_UPDATE_RESUME'} | {type:'PRICE_UPDATE_RETRY'}
  | {type:'PRICE_UPDATE_CHECK'} | {type:'PRICE_UPDATE_RESET'}
  | {type:'OVERVIEW';sellerMallId?:string}
  | {type:'SHOP_TABS'}
  | {type:'SELLER_OP_TABS'}
  | {type:'SELLER_OP_SCAN';tabId:number;windowId:number;sellerMallId:string;operation:SellerOperation}
  | {type:'SCAN_SHOP';tabId:number}
  | {type:'STOP_SCAN';tabId:number}
  | {type:'SCAN_SELLER';windowId:number;sellerMallId:string;tabId?:number;view?:ListingTargetView}
  | {type:'CREATE_AND_START';sourceKeys:string[];windowId:number;sellerMallId:string}
  | {type:'PAUSE'} | {type:'RESUME'} | {type:'RETRY'} | {type:'CHECK_RESULT'} | {type:'RESET_QUEUE'}
  | {type:'SET_TIMING';timing:TimingSettings}
  | {type:'EXPORT_BACKUP'} | {type:'EXPORT_LOG'}
  | {type:'SET_SUGGESTED_BASE';sourceKey:string;basePrice:number|null}
  | {type:'DELETE_LIBRARY_PRODUCTS';sourceKeys:string[]}
  | {type:'SAVE_IMAGE_SELECTION';sourceKey:string;includedUrls:string[];mainUrl:string};
export interface DashboardRequest {channel:'top-sales-manager/dashboard';command:DashboardCommand;}
export interface DashboardResponse {
  ok:boolean;
  sellerMallId?:string;submittedSourceGoodsIds?:string[];legacyImportedCount?:number;
  state?:AppState;products?:SourceProduct[];sessions?:ScanSession[];
  tabs?:{id:number;title:string;url:string}[];
  sellerTabs?:{id:number;windowId:number;title:string;url:string;
    identity?:{tabId:number;windowId:number;sellerMallId:string;shopLabel:string;observedAt:string;identitySource:'temu-page'};
    syncState:'ready'|'unavailable';syncError?:string;
  }[];
  sellerOperations?:SellerOperationSnapshot;
  priceUpdate?:PriceUpdateState;
  targetView?:ListingTargetView;targets?:SellerTarget[];
  sellerScan?:{rowsScanned:number;eligibleCount:number;skippedCount:number;pagesScanned:number;totalRows?:number;complete:boolean};
  scan?:{status:string;tabId?:number;message?:string};
  note?:string;deletedCount?:number;
  backup?:string;log?:string;error?:Issue;
}

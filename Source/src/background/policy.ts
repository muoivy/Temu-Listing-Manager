import type { AppState, Issue, QueueItem, Step } from '../shared/types';
import { AppError } from '../shared/errors';
export const STEP_ORDER: readonly Step[] = ['preflight','open','description','image','details','variations','offer','safety','submit','confirm','close','done'];
export function nextStep(step: Step): Step { return STEP_ORDER[STEP_ORDER.indexOf(step)+1] ?? 'done'; }
export function choosePendingItems(state: AppState): QueueItem[] {
  const seen=new Set<string>();
  return state.items.filter(item => {
    if(item.status!=='Pending' || item.submitAttempted || item.submitConfirmed || (item.goodsId && state.completionHistory?.[item.goodsId]) || seen.has(item.sourceKey)) return false;
    seen.add(item.sourceKey);return true;
  });
}
/** Reset clears the visible queue, never the durable completion receipts. */
export function resetQueueIssue(state:AppState):Issue|undefined {
  if(['Running','Pausing'].includes(state.status) || state.inFlight) return {code:'RUN_ACTIVE',message:'Pause the run and wait for the current action to finish before Reset.',retryable:false};
  if(state.items.some(item=>item.submitAttempted && !item.submitConfirmed)) return {code:'SUBMIT_RESULT_UNKNOWN',message:'Check the unresolved Submit result before Reset. Its progress must be retained.',retryable:false};
  if(state.items.some(item=>item.submitConfirmed && item.status!=='Success')) return {code:'CLEANUP_PENDING',message:'Finish the confirmed item with Retry before Reset.',retryable:false};
  if(state.items.some(item=>item.workingTabId!==undefined && item.status!=='Success')) return {code:'WORK_ITEM_IN_PROGRESS',message:'Finish the current product item before Reset. Its processing tab and saved step are retained.',retryable:false};
  return undefined;
}
export function assertStartable(state: AppState): void {
  if (['Running','Pausing'].includes(state.status)) throw new AppError('RUN_ACTIVE','A run is already in progress.');
  if (state.status==='Paused' && state.currentItemKey && state.items.some(item=>item.key===state.currentItemKey && item.status==='Paused')) throw new AppError('RESUME_REQUIRED','Resume the paused item before starting another item.');
  if (state.items.some(item => item.status === 'Error') || state.issue) throw new AppError('QUEUE_HAS_ERRORS','Resolve queue errors before starting. Use Retry item for an interrupted run.');
  if (state.items.some(item=>item.status!=='Success' && (item.submitAttempted || item.submitConfirmed))) throw new AppError('UNFINISHED_SUBMISSION','Finish checking the saved submission before starting another batch.');
  if (!choosePendingItems(state).length) throw new AppError('NO_PENDING_ITEMS','No pending items are available.');
}
export function recoveryStep(item: QueueItem): Step {
  if (item.status==='Success') return 'done';
  if (item.submitConfirmed) return 'close';
  if (item.submitAttempted) return 'confirm';
  return item.step;
}
export function mayPauseBefore(step: Step, pauseRequested: boolean, item: QueueItem): boolean {
  return pauseRequested && !((item.submitAttempted || item.submitConfirmed) && step!=='done');
}

/** A pre-Save upload timeout may have left an unsaved preview. Once the user
 * cancels the dialog, redo the idempotent description step before re-uploading.
 * Save/Submit uncertainty must never be rewound and replayed. */
export function retryStepForIssue(item:QueueItem):Step {
  if(item.step==='image' && item.error?.code==='UPLOAD_NOT_CONFIRMED' && !item.submitAttempted) return 'description';
  return recoveryStep(item);
}

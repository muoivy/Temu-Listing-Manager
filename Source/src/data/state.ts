import {DEFAULT_TIMING,STATE_KEY,DEFAULT_SELLER_MALL_ID} from '../shared/config';
import {AppError} from '../shared/errors';
import {normalizeTiming} from '../shared/timing';
import type {AppState,CompletionRecord} from '../shared/types';
export function initialState():AppState {
  return {schemaVersion:2,revision:0,status:'Idle',items:[],targets:[],targetCursor:0,skippedTargets:[],pauseRequested:false,runItemKeys:[],timing:{...DEFAULT_TIMING},timingPreset:'default-3-5',completionHistory:{},updatedAt:new Date().toISOString()};
}
export function normalizeState(state:AppState):AppState {
  const history:Record<string,CompletionRecord>={};
  if(state.completionHistory && typeof state.completionHistory==='object' && !Array.isArray(state.completionHistory)) {
    for(const [id,record] of Object.entries(state.completionHistory)) if(/^\d{1,40}$/.test(id) && record?.goodsId===id && Number.isFinite(Date.parse(record.completedAt))) history[id]=record;
  }
  for(const item of state.items) {
    if(item.status==='Success' && item.submitConfirmed && /^\d{1,40}$/.test(item.goodsId) && !history[item.goodsId] && item.completedAt)
      history[item.goodsId]={goodsId:item.goodsId,sourceKey:item.sourceKey,completedAt:item.completedAt,sellerMallId:state.sellerMallId??DEFAULT_SELLER_MALL_ID,evidence:item.evidence,submittedTitle:item.productName};
  }
  const normalizedTiming=normalizeTiming(state.timing);
  const wasLegacyDefault=normalizedTiming.stepDelayMs===5_000 && normalizedTiming.itemDelayMs===10_000;
  const currentDefault=normalizedTiming.stepDelayMs===DEFAULT_TIMING.stepDelayMs && normalizedTiming.itemDelayMs===DEFAULT_TIMING.itemDelayMs;
  // Earlier versions saved 5s/10s to chrome.storage.local, so changing the
  // HTML and DEFAULT_TIMING alone cannot update already-installed extensions.
  // Never change an active/saved batch's pacing or an explicitly saved custom
  // preference. Legacy data offers no way to distinguish a manual 5s/10s value
  // from the previous default; upgrade that exact pair only for an empty Idle
  // queue. An explicit SET_TIMING always marks the setting as custom thereafter.
  const emptyIdle=state.status==='Idle'&&!state.batchId&&state.items.length===0&&state.runItemKeys.length===0;
  let timing=normalizedTiming;
  let timingPreset=state.timingPreset;
  if(timingPreset!=='custom' && (timingPreset==='legacy-default'||(timingPreset===undefined&&wasLegacyDefault))){
    if(emptyIdle){timing={...DEFAULT_TIMING};timingPreset='default-3-5';}
    else timingPreset='legacy-default';
  } else if(timingPreset!=='custom'&&timingPreset!=='default-3-5'){
    timingPreset=currentDefault?'default-3-5':'custom';
  }
  return {...state,targetView:state.targetView==='Inactive'?'Inactive':'Incomplete',targets:Array.isArray(state.targets)?state.targets:[],skippedTargets:Array.isArray(state.skippedTargets)?state.skippedTargets:[],targetCursor:Number.isInteger(state.targetCursor)?state.targetCursor:0,completionHistory:history,timing,timingPreset};
}
export async function readState():Promise<AppState> {
  const data=await chrome.storage.local.get(STATE_KEY),raw=data[STATE_KEY] as AppState|undefined;
  if(raw===undefined)return initialState();
  if(!raw || raw.schemaVersion!==2 || !Array.isArray(raw.items) || !Array.isArray(raw.targets) || !Array.isArray(raw.runItemKeys))
    throw new AppError('STATE_FORMAT_UNSUPPORTED','Stored progress is not compatible with this version; it was not erased.',undefined,false);
  const normalized=normalizeState(raw);
  // Persist the one-time upgrade. Otherwise the service worker would keep
  // re-reading an obsolete 5s/10s checkpoint on every browser restart.
  if(JSON.stringify(raw)!==JSON.stringify(normalized))await chrome.storage.local.set({[STATE_KEY]:normalized});
  return normalized;
}
export async function writeState(state:AppState):Promise<void> {await chrome.storage.local.set({[STATE_KEY]:normalizeState(state)});}

import {APP_VERSION} from '../shared/config';
import type {AppState,Issue} from '../shared/types';
const clean=(value?:string)=>value?.replace(/https:\/\/[^\s<>]+/g,'[URL]');
const issue=(v?:Issue)=>v?{...v,message:clean(v.message),detail:clean(v.detail)}:undefined;
export function exportLog(state:AppState):string {
  return JSON.stringify({app:'Temu Listing Manager',version:APP_VERSION,time:new Date().toISOString(),batchId:state.batchId,sellerMallId:state.sellerMallId,status:state.status,
    targetCount:state.targets.length,targetCursor:state.targetCursor,skippedTargets:state.skippedTargets,runId:state.runId,
    issue:issue(state.issue),items:state.items.map(item=>({sourceKey:item.sourceKey,goodsId:item.goodsId,status:item.status,step:item.step,submitAttempted:item.submitAttempted,submitConfirmed:item.submitConfirmed,error:issue(item.error),completedAt:item.completedAt}))},null,2);
}

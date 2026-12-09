import {AppError} from '../shared/errors';

/** Separate library cleanup from Seller listing and its immutable receipts. */
const SOURCE_KEY=/^\d{1,40}:\d{1,40}$/;
export const MAX_LIBRARY_DELETE=15_000;

export function validLibraryDeleteKeys(input:unknown):string[] {
  if(!Array.isArray(input)||input.length<1||input.length>MAX_LIBRARY_DELETE ||
      input.some(key=>typeof key!=='string'||!SOURCE_KEY.test(key)) ||
      new Set(input).size!==input.length)
    throw new AppError('LIBRARY_DELETE_SELECTION_INVALID',`Choose 1–${MAX_LIBRARY_DELETE.toLocaleString('en-US')} distinct Source products to delete.`);
  return input as string[];
}

/** Disallow deletion while a live job may read or rewrite library products. */
export function assertLibraryDeleteAvailable(queueStatus:string|undefined,scanStatus:string|undefined):void {
  if(['Running','Pausing','Paused','Ready'].includes(queueStatus??''))
    throw new AppError('LIBRARY_DELETE_QUEUE_ACTIVE','Finish or clear the current Seller queue before deleting library products. Submitted history will be kept.');
  if(scanStatus==='running')
    throw new AppError('LIBRARY_DELETE_SCAN_ACTIVE','Stop or finish the competitor scan before deleting library products.');
}

import { APP_VERSION, MAX_IMAGE_BYTES, MAX_TITLE_LENGTH, TEMU_ORIGIN } from '../shared/config';
import { AppError, toIssue } from '../shared/errors';
import type { ContentRequest, ContentResult, EvidenceEvent, ImagePayload, SubmissionEvidence } from '../shared/types';
import { clickControl, isBusy, isDisabled, isVisible, namedButton, normalizeText, notificationTexts, setTextInput, throwNewPageError, visibleValidationErrors, waitFor } from './dom';
import { descriptionStepControl } from './navigation';
import {PriceEditor} from './price-editor';
import { findSubmissionSuccessModal } from './submission-modal';
import { imagePreviewDiagnostic, isMainImageUploadBusy, mainImagePreview, readRect, type RectBounds } from './upload-state';
import {readTargetPage,nextTargetPage,ensureIncompleteForScan,resetTargetScanPage,pageSignature} from '../seller/target-scanner';
import {findConfirmedSubmission,selectSubmissionView,findSubmissionRowAcrossPages,approvedSubmissionRowStatus} from '../seller/submission-locator';
import {paginationView} from '../seller/pagination';
import {prepareSellerOperationsRead,readSellerOperationsPage,nextSellerOperationsPage,restoreSellerOperationsFirstPage} from '../seller/operations-reader';
import { approvedListingStatus, carouselCount, carouselLauncher, carouselModal, detectFormTab, findListingRow, formRoot, mainImageInput, mainImageSlot, noBrandCheckbox, clickNoBrandCheckbox, productNameInput, productSearchInput } from './selectors';

interface SubmissionJournal { runId: string; goodsId: string; commandId: string; intentAt: string; evidence?: SubmissionEvidence; }
interface UploadJournal { sha256: string; phase: 'assigned' | 'ready' | 'saving' | 'saved'; primary: RectBounds; }
interface Watcher { evidence?: SubmissionEvidence; observer: MutationObserver; timer: ReturnType<typeof setTimeout>; armed: boolean; }

const SUCCESS_SELECTOR='[role="alert"], [role="status"], [aria-live="polite"], [aria-live="assertive"], [data-testid*="message"], [data-testid*="notification"], [class*="Toast_"], [class*="toast-"], [class*="Message_"]';

export function isExplicitSubmissionSuccess(text: string): boolean {
  const value=normalizeText(text);
  if(value.length>600 || /\b(?:not|failed|failure|error|unable|unsuccessful)\b/i.test(value)) return false;
  return /\b(?:product|listing)\s+(?:information\s+)?(?:has\s+been\s+|was\s+|is\s+)?(?:successfully\s+submitted|submitted\s+successfully|submitted\s+for\s+review)\b/i.test(value)
    || /^(?:submission\s+(?:was\s+)?successful|submitted\s+successfully|successfully\s+submitted)(?:[\s.!]|$)/i.test(value)
    || /\byour\s+(?:product|listing)\s+has\s+been\s+submitted\b/i.test(value);
}

export function assertSellerLocation(loc: Pick<Location,'origin'|'pathname'|'search'>, goodsId?: string): void {
  if(loc.origin!==TEMU_ORIGIN || !['/products.html','/product-info.html'].includes(loc.pathname)) {
    throw new AppError('UNSUPPORTED_PAGE','Open the Temu Seller Products or Edit product page.');
  }
  if(goodsId && loc.pathname==='/product-info.html' && new URLSearchParams(loc.search).get('goods_id')!==goodsId) {
    throw new AppError('GOODS_ID_MISMATCH','This browser tab belongs to a different Goods ID.','No changes were made.',false);
  }
}

function assertProduct(goodsId: string, expectedTab?: number): void {
  assertSellerLocation(location,goodsId);
  if(location.pathname!=='/product-info.html') throw new AppError('WRONG_PRODUCT_PAGE','The edit product page is not open.');
  if(expectedTab && detectFormTab()!==expectedTab) throw new AppError('UNEXPECTED_FORM_STEP',`Expected form step ${expectedTab}.`,`Current form step: ${detectFormTab() ?? 'not ready'}.`);
}

function evidenceUrl(): string {
  const source=new URL(location.href);
  const clean=new URL(source.pathname,source.origin);
  for(const key of ['goods_id','tab']) {
    const value=source.searchParams.get(key);
    if(value) clean.searchParams.set(key,value);
  }
  return clean.href;
}

const journalKey=(runId: string,goodsId: string): string => `topSalesManagerSubmission:${runId}:${goodsId}`;

async function readSubmissionJournal(runId: string,goodsId: string): Promise<SubmissionJournal | undefined> {
  const key=journalKey(runId,goodsId);
  const stored=await chrome.storage.local.get(key);
  const value=stored[key] as Partial<SubmissionJournal> | null | undefined;
  if(value===undefined) return undefined;
  // A corrupt or mismatched persisted record is uncertainty, not proof that
  // Submit was never attempted. In particular it cannot authorize a negative
  // acknowledgement that would clear the worker's submission guard.
  if(!value || typeof value!=='object' || value.runId!==runId || value.goodsId!==goodsId || !value.intentAt || !value.commandId) {
    throw new AppError('SUBMISSION_JOURNAL_UNCERTAIN','The stored Submit attempt could not be verified.','The product must be reviewed before another Submit is allowed.',false);
  }
  return value as SubmissionJournal;
}

function visibleNotifications(): Map<Element,{text: string; visible: boolean}> {
  return new Map([...document.querySelectorAll(SUCCESS_SELECTOR)].map(el=>[el,{text:normalizeText(el.textContent),visible:isVisible(el)}]));
}

function validateRequest(request: ContentRequest): void {
  if(request.channel!=='top-sales-manager/content' || !request.action || typeof request.action.type!=='string') throw new AppError('INVALID_COMMAND','Invalid automation command.',undefined,false);
  if(['PING','PROBE_SELLER_TAB','RESET_TARGET_PAGE','SCAN_TARGET_PAGE','NEXT_TARGET_PAGE',
    'PREPARE_SELLER_OP','READ_SELLER_OP_PAGE','NEXT_SELLER_OP_PAGE','RESTORE_SELLER_OP_PAGE'].includes(request.action.type)) return;
  if(typeof request.runId!=='string' || !request.runId || request.runId.length>200 || typeof request.commandId!=='string' || !request.commandId || request.commandId.length>300) throw new AppError('INVALID_COMMAND','The automation command has no valid run identity.',undefined,false);
  if(['PRICE_PREPARE','PRICE_SUBMIT','PRICE_CONFIRM','PRICE_CHECK','PRICE_DISMISS','PRICE_CANCEL'].includes(request.action.type))return;
  if(!('goodsId' in request.action) || !/^\d{1,40}$/.test(request.action.goodsId)) throw new AppError('INVALID_GOODS_ID','A valid Goods ID is required.',undefined,false);
}

export class TemuAdapter {
  private readonly priceEditor=new PriceEditor();
  private readonly uploads=new Map<string,UploadJournal>();
  private readonly watchers=new Map<string,Watcher>();
  private readonly completedCommands=new Map<string,ContentResult>();
  private readonly pendingCommands=new Map<string,Promise<ContentResult>>();
  private readonly submissionLookups=new Set<string>();
  private mutatingCommand: string | undefined;

  dispose(): void {
    for(const watcher of this.watchers.values()) {watcher.observer.disconnect();clearTimeout(watcher.timer);}
    this.watchers.clear();
  }

  execute(request: ContentRequest): Promise<ContentResult> {
    const key=`${request.runId}:${request.commandId}`;
    const cached=this.completedCommands.get(key);
    if(cached && request.action.type!=='CHECK_SUBMISSION' && request.action.type!=='PRICE_CHECK' && request.action.type!=='PING') return Promise.resolve(cached);
    const pending=this.pendingCommands.get(key);
    if(pending) return pending;
    const task=this.run(request).catch(error=>({ok:false,error:toIssue(error)} satisfies ContentResult)).then(result=>{
      this.pendingCommands.delete(key);
      if(result.ok && !['CHECK_SUBMISSION','PRICE_CHECK','PING'].includes(request.action.type)) {
        this.completedCommands.set(key,result);
        if(this.completedCommands.size>80) this.completedCommands.delete(this.completedCommands.keys().next().value!);
      }
      return result;
    });
    this.pendingCommands.set(key,task);
    return task;
  }

  private async run(request: ContentRequest): Promise<ContentResult> {
    validateRequest(request);
    assertSellerLocation(location,'goodsId' in request.action?request.action.goodsId:undefined);
    const readOnly=['PING','CHECK_SUBMISSION','PRICE_CHECK','PROBE_SELLER_TAB'].includes(request.action.type);
    if(!readOnly && this.mutatingCommand) throw new AppError('AUTOMATION_BUSY','Another automation action is still running.');
    if(!readOnly) this.mutatingCommand=request.commandId;
    try {
      const action=request.action;
      switch(action.type) {
        case 'PING': return {ok:true,data:{text:APP_VERSION,currentTab:detectFormTab()}};
        case 'PROBE_SELLER_TAB': return {ok:true,data:{sellerTabState:sellerIncompleteState()}};
        case 'RESET_TARGET_PAGE': if(action.view==='Inactive')await prepareSellerOperationsRead('Inactive');else await resetTargetScanPage();return {ok:true,data:{clicked:true}};
        case 'SCAN_TARGET_PAGE': {
          if(action.view==='Inactive'){
            const p=readSellerOperationsPage('Inactive');
            const targets=p.products.map((r,index)=>({goodsId:r.goodsId,orderIndex:index,eligible:true,statusText:'Inactive',approvedBasePrice:false,page:p.currentPage??1,productTitle:r.productTitle,skuIds:r.skuIds,category:r.category,basePrice:r.basePrice,quantity:r.quantity}));
            return {ok:true,data:{targets,pageSignature:p.pageSignature,hasNext:p.hasNext,paginationUncertain:p.paginationUncertain,currentPage:p.currentPage,totalRows:p.totalRows}};
          }
          await ensureIncompleteForScan();
          await waitFor(()=>[...document.querySelectorAll('tr[data-testid="beast-core-table-body-tr"],tbody tr')].some(isVisible),{timeoutMs:20_000,stableMs:350,code:'SELLER_ROWS_NOT_READY',message:'Seller table rows did not load in time.'});
          const p=readTargetPage();return {ok:true,data:{targets:p.targets,pageSignature:p.pageSignature,hasNext:p.hasNext,paginationUncertain:p.paginationUncertain,currentPage:p.currentPage,totalRows:p.totalRows}}; }
        case 'NEXT_TARGET_PAGE': return {ok:true,data:{clicked:action.view==='Inactive'?await nextSellerOperationsPage('Inactive',action.expectedSignature):await nextTargetPage(action.expectedSignature)}};
        case 'PREPARE_SELLER_OP': await prepareSellerOperationsRead(action.view);return {ok:true,data:{clicked:true}};
        case 'READ_SELLER_OP_PAGE': return {ok:true,data:{operationPage:readSellerOperationsPage(action.view)}};
        case 'NEXT_SELLER_OP_PAGE': return {ok:true,data:{clicked:await nextSellerOperationsPage(action.view,action.expectedSignature)}};
        case 'RESTORE_SELLER_OP_PAGE': await restoreSellerOperationsFirstPage(action.view);return {ok:true,data:{clicked:true}};
        case 'PRICE_PREPARE':case 'PRICE_SUBMIT':case 'PRICE_CONFIRM':case 'PRICE_CHECK':case 'PRICE_DISMISS':case 'PRICE_CANCEL':
          return await this.priceEditor.execute(request.runId,action);
        case 'DESCRIBE': return await this.describe(action.goodsId,action.productName);
        case 'NAVIGATE_DESCRIPTION': return this.navigateDescription(action.goodsId);
        case 'UPLOAD_MAIN': return await this.uploadMain(request.runId,action.goodsId,action.image);
        case 'ADVANCE': return await this.advance(action.goodsId,action.fromTab);
        case 'SUBMIT': return await this.submit(request.runId,request.commandId,action.goodsId);
        case 'CHECK_SUBMISSION': return await this.checkSubmission(request.runId,action.goodsId,action.lookup===true);
        default: throw new AppError('UNKNOWN_COMMAND','This automation action is not supported.',undefined,false);
      }
    } finally {
      if(!readOnly) this.mutatingCommand=undefined;
    }
  }

  /** Navigation is separate from DESCRIBE. It never changes a product field,
   * and a full-page redirect may interrupt the reply without causing a retry
   * of the business action. The background checks the actual form afterward. */
  private navigateDescription(goodsId: string): ContentResult {
    assertProduct(goodsId);
    const currentTab=detectFormTab();
    if(currentTab===1) return {ok:true,data:{clicked:false,currentTab:1,text:'Product description is already visible.'}};
    if(!currentTab) throw new AppError('EDITOR_FORM_NOT_READY','The Temu editor form has not loaded.');
    const control=descriptionStepControl();
    if(!control) return {ok:true,data:{clicked:false,currentTab,text:'No unambiguous step navigation control; use the URL fallback.'}};
    clickControl(control);
    return {ok:true,data:{clicked:true,currentTab,text:'Requested Product description from the editor step navigation.'}};
  }

  private async describe(goodsId: string,productName: string): Promise<ContentResult> {
    if(typeof productName!=='string' || !productName.trim() || productName.length>MAX_TITLE_LENGTH) throw new AppError('INVALID_PRODUCT_NAME',`Product name must contain 1–${MAX_TITLE_LENGTH} characters.`,undefined,false);
    assertProduct(goodsId);
    await waitFor(()=>detectFormTab()===1,{timeoutMs:25_000,code:'DESCRIPTION_NOT_READY',message:'Product description did not load.'});
    if(carouselModal()) throw new AppError('UPLOAD_DIALOG_STILL_OPEN','Close the unfinished Upload carousel images dialog with Cancel before Retry.','The same item will be retried; no product is consumed.');
    const input=productNameInput();
    if(input.maxLength>0 && productName.length>input.maxLength) throw new AppError('PRODUCT_NAME_TOO_LONG',`Temu allows a maximum of ${input.maxLength} characters for this name.`,undefined,false);
    if(input.value!==productName) setTextInput(input,productName);
    // The editor heading can appear before Temu mounts the Brand checkbox.
    // Wait for the exact option rather than assuming the old #brand field ID.
    const brand=await waitFor(()=>{
      try {return noBrandCheckbox();} catch(error) {
        if(error instanceof AppError && ['NO_BRAND_NOT_FOUND','FORM_NOT_READY'].includes(error.code)) return undefined;
        throw error;
      }
    },{timeoutMs:12_000,code:'BRAND_FIELD_NOT_READY',message:'The no-brand checkbox did not load in Product description.'});
    if(!brand.checked()) clickNoBrandCheckbox(brand);
    await waitFor(()=>{
      assertProduct(goodsId,1);
      const checkbox=noBrandCheckbox();
      return productNameInput().value===productName && checkbox.checked();
    },{timeoutMs:8_000,stableMs:350,code:'DESCRIPTION_NOT_APPLIED',message:'Temu did not retain the Product name or no-brand checkbox change.'});
    return {ok:true,data:{currentTab:1}};
  }

  private async uploadMain(runId: string,goodsId: string,image: ImagePayload): Promise<ContentResult> {
    assertProduct(goodsId,1);
    validateImagePayload(image);
    const key=`${runId}:${goodsId}`;
    let record=this.uploads.get(key);
    if(record && record.sha256!==image.sha256) throw new AppError('IMAGE_CHANGED_DURING_RUN','The selected image changed during this run.','Reload the input only after resolving the current item.',false);
    let modal=carouselModal();
    const count=carouselCount();
    if(count===undefined) throw new AppError('CAROUSEL_COUNT_UNKNOWN','Cannot read the current carousel image count.');
    if(count>0) {
      if(count===1 && record && ['ready','saving','saved'].includes(record.phase) && !modal) {
        record.phase='saved'; return {ok:true,data:{currentTab:1,text:'Main image already saved by this run.'}};
      }
      throw new AppError('IMAGE_STATE_UNCERTAIN','The carousel already contains images that this page session cannot verify.','The extension will not overwrite them. Inspect the item; if appropriate remove the unverified carousel images before retrying.');
    }
    if(!modal) {
      // Closing an unfinished dialog and seeing 0 Images is an explicit clean
      // state. Re-open it instead of replaying into an unknown existing slot.
      if(record && record.phase!=='saved') {this.uploads.delete(key); record=undefined;}
      clickControl(carouselLauncher());
      modal=await waitFor(()=>carouselModal(),{timeoutMs:10_000,code:'CAROUSEL_MODAL_NOT_OPEN',message:'The carousel upload dialog did not open.'});
    }
    const errorsBefore=notificationTexts();
    let primary:RectBounds;
    if(!record) {
      // Only assign a file to an EMPTY Main image tile. If an unfinished
      // preview survived a reload, do not overwrite or silently re-upload it.
      let input:HTMLInputElement;
      try {input=mainImageInput(modal);}catch(error) {
        if([...modal.querySelectorAll('img[src]')].some(img=>isVisible(img)))
          throw new AppError('MAIN_IMAGE_PREVIEW_UNVERIFIED','An image preview is already in the open upload dialog, but its ownership was not preserved.','Cancel the dialog, then Retry the current item. Do not use Clear queue.');
        throw error;
      }
      const slot=mainImageSlot(input);
      if(slot.querySelector('img[src], [data-state="succ"], [data-status="done"]')) throw new AppError('MAIN_IMAGE_NOT_EMPTY','The Main image slot is not empty.','Cancel the dialog before retrying; the extension will not add another image.');
      primary=await waitFor(()=>{
        const bounds=readRect(slot);
        return bounds.width>=100 && bounds.height>=100 ? bounds : false;
      },{timeoutMs:8_000,stableMs:250,code:'MAIN_IMAGE_SLOT_LAYOUT_NOT_READY',message:'The Main image tile is not laid out yet; no file was assigned.'});
      const file=payloadToFile(image);
      const transfer=new DataTransfer(); transfer.items.add(file);
      input.files=transfer.files;
      const assigned=input.files?.item(0);
      if(input.files?.length!==1 || !assigned || assigned.size!==file.size || assigned.name!==file.name)
        throw new AppError('UPLOAD_FILE_ASSIGN_FAILED','Chrome did not attach the Main image to Temu\'s file input.','Cancel the upload dialog and Retry; no source item was consumed.');
      record={sha256:image.sha256,phase:'assigned',primary}; this.uploads.set(key,record);
      input.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
      input.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
    } else {
      // React may remove the original uploadWrapper entirely after upload.
      // Keep the captured coordinates instead of picking the next empty tile.
      primary=record.primary;
    }
    let debug='Main image preview not observed yet.';
    try {
      await waitFor(()=>{
        assertProduct(goodsId,1);
        throwNewPageError(errorsBefore);
        const current=carouselModal();
        if(!current) throw new AppError('UPLOAD_DIALOG_CLOSED','The upload dialog closed before the image was confirmed.');
        const validations=visibleValidationErrors(current);
        if(validations.length) throw new AppError('IMAGE_VALIDATION_ERROR','Temu rejected the carousel image.',validations.join(' | '));
        const mainBusy=isMainImageUploadBusy(current,primary);
        const preview=mainImagePreview(current,primary);
        const saves=[...current.querySelectorAll<HTMLElement>('button, [role="button"]')].filter(el=>normalizeText(el.textContent)==='Save' && isVisible(el));
        const saveReady=saves.length===1 && !isDisabled(saves[0]!);
        debug=`${imagePreviewDiagnostic(current,primary)} Other dialog busy: ${isBusy(current)}; Save enabled: ${saveReady}.`;
        // A local blob: URL remains common even AFTER a successful server
        // upload. Do not require an https: preview, success data-attribute or
        // observed spinner transition. The actual commit is validated AFTER
        // clicking Save by requiring modal closure AND carouselCount() === 1.
        // Ignore spinners in other carousel tiles. A decoded Main preview,
        // no Main-tile spinner/overlay, and one enabled Save button are still
        // required. The saved carousel is verified AFTER the Save click.
        return Boolean(preview) && !mainBusy && saveReady;
      },{timeoutMs:70_000,stableMs:1300,code:'UPLOAD_NOT_CONFIRMED',message:'Main image preview did not become ready for Save.'});
    } catch(error) {
      const issue=toIssue(error);
      if(issue.code==='UPLOAD_NOT_CONFIRMED') throw new AppError('UPLOAD_NOT_CONFIRMED','The Main image did not reach a confirmed ready-to-save state.',`${debug} Cancel the dialog before Retry; do not clear the batch.`);
      throw error;
    }
    record.phase='ready';
    const readyModal=carouselModal();
    if(!readyModal) throw new AppError('UPLOAD_DIALOG_CLOSED','The carousel upload dialog closed unexpectedly.');
    const save=namedButton(readyModal,'Save');
    record.phase='saving'; clickControl(save);
    await waitFor(()=>{
      throwNewPageError(errorsBefore);
      const current=carouselModal();
      if(current) {
        const errors=visibleValidationErrors(current);
        if(errors.length) throw new AppError('IMAGE_SAVE_REJECTED','Temu rejected saving the image.',errors.join(' | '));
        return false;
      }
      return carouselCount()===1;
    },{timeoutMs:20_000,stableMs:350,code:'IMAGE_SAVE_NOT_CONFIRMED',message:'Temu did not confirm one saved carousel image.',detail:'The product tab was kept open. Inspect the image dialog before retrying.'});
    record.phase='saved';
    return {ok:true,data:{currentTab:1,text:'One Main image saved.'}};
  }

  private async advance(goodsId: string,fromTab: 1|2|3|4): Promise<ContentResult> {
    if(![1,2,3,4].includes(fromTab)) throw new AppError('INVALID_STEP','Invalid form navigation step.',undefined,false);
    assertProduct(goodsId);
    const target=fromTab+1;
    if(detectFormTab()===target) return {ok:true,data:{currentTab:target,text:'Already on the expected next step.'}};
    if(detectFormTab()!==fromTab) throw new AppError('UNEXPECTED_FORM_STEP',`Expected form step ${fromTab} before Next.`,`Current step: ${detectFormTab() ?? 'not ready'}.`);
    if(carouselModal()) throw new AppError('DIALOG_STILL_OPEN','Save or close the carousel upload dialog before continuing.');
    const form=formRoot();
    const errorsBefore=notificationTexts();
    clickControl(namedButton(form,'Next'));
    await waitFor(()=>{
      assertProduct(goodsId);
      if(detectFormTab()===target) return true;
      throwNewPageError(errorsBefore);
      const current=document.querySelector('#publish-form-wrapper');
      const errors=current?visibleValidationErrors(current):[];
      if(errors.length) throw new AppError('FORM_VALIDATION_ERROR',`Temu could not continue from step ${fromTab}.`,errors.join(' | '));
      return false;
    },{timeoutMs:30_000,code:'NEXT_NOT_CONFIRMED',message:`Temu did not advance from step ${fromTab} to ${target}.`,detail:'Check required fields and any dialog or validation message on the product page.'});
    return {ok:true,data:{currentTab:target}};
  }

  private async submit(runId: string,commandId: string,goodsId: string): Promise<ContentResult> {
    const previous=await readSubmissionJournal(runId,goodsId);
    if(previous) return {ok:true,data:{clicked:true,evidence:previous.evidence,text:'A Submit attempt is already recorded; no second click was sent.'}};
    let submit: HTMLElement;
    try {
      // This read-only block is the ONLY source of clicked:false. Storage was
      // successfully read and contains no intent; no journal or DOM side
      // effect has occurred. The worker may safely release its intent guard
      // when the seller fixes a disabled button or a pre-submit validation.
      assertProduct(goodsId,5);
      const form=formRoot();
      submit=namedButton(form,'Submit');
      if(isDisabled(submit)) throw new AppError('SUBMIT_DISABLED','Temu has disabled Submit. Check the form requirements.');
      const errors=visibleValidationErrors(form);
      if(errors.length) throw new AppError('SUBMIT_VALIDATION_ERROR','Resolve the form validation errors before submitting.',errors.join(' | '));
    } catch(error) {
      const knownPreClickErrors=new Set(['UNEXPECTED_FORM_STEP','WRONG_PRODUCT_PAGE','FORM_NOT_READY','CONTROL_NOT_FOUND','SUBMIT_DISABLED','SUBMIT_VALIDATION_ERROR','GOODS_ID_MISMATCH','UNSUPPORTED_PAGE']);
      if(error instanceof AppError && knownPreClickErrors.has(error.code)) return {ok:false,data:{clicked:false},error:toIssue(error,'submit')};
      throw error;
    }
    const watcher=this.observeSubmission(runId,commandId,goodsId);
    const journal: SubmissionJournal={runId,goodsId,commandId,intentAt:new Date().toISOString()};
    // Durable intent is written BEFORE the side effect. A restart must prefer
    // an uncertain result over risking a duplicate Submit.
    await chrome.storage.local.set({[journalKey(runId,goodsId)]:journal});
    assertProduct(goodsId,5);
    if(!isVisible(submit) || isDisabled(submit) || !submit.isConnected) throw new AppError('SUBMIT_STATE_CHANGED','Submit changed while preparing the request.','The attempt is locked for verification; it will not be clicked automatically again.',false);
    watcher.armed=true;
    clickControl(submit);
    return {ok:true,data:{clicked:true,currentTab:5,text:'Submit clicked once. Waiting for explicit confirmation.'}};
  }

  private observeSubmission(runId: string,commandId: string,goodsId: string): Watcher {
    const key=`${runId}:${goodsId}`;
    const existing=this.watchers.get(key);
    if(existing) {existing.observer.disconnect();clearTimeout(existing.timer);}
    const baseline=visibleNotifications();
    const watcher: Watcher={armed:false,observer:undefined as unknown as MutationObserver,timer:undefined as unknown as ReturnType<typeof setTimeout>};
    const inspect=(): void => {
      if(!watcher.armed || watcher.evidence) return;
      if(location.pathname==='/product-info.html' && new URLSearchParams(location.search).get('goods_id')!==goodsId) return;
      for(const [element,current] of visibleNotifications()) {
        const old=baseline.get(element);
        const fresh=!old || !old.visible || old.text!==current.text;
        // A partially rendered modal may show its title before its content
        // and Got it button. Only the dedicated modal check may accept it.
        if(/^submission successful\b/i.test(current.text))continue;
        if(current.visible && fresh && isExplicitSubmissionSuccess(current.text)) {
          const evidence: SubmissionEvidence={kind:'success-message',text:current.text.slice(0,600),url:evidenceUrl(),observedAt:new Date().toISOString(),goodsId};
          watcher.evidence=evidence; watcher.observer.disconnect();clearTimeout(watcher.timer);
          void this.persistEvidence(runId,commandId,goodsId,evidence);
          break;
        }
      }
    };
    watcher.observer=new MutationObserver(inspect);
    watcher.observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true});
    watcher.timer=setTimeout(()=>watcher.observer.disconnect(),90_000);
    this.watchers.set(key,watcher);
    return watcher;
  }

  private async persistEvidence(runId: string,commandId: string,goodsId: string,evidence: SubmissionEvidence,acknowledge?: ()=>void): Promise<void> {
    try {
      const previous=await readSubmissionJournal(runId,goodsId);
      const journal: SubmissionJournal=previous ?? {runId,goodsId,commandId,intentAt:evidence.observedAt};
      await chrome.storage.local.set({[journalKey(runId,goodsId)]:{...journal,evidence}});
    } catch {
      // Do not dismiss the only on-screen proof if its durable receipt could
      // not be saved; Check result can safely re-read the same modal later.
      if(acknowledge)throw new AppError('SUBMISSION_EVIDENCE_NOT_SAVED','Submission succeeded, but its confirmation could not be saved. Leave the success popup open and use Check result.');
    }
    if(acknowledge) {
      // Once durable, Got it is safe. It must happen before notifying the
      // worker, which may close the processing tab immediately on success.
      try {acknowledge();} catch { /* Receipt is already durable; closing the owned tab is still safe. */ }
    }
    const event: EvidenceEvent={channel:'top-sales-manager/evidence',runId,commandId,goodsId,evidence};
    try {await chrome.runtime.sendMessage(event);} catch { /* Persisted proof is read again by CHECK_SUBMISSION. */ }
  }

  /** Submission-result checks are intentionally different from preflight.
   * Never type a Goods ID into Temu's Search box here: this can leave the UI
   * displaying "No products found" while the row exists on another page.
   * Clear any leftover filter, then verify exact Goods ID/status in both
   * Incomplete and All using the already tested pagination adapter. */
  private async submittedListingRow(runId:string,goodsId:string,lookup:boolean):Promise<HTMLTableRowElement|undefined> {
    const current=findListingRow(goodsId);
    if(current && approvedListingStatus(current))return current;
    if(!lookup)return undefined;
    const key=`${runId}:${goodsId}`;
    if(this.submissionLookups.has(key) || this.mutatingCommand)return undefined;
    this.submissionLookups.add(key);
    try {
      const found=await findConfirmedSubmission(goodsId,{
        select:async view=>{
          // Select the view FIRST: a search left by v0.3.0 may show zero
          // rows, so trying to verify its removal before switching can
          // deadlock the lookup. Then clear the search in the new view.
          await selectSubmissionView(view);
          await this.clearSubmissionFilter();
        },
        find:findSubmissionRowAcrossPages,
        status:approvedSubmissionRowStatus
      });
      return found?.row;
    } finally {
      // v0.3.0 never removed this key: subsequent Check result / Retry probes
      // silently stopped traversing pages for the same Goods ID.
      this.submissionLookups.delete(key);
    }
  }

  private async clearSubmissionFilter():Promise<void> {
    const input=productSearchInput();
    if(!input?.value.trim())return;
    const before=pageSignature(),beforeTotal=paginationView().totalRows;
    setTextInput(input,'');
    input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,composed:true}));
    input.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,composed:true}));
    await waitFor(()=>{
      const after=pageSignature(),nowTotal=paginationView().totalRows;
      const table=document.querySelector('table');
      if(input.value.trim() || !after || isBusy(table??document.body))return undefined;
      // Search text disappearing is not proof the filtered table reloaded.
      return (after!==before || nowTotal!==beforeTotal)?true:undefined;
    },{timeoutMs:15_000,stableMs:450,code:'SUBMISSION_FILTER_CLEAR_UNVERIFIED',
      message:'Cannot confirm that Temu cleared the Seller search filter. No Submit will be repeated.'});
  }

  private async checkSubmission(runId: string,goodsId: string,lookup=false): Promise<ContentResult> {
    // A Products fallback must independently verify its freshly loaded row.
    // Stored proof may originate in a different tab; it is valid for ordinary
    // recovery, but cannot stand in for this fallback's current DOM evidence.
    const journal=await readSubmissionJournal(runId,goodsId);
    if(!lookup && journal) {
      const success=findSubmissionSuccessModal();
      if(success) {
        // The work tab is owned by exactly this run/Goods ID. Its durable
        // Submit intent must exist before a popup can be accepted as proof,
        // even if Temu has redirected the editor to /products.html.
        const evidence:SubmissionEvidence={kind:'success-message',text:success.text,
          url:evidenceUrl(),observedAt:new Date().toISOString(),goodsId};
        await this.persistEvidence(runId,journal.commandId,goodsId,evidence,()=>{
          if(success.acknowledge.isConnected && !isDisabled(success.acknowledge))success.acknowledge.click();
        });
        return {ok:true,data:{evidence}};
      }
    }
    const observed=lookup?undefined:this.watchers.get(`${runId}:${goodsId}`)?.evidence;
    if(observed) return {ok:true,data:{evidence:observed}};
    if(!lookup && journal?.evidence) return {ok:true,data:{evidence:journal.evidence}};
    if(lookup && location.pathname==='/products.html') {
      const row=await this.submittedListingRow(runId,goodsId,true);
      const status=row?approvedListingStatus(row):undefined;
      if(status) {
        const evidence: SubmissionEvidence={kind:'listing-status',text:`Goods ID ${goodsId}: ${status}`,url:evidenceUrl(),observedAt:new Date().toISOString(),goodsId};
        await this.persistEvidence(runId,journal?.commandId ?? 'verify-result',goodsId,evidence);
        return {ok:true,data:{evidence}};
      }
    }
    const current=document.querySelector('#publish-form-wrapper');
    const errors=current?visibleValidationErrors(current):[];
    if(errors.length) return {ok:false,error:{code:'SUBMIT_VALIDATION_ERROR',message:'Temu shows validation errors after Submit.',detail:errors.join(' | '),retryable:false,step:'confirm'}};
    // A redirect, closed modal, disappeared row or empty page is not proof.
    return {ok:true,data:{text:'No explicit submission confirmation has been observed.'}};
  }
}

export function validateImagePayload(image: ImagePayload): void {
  if(!image || typeof image.base64!=='string' || !image.base64 || image.base64.length>Math.ceil(MAX_IMAGE_BYTES*4/3)+8 || !Number.isInteger(image.size) || image.size<=0 || image.size>MAX_IMAGE_BYTES) throw new AppError('INVALID_IMAGE_PAYLOAD','The image payload is missing or exceeds the size limit.',undefined,false);
  if(!/^image\/(?:png|jpeg|webp|bmp|avif)$/.test(image.mime) || !/^[a-f\d]{64}$/i.test(image.sha256)) throw new AppError('INVALID_IMAGE_PAYLOAD','The image payload type or fingerprint is invalid.',undefined,false);
  if(!image.name || /[\/\\\x00]/.test(image.name)) throw new AppError('INVALID_IMAGE_NAME','The image filename is invalid.',undefined,false);
}

export function payloadToFile(image: ImagePayload): File {
  let binary: string;
  try {binary=atob(image.base64);} catch {throw new AppError('INVALID_IMAGE_PAYLOAD','The image payload cannot be decoded.',undefined,false);}
  if(binary.length!==image.size) throw new AppError('IMAGE_PAYLOAD_SIZE_MISMATCH','The image payload length does not match the prepared file.',undefined,false);
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return new File([bytes],image.name,{type:image.mime,lastModified:Date.now()});
}

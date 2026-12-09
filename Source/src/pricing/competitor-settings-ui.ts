/** UI only: competitor price assumptions are separate from Cost-based Excel settings. */
import {
  DEFAULT_COMPETITOR_PRICING, COMPETITOR_PRICING_SETTINGS_KEY,
  validateCompetitorPricingSettings, suggestedBaseFromCompetitor,
  estimatedBaseAfterPromotion, estimatedBuyerPriceFromBase
} from './competitor';
import type {CompetitorPricingAssumptions,CompetitorPriceModel} from './competitor';

const $ = <T extends HTMLElement>(id:string):T => document.getElementById(id) as T;
const money=(number:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(number);
let appliedSettings:CompetitorPricingAssumptions={...DEFAULT_COMPETITOR_PRICING};
let hasStoredSettings=false;
let loadFailed=false;
const readNumber=(id:string,label:string):number=>{
  const raw=$<HTMLInputElement>(id).value.trim();
  if(!raw)throw new Error(`Hãy nhập ${label}.`);
  const n=Number(raw);
  if(!Number.isFinite(n))throw new Error(`${label} phải là số hợp lệ.`);
  return n;
};
function renderValues(s:CompetitorPricingAssumptions):void {
  $<HTMLSelectElement>('competitor-model').value=s.model;
  $<HTMLInputElement>('competitor-add-on').value=String(s.estimatedAddOnUsd);
  $<HTMLInputElement>('competitor-target-difference').value=String(s.targetDifferenceUsd);
  $<HTMLInputElement>('competitor-promotion').value=String(s.promotionPercent);
}
function values():CompetitorPricingAssumptions {
  const input={
    model:$<HTMLSelectElement>('competitor-model').value as CompetitorPriceModel,
    estimatedAddOnUsd:readNumber('competitor-add-on','phí Temu cộng thêm dự kiến'),
    targetDifferenceUsd:readNumber('competitor-target-difference','chênh lệch giá mục tiêu'),
    promotionPercent:readNumber('competitor-promotion','promotion của shop mình')
  };
  try{return validateCompetitorPricingSettings(input);}
  catch{throw new Error('Kiểm tra cách tính và thông số: phí từ $0 đến $1,000; chênh lệch từ -$1,000 đến $1,000; promotion từ 0% đến dưới 100%.');}
}
function status(msg:string,error=false):void {
  const el=$<HTMLElement>('competitor-settings-status');
  el.textContent=msg;el.classList.toggle('error-message',error);
}
function sameSettings(a:CompetitorPricingAssumptions,b:CompetitorPricingAssumptions):boolean {
  return a.model===b.model&&a.estimatedAddOnUsd===b.estimatedAddOnUsd
    &&a.targetDifferenceUsd===b.targetDifferenceUsd&&a.promotionPercent===b.promotionPercent;
}
function settingsStatus(s:CompetitorPricingAssumptions,justSaved=false):string {
  if(loadFailed)return 'Chưa đọc được thiết lập đã lưu; đang xem thử thông số trên form. Bấm Lưu để áp dụng vào Thư viện.';
  if(!sameSettings(s,appliedSettings))return 'Chưa lưu thay đổi. Thư viện vẫn dùng thông số đang áp dụng; bấm Lưu & áp dụng vào Thư viện để cập nhật.';
  if(hasStoredSettings)return `${justSaved?'Đã lưu và áp dụng vào Thư viện.':'Đang dùng thiết lập đã lưu.'} Giá Base tự tính dùng thông số này; giá nhập tay giữ nguyên.`;
  return 'Đang dùng mặc định: phí $3, promotion shop mình 15%. Giá Base tự tính trong Thư viện dùng thông số này; giá nhập tay giữ nguyên.';
}
function calculatePreview(justSaved=false):void {
  const result=$<HTMLElement>('competitor-base-preview');
  const afterPromotion=$<HTMLElement>('competitor-after-promotion-preview');
  const display=$<HTMLElement>('competitor-buyer-preview');
  const formula=$<HTMLElement>('competitor-formula-preview');
  const promotionLabel=$<HTMLElement>('competitor-after-promotion-label');
  const mode=$<HTMLSelectElement>('competitor-model').value;
  $<HTMLInputElement>('competitor-promotion').disabled=mode!=='promotion-plus-add-on';
  result.textContent='--';afterPromotion.textContent='--';display.textContent='--';formula.textContent='';
  promotionLabel.textContent=mode==='promotion-plus-add-on'?'2 · Sau promotion · chưa phí':'2 · Không chạy promotion · chưa phí';
  let s:CompetitorPricingAssumptions;
  try{s=values();}
  catch(error){status(`${error instanceof Error?error.message:String(error)} Chưa áp dụng thay đổi vào Thư viện.`,true);return;}
  const configStatus=settingsStatus(s,justSaved);
  try{
    const price=readNumber('competitor-example-price','giá đối thủ hiển thị mẫu');
    const base=suggestedBaseFromCompetitor(price,s);
    if(base===null)throw new Error('Không thể tính mẫu: giá đối thủ phải lớn hơn 0; sau khi trừ phí và chênh lệch, Base phải lớn hơn 0 và không vượt $1,000,000.');
    result.textContent=money(base);
    afterPromotion.textContent=money(estimatedBaseAfterPromotion(base,s)!);
    display.textContent=money(estimatedBuyerPriceFromBase(base,s)!);
    const deduction=s.targetDifferenceUsd===0?'':` − ${s.targetDifferenceUsd<0?`(${money(s.targetDifferenceUsd)})`:money(s.targetDifferenceUsd)}`;
    const beforePromotion=`${money(price)} − ${money(s.estimatedAddOnUsd)}${deduction}`;
    if(s.model==='promotion-plus-add-on'){
      promotionLabel.textContent=`2 · Sau promotion ${s.promotionPercent}% · chưa phí`;
      formula.textContent=`Base = (${beforePromotion}) ÷ (1 − ${s.promotionPercent}%) = ${money(base)} · làm tròn lên.`;
    }else{
      formula.textContent=`Base = ${beforePromotion} = ${money(base)} · làm tròn lên.`;
    }
    status(configStatus,loadFailed);
  }catch(error){status(`${configStatus} ${error instanceof Error?error.message:String(error)}`,true);}
}
export async function initCompetitorPricingSettings():Promise<void> {
  appliedSettings={...DEFAULT_COMPETITOR_PRICING};hasStoredSettings=false;loadFailed=false;
  renderValues(appliedSettings);
  for(const id of ['competitor-model','competitor-add-on','competitor-target-difference','competitor-promotion','competitor-example-price']){
    const el=$<HTMLInputElement|HTMLSelectElement>(id);
    el.addEventListener('input',()=>calculatePreview());
    el.addEventListener('change',()=>calculatePreview());
  }
  $<HTMLButtonElement>('competitor-save').addEventListener('click',()=>{void (async()=>{
    try {
      const config=values();
      await chrome.storage.local.set({[COMPETITOR_PRICING_SETTINGS_KEY]:config});
      appliedSettings={...config};hasStoredSettings=true;loadFailed=false;
      calculatePreview(true);
    }catch(error){status(error instanceof Error?error.message:String(error),true);}
  })();});
  $<HTMLButtonElement>('competitor-reset').addEventListener('click',()=>{
    renderValues({...DEFAULT_COMPETITOR_PRICING});calculatePreview();
  });
  try {
    const stored=await chrome.storage.local.get(COMPETITOR_PRICING_SETTINGS_KEY);
    if(stored[COMPETITOR_PRICING_SETTINGS_KEY]){
      appliedSettings=validateCompetitorPricingSettings(stored[COMPETITOR_PRICING_SETTINGS_KEY]);
      hasStoredSettings=true;renderValues(appliedSettings);
    }
  }catch{loadFailed=true;}
  calculatePreview();
}

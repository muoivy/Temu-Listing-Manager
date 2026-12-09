import {initCompetitorPricingSettings} from './competitor-settings-ui';
import {
  DEFAULT_PRICING_SETTINGS,PRICING_LAST_COST_KEY,PRICING_SETTINGS_KEY,
  calculateTemuPrice,validatePricingSettings
} from './engine';
import type {PricingResult,PricingSettings} from './engine';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const inputKeys=(Object.keys(DEFAULT_PRICING_SETTINGS) as (keyof PricingSettings)[]);
const numberField=(id:string):number=>{
  const value=$<HTMLInputElement>(id).value.trim();
  if(value==='')throw new Error(`Hãy nhập ${id}.`);
  const parsed=Number(value);
  if(!Number.isFinite(parsed))throw new Error(`Giá trị ${id} không hợp lệ.`);
  return parsed;
};
const format=(value:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value);
let currentResult:PricingResult|null=null;
let settingsSaved=true;

function setSettings(config:PricingSettings):void {
  for(const key of inputKeys)$<HTMLInputElement>(key).value=String(config[key]);
}
function getSettings():PricingSettings {
  const entries=inputKeys.map(key=>[key,numberField(key)] as const);
  return validatePricingSettings(Object.fromEntries(entries));
}
function updateStatus(message:string,error=false):void {
  const status=$<HTMLElement>('settings-status');
  status.textContent=message;
  status.classList.toggle('error-message',error);
}
function showResults(result:PricingResult|null,config:PricingSettings|null):void {
  const amounts:Record<string,number|null>={
    'base-price':result?.basePrice??null,
    'promo-price':result?.promotionPrice??null,
    'gap-value':result?.gapBelowMin??null,
    'suggested-min':result?.suggestedMin??null,
    'suggested-max':result?.suggestedMax??null,
    'risk-amount':result?.riskAmount??null,
    'base-cost':result?.baseCost??null,
    'profit-min':result?.minProfit??null,
    'profit-max':result?.maxProfit??null,
    'organic-min':result?.organicMin??null,
    'organic-max':result?.organicMax??null,
    'scenario-b16':result?.scenarios.profitMinRoasMax??null,
    'scenario-b17':result?.scenarios.profitMinRoasMin??null,
    'scenario-b18':result?.scenarios.profitMaxRoasMax??null,
    'scenario-b19':result?.scenarios.profitMaxRoasMin??null,
    'base-detail':result?.basePrice??null,
    'promo-detail':result?.promotionPrice??null,
    'profit-roas-max':result?.profitAtRoasMax??null,
    'profit-roas-min':result?.profitAtRoasMin??null
  };
  for(const [id,value] of Object.entries(amounts)){
    const target=$<HTMLElement>(id);
    target.textContent=value===null?'—':format(value);
    if(id==='profit-roas-max'||id==='profit-roas-min'){
      target.classList.toggle('negative',value!==null&&value<0);
      target.classList.toggle('positive',value!==null&&value>=0);
    }
  }
  const guard=$<HTMLElement>('guardrail-status');
  guard.className='guardrail'+(result?' '+(result.guardrailRaised?'adjusted':'ok'):'');
  guard.textContent=!result?'Giá trị nhập không hợp lệ':result.guardrailRaised
    ? `Đã nâng Base Price để chênh lệch không quá ${format(config!.maxPriceGap)}`
    :`Trong giới hạn ${format(config!.maxPriceGap)}`;
  $<HTMLButtonElement>('copy-base').disabled=!result;
  const warning=$<HTMLElement>('profit-warning');
  warning.textContent=result&&result.profitAtRoasMin<0
    ? 'Cảnh báo: kịch bản ROAS MIN đang ước tính LỖ. Chênh lệch giá tối đa $3 không bảo đảm có lãi, cần xác minh ROAS và chi phí thực tế.'
    : 'Lợi nhuận là ước tính theo ROAS giả định. Chênh lệch giá tối đa $3 không bảo đảm có lãi ở mọi kịch bản.';
  warning.classList.toggle('loss-warning',Boolean(result&&result.profitAtRoasMin<0));
}
function calculate():void {
  try{
    const cost=numberField('cost');
    const cfg=getSettings();
    currentResult=calculateTemuPrice(cost,cfg);
    showResults(currentResult,cfg);
    if(!settingsSaved)updateStatus('Bạn có thay đổi chưa lưu. Nhấn Lưu thiết lập để giữ các giá trị này.');
  }catch(e){
    currentResult=null;
    showResults(null,null);
    updateStatus(e instanceof Error?e.message:String(e),true);
  }
}
async function openDashboard():Promise<void> {
  const url=chrome.runtime.getURL('dashboard.html');
  try{
    const tabs=await chrome.tabs.query({url});
    const existing=tabs.find(tab=>typeof tab.id==='number');
    if(existing?.id){
      await chrome.tabs.update(existing.id,{active:true});
      if(typeof existing.windowId==='number')await chrome.windows.update(existing.windowId,{focused:true});
    }else await chrome.tabs.create({url,active:true});
  }catch{window.location.href='dashboard.html';}
}
async function saveSettings():Promise<void> {
  try {
    const cfg=getSettings();
    const cost=numberField('cost');
    calculateTemuPrice(cost,cfg);
    await chrome.storage.local.set({[PRICING_SETTINGS_KEY]:cfg,[PRICING_LAST_COST_KEY]:cost});
    settingsSaved=true;
    updateStatus('Đã lưu thông số tính giá và giá vốn gần nhất vào Chrome.');
  }catch(e){updateStatus(e instanceof Error?e.message:String(e),true);}
}
function wire():void {
  for(const id of ['cost',...inputKeys]){
    $<HTMLInputElement>(id).addEventListener('input',()=>{settingsSaved=false;calculate();});
  }
  $<HTMLButtonElement>('save-settings').addEventListener('click',()=>{void saveSettings();});
  $<HTMLButtonElement>('reset-defaults').addEventListener('click',()=>{
    setSettings({...DEFAULT_PRICING_SETTINGS});
    settingsSaved=false;
    calculate();
    if(currentResult)updateStatus('Đã khôi phục thông số mặc định trên form. Bấm Lưu thiết lập để lưu.');
  });
  $<HTMLButtonElement>('copy-base').addEventListener('click',()=>{void (async()=>{
    if(!currentResult)return;
    try{
      await navigator.clipboard.writeText(currentResult.basePrice.toFixed(2));
      updateStatus(`Đã sao chép giá Base ${format(currentResult.basePrice)} (không kèm dấu $).`);
    }catch{updateStatus('Không thể sao chép tự động. Hãy chọn và sao chép giá Base trên màn hình.',true);}
  })();});
  $<HTMLButtonElement>('open-dashboard').addEventListener('click',()=>{void openDashboard();});
}
async function main():Promise<void> {
  setSettings({...DEFAULT_PRICING_SETTINGS});
  wire();
  await initCompetitorPricingSettings();
  try{
    const stored=await chrome.storage.local.get([PRICING_SETTINGS_KEY,PRICING_LAST_COST_KEY]);
    if(stored[PRICING_SETTINGS_KEY]){
      try{setSettings(validatePricingSettings(stored[PRICING_SETTINGS_KEY]));}
      catch{updateStatus('Thiết lập tính giá cũ không hợp lệ; đã dùng mặc định.',true);}
    }
    const savedCost=stored[PRICING_LAST_COST_KEY];
    if(typeof savedCost==='number'&&Number.isFinite(savedCost)&&savedCost>0)$<HTMLInputElement>('cost').value=String(savedCost);
    calculate();
    settingsSaved=true;
  }catch{
    calculate();
    updateStatus('Không thể đọc cấu hình đã lưu. Đang sử dụng thông số mặc định.',true);
  }
}
void main();

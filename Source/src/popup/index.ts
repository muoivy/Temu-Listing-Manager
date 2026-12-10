import {extractCurrentTemuProduct} from '../product-capture/extractor';
import {isTemuDetailPage,normalizeProductCapture,type CapturedPageFields} from '../product-capture/model';
import type {DashboardResponse} from '../shared/types';

const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
let tabId:number|undefined,fields:CapturedPageFields|undefined;
function status(text:string,kind:''|'success'|'error'=''):void {
  const node=element<HTMLDivElement>('state');node.className=kind;node.textContent=text;
}
function show(fieldsToShow:CapturedPageFields,url:string):void {
  const normalized=normalizeProductCapture(fieldsToShow,url);
  element<HTMLElement>('preview').hidden=false;
  element<HTMLElement>('product-name').textContent=normalized.title;
  element<HTMLElement>('shop-name').textContent=normalized.shopName;
  element<HTMLElement>('goods-id').textContent=normalized.sourceGoodsId;
  element<HTMLElement>('mall-id').textContent=normalized.mallId;
  element<HTMLElement>('price').textContent=normalized.priceText??'';
  element<HTMLElement>('image-count').textContent=String(normalized.imageUrls?.length??0);
  const image=element<HTMLImageElement>('product-image');image.src=normalized.imageUrl;image.referrerPolicy='no-referrer';
}
async function currentTab():Promise<chrome.tabs.Tab> {
  const tabs=await chrome.tabs.query({active:true,currentWindow:true});
  const active=tabs.find(t=>t.id!==undefined);
  if(!active)throw new Error('Không tìm thấy tab đang mở.');
  return active;
}
async function inspect():Promise<void> {
  try {
    const active=await currentTab();
    if(!active.url || !isTemuDetailPage(active.url))throw new Error('Mở một trang chi tiết sản phẩm trên www.temu.com để Get.');
    tabId=active.id;
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tabId!},world:'MAIN',func:extractCurrentTemuProduct});
    if(!result)throw new Error('Trang Temu chưa tải xong dữ liệu sản phẩm. Hãy reload trang.');
    fields=result as CapturedPageFields;
    show(fields,active.url);
    element<HTMLButtonElement>('get-product').disabled=false;
    status('Sẵn sàng: dữ liệu chỉ gồm ID, Title, Shop, giá và Gallery.');
  }catch(error){status(error instanceof Error?error.message:String(error),'error');}
}
async function capture():Promise<void> {
  const button=element<HTMLButtonElement>('get-product');
  if(!fields||tabId===undefined)return;
  button.disabled=true;
  try {
    // Product tab could navigate after the popup preview. The background validates again.
    const current=await chrome.tabs.get(tabId);
    if(!current.url)throw new Error('Tab đã đóng hoặc không còn đường dẫn sản phẩm.');
    normalizeProductCapture(fields,current.url);
    const response=await chrome.runtime.sendMessage({channel:'top-sales-manager/product-capture',type:'SAVE_CAPTURE',tabId,fields}) as DashboardResponse & {result?:'added'|'updated'};
    if(!response?.ok)throw new Error(response?.error?.message??'Không thể lưu sản phẩm.');
    status(response.result==='updated'?'Đã cập nhật sản phẩm hiện có; giữ nguyên ảnh đã chọn và giá nhập tay.':'Đã lưu sản phẩm mới vào Product Library.','success');
  }catch(error){status(error instanceof Error?error.message:String(error),'error');}
  finally {button.disabled=false;}
}
async function openDashboard():Promise<void> {
  const url=chrome.runtime.getURL('dashboard.html');
  const tabs=await chrome.tabs.query({url});
  const existing=tabs.find(t=>t.id!==undefined);
  if(existing?.id!==undefined){await chrome.tabs.update(existing.id,{active:true});if(existing.windowId!==undefined)await chrome.windows.update(existing.windowId,{focused:true});}
  else await chrome.tabs.create({url});
  window.close();
}
element<HTMLButtonElement>('get-product').addEventListener('click',()=>{void capture();});
element<HTMLButtonElement>('open-dashboard').addEventListener('click',()=>{void openDashboard();});
void inspect();

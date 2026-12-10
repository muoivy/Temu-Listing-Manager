import type {SourceProduct} from '../shared/types';
import {galleryForProduct,selectedGalleryForProduct} from '../database/product-merge';
import {validateImageUrl} from '../assets/paths';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const node=(tag:string,cls?:string,text?:string):HTMLElement=>{
  const value=document.createElement(tag);if(cls)value.className=cls;if(text!==undefined)value.textContent=text;return value;
};
export interface GalleryController {open(product:SourceProduct):void;close():void;}
/** A single reusable editor in Product Library. No separate image DB or listing queue. */
export function attachGalleryManager(save:(key:string,urls:string[],main:string)=>Promise<void>):GalleryController {
  let product:SourceProduct|undefined;
  let all:string[]=[];let selected=new Set<string>();let main='';let saving=false;
  const wrapper=$<HTMLElement>('image-gallery-modal');
  const grid=$<HTMLElement>('image-gallery-grid');
  const info=$<HTMLElement>('image-gallery-info');
  const status=$<HTMLElement>('image-gallery-status');
  const saveButton=$<HTMLButtonElement>('image-gallery-save');
  function update():void {
    grid.replaceChildren();
    if(!product)return;
    for(let index=0;index<all.length;index++){
      const url=all[index]!,included=selected.has(url),isMain=main===url;
      const cell=node('article',`gallery-tile${included?'':' excluded'}${isMain?' main-image':''}`);
      const image=document.createElement('img');image.alt=`Ảnh sản phẩm ${index+1}`;image.loading='lazy';image.referrerPolicy='no-referrer';
      try {image.src=validateImageUrl(url).href;}catch {/* No untrusted protocols. */}
      const head=node('div','gallery-tile-heading');
      head.append(node('span','gallery-index-label',`Ảnh ${index+1}`));
      if(isMain)head.append(node('span','gallery-main-label','Main image'));
      const actions=node('div','gallery-tile-actions');
      const choose=document.createElement('button');choose.type='button';choose.className='gallery-main-button'+(isMain?' current':'');
      choose.textContent=isMain?'Ảnh chính':included?'Chọn ảnh chính':'Đã loại';choose.disabled=saving||!included||isMain;
      choose.title=isMain?'Đây là ảnh chính hiện tại':included?'Đặt ảnh này làm Main image khi listing':'Ảnh này đang bị loại khỏi bộ listing';
      choose.addEventListener('click',()=>{main=url;status.textContent='';update();});
      const include=document.createElement('button');include.type='button';include.className='gallery-icon-button'+(included?' remove':' restore');
      include.innerHTML=included?'&#128465;':'&#8634;';
      include.title=included?'Loại ảnh khỏi bộ Listing (có thể khôi phục)':'Khôi phục ảnh vào bộ Listing';
      include.setAttribute('aria-label',`${included?'Loại':'Khôi phục'} ảnh ${index+1}`);
      include.disabled=saving||(included&&selected.size===1);
      include.addEventListener('click',()=>{
        if(included){selected.delete(url);if(main===url)main=all.find(x=>selected.has(x))??'';}
        else{selected.add(url);if(!main)main=url;}
        status.textContent='';update();
      });
      actions.append(choose,include);cell.append(image,head,actions);grid.append(cell);
    }
    info.textContent=`${selected.size} / ${all.length} ảnh được giữ · ${all.length-selected.size} ảnh đã loại`;
    saveButton.disabled=saving||!main||selected.size===0;
  }
  function close():void {if(saving)return;wrapper.hidden=true;product=undefined;}
  $<HTMLButtonElement>('image-gallery-close').addEventListener('click',close);
  $<HTMLButtonElement>('image-gallery-cancel').addEventListener('click',close);
  $<HTMLButtonElement>('image-gallery-restore').addEventListener('click',()=>{
    selected=new Set(all);if(!selected.has(main))main=all[0]??'';status.textContent='';update();
  });
  saveButton.addEventListener('click',()=>{void (async()=>{
    if(!product||saving)return;
    saving=true;status.textContent='Đang lưu lựa chọn ảnh…';update();
    try{
      const urls=all.filter(url=>selected.has(url));
      await save(product.key,urls,main);
      saving=false;close();
    }catch(error){saving=false;status.textContent=error instanceof Error?error.message:String(error);update();}
  })();});
  wrapper.addEventListener('click',event=>{if(event.target===wrapper)close();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!wrapper.hidden)close();});
  return {open(value:SourceProduct){
    if(saving)return;
    product=value;all=galleryForProduct(value);
    selected=new Set(selectedGalleryForProduct(value));
    main=value.imageSelection?.mainUrl??value.imageUrl;
    if(!selected.has(main))main=all.find(x=>selected.has(x))??'';
    $<HTMLElement>('image-gallery-title').textContent=value.title;
    status.textContent='';wrapper.hidden=false;update();
    $<HTMLButtonElement>('image-gallery-close').focus();
  },close};
}

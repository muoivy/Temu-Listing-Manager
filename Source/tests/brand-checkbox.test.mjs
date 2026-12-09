import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {noBrandCheckbox,clickNoBrandCheckbox}=loadTs(path.join(root,'content/selectors.ts'));

class Element {
  constructor(tag, {text='',attrs={},hidden=false}={}) {
    this.tagName=tag.toUpperCase(); this.localText=text; this.attrs={...attrs};
    this.hiddenTest=hidden; this.children=[]; this.parentElement=null; this.isConnected=true;
    this.ownerDocument=null; this.checked=false; this.disabled=false; this.classList=[];
    this.htmlFor=attrs.for ?? '';
  }
  get textContent(){return this.localText+this.children.map(c=>c.textContent).join('');}
  append(...children){for(const child of children){child.parentElement=this; this.children.push(child);}return this;}
  matches(selector){
    return selector.split(',').some(part=>{
      const p=part.trim();
      if(p==='label'||p==='span'||p==='div'||p==='form')return this.tagName.toLowerCase()===p;
      if(p==='input[type="checkbox"]')return this.tagName==='INPUT'&&this.attrs.type==='checkbox';
      if(p==='[role="checkbox"]')return this.attrs.role==='checkbox';
      if(p==='[data-testid="beast-core-checkbox"]')return this.attrs['data-testid']==='beast-core-checkbox';
      if(p==='[role="checkbox"][aria-checked="true"]')return this.attrs.role==='checkbox'&&this.attrs['aria-checked']==='true';
      if(p==='[data-checked="true"]')return this.attrs['data-checked']==='true';
      if(p==='#publish-form-wrapper')return this.attrs.id==='publish-form-wrapper';
      return false;
    });
  }
  querySelectorAll(selector){
    const descendants=[];const walk=el=>{for(const c of el.children){if(c.matches(selector))descendants.push(c);walk(c);}};
    walk(this);return descendants;
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  closest(selector){for(let el=this;el;el=el.parentElement)if(el.matches(selector))return el;return null;}
  contains(element){for(let cur=element;cur;cur=cur.parentElement)if(cur===this)return true;return false;}
  getClientRects(){return this.hiddenTest ? [] : [{width:100,height:20}];}
  hasAttribute(key){return (key==='hidden' && this.hiddenTest) || this.attrs[key]!==undefined;}
  getAttribute(key){return key==='hidden' && this.hiddenTest ? '' : this.attrs[key]??null;}
  setAttribute(key,val){this.attrs[key]=String(val);}
  scrollIntoView(){}
  click(){
    if(this.tagName==='INPUT')this.checked=!this.checked;
    else if(this.tagName==='LABEL'){
      const input=this.querySelector('input[type="checkbox"]') || (this.htmlFor && this.ownerDocument.getElementById(this.htmlFor));
      if(input)input.click();
    } else if(this.attrs.role==='checkbox'){
      this.attrs['aria-checked']=this.attrs['aria-checked']==='true'?'false':'true';
    }
  }
}
function docWithForm(...children){
  const form=new Element('form',{attrs:{id:'publish-form-wrapper'}}).append(...children);
  const doc={defaultView:{getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1'})},
    querySelectorAll:s=>form.matches(s)?[form,...form.querySelectorAll(s)]:form.querySelectorAll(s),
    getElementById:id=>[form,...form.querySelectorAll('label,span,div,input[type="checkbox"]')].find(el=>el.attrs.id===id)??null};
  function attach(el){el.ownerDocument=doc;for(const child of el.children)attach(child);}attach(form);
  return doc;
}
const text=()=>new Element('span',{text:'This product does not have a brand'});
const input=()=>new Element('input',{attrs:{type:'checkbox'}});

test('locates no-brand under a visible form even WITHOUT #brand and checks its input',()=>{
  const late=new Element('div').append(new Element('label').append(input(), new Element('span',{text:'Fill in later'})));
  const brandInput=input();
  const brand=new Element('div').append(new Element('label',{attrs:{'data-testid':'beast-core-checkbox'}}).append(brandInput,text()));
  const doc=docWithForm(late,brand);
  assert.equal(doc.getElementById('brand'),null);
  const checkbox=noBrandCheckbox(doc);
  assert.equal(checkbox.checked(),false);
  clickNoBrandCheckbox(checkbox);
  assert.equal(checkbox.checked(),true);
  assert.equal(brandInput.checked,true);
  assert.equal(late.querySelector('input[type="checkbox"]').checked,false);
});

test('keeps compatibility with older #brand wrapper',()=>{
  const brandInput=input();
  const doc=docWithForm(new Element('div',{attrs:{id:'brand'}}).append(new Element('label').append(brandInput,text())));
  clickNoBrandCheckbox(noBrandCheckbox(doc));
  assert.equal(brandInput.checked,true);
});

test('finds no-brand text next to a native input when its label is not wrapping the input',()=>{
  const brandInput=input();
  const doc=docWithForm(new Element('div').append(brandInput,new Element('span',{text:'This product does not have a brand'})));
  const found=noBrandCheckbox(doc);
  assert.equal(found.control,brandInput);
  clickNoBrandCheckbox(found);
  assert.equal(found.checked(),true);
});

test('supports role=checkbox without a native input',()=>{
  const role=new Element('div',{attrs:{role:'checkbox','aria-checked':'false'}}).append(text());
  const doc=docWithForm(role);
  const found=noBrandCheckbox(doc);
  assert.equal(found.checked(),false);
  clickNoBrandCheckbox(found);
  assert.equal(found.checked(),true);
});

test('ignores hidden duplicate and refuses TWO visible matching checkboxes',()=>{
  const hidden=new Element('div',{hidden:true}).append(new Element('label').append(input(),text()));
  const visible=new Element('div').append(new Element('label').append(input(),text()));
  assert.equal(noBrandCheckbox(docWithForm(hidden,visible)).control,visible.children[0]);
  assert.throws(()=>noBrandCheckbox(docWithForm(visible,new Element('div').append(new Element('label').append(input(),text())))),/exactly one/);
});

test('never guesses a different checkbox or a brand dropdown when no-brand option is missing',()=>{
  const doc=docWithForm(new Element('div').append(new Element('label').append(input(),new Element('span',{text:'Fill in later'}))),new Element('div').append(new Element('span',{text:'Brand Select'})));
  assert.throws(()=>noBrandCheckbox(doc),e=>e.code==='NO_BRAND_NOT_FOUND');
});

test('follows native label-for association when input is outside label',()=>{
  const other=input(); other.attrs.id='brand-no-label-input';
  const associated=new Element('label',{attrs:{for:'brand-no-label-input'}}).append(text());
  const doc=docWithForm(new Element('div').append(other,associated));
  const found=noBrandCheckbox(doc);
  assert.equal(found.control,associated);
  clickNoBrandCheckbox(found);
  assert.equal(other.checked,true);
});

test('already-checked no-brand remains selected and is not toggled by repeated lookups',()=>{
  const choice=input();choice.checked=true;
  const doc=docWithForm(new Element('div').append(new Element('label').append(choice,text())));
  assert.equal(noBrandCheckbox(doc).checked(),true);
  assert.equal(noBrandCheckbox(doc).checked(),true);
  assert.equal(choice.checked,true);
});

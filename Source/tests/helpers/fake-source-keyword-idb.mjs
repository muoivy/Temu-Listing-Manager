/** Test-only IndexedDB subset for Source Research keyword records. Maintains
 * a sequential readwrite transaction lock to expose lost-update regressions. */
import {strict as assert} from 'node:assert';

function clone(value){return value===undefined?undefined:structuredClone(value);}
class FakeTransaction {
  constructor(db){
    this.db=db;this.oncomplete=null;this.onerror=null;this.onabort=null;this.error=null;
    this.active=0;this.closed=false;this.finishTimer=null;
    this.start=db.tail;
    let release;
    db.tail=new Promise(resolve=>{release=resolve;});
    this.release=release;
  }
  schedule(work){
    if(this.closed)throw new Error('TransactionInactiveError');
    if(this.finishTimer)clearTimeout(this.finishTimer);
    this.active++;
    const req={result:undefined,error:null,onsuccess:null,onerror:null};
    this.start.then(()=>setTimeout(()=>{
      try{req.result=clone(work());req.onsuccess?.();}
      catch(error){this.error=error;req.error=error;req.onerror?.();}
      this.active--;
      if(this.active===0)this.finishTimer=setTimeout(()=>{
        this.closed=true;this.release();
        if(this.error)this.onabort?.();else this.oncomplete?.();
      },0);
    },0));
    return req;
  }
  objectStore(name){
    assert.equal(name,'keywords');
    return {
      get:key=>this.schedule(()=>this.db.rows.get(key)),
      getAll:()=>this.schedule(()=>[...this.db.rows.values()]),
      put:value=>this.schedule(()=>{this.db.rows.set(value.key,clone(value));return value.key;}),
      delete:key=>this.schedule(()=>this.db.rows.delete(key)),
    };
  }
  abort(){this.error=new Error('AbortError');}
}
class FakeDatabase {
  constructor(rows){this.rows=rows;this.tail=Promise.resolve();this.closed=false;this.onversionchange=null;this.onclose=null;this.objectStoreNames={contains:name=>name==='keywords'};}
  createObjectStore(name,{keyPath}){assert.equal(name,'keywords');assert.equal(keyPath,'key');return {};}
  transaction(name){assert.equal(name,'keywords');return new FakeTransaction(this);}
  close(){this.closed=true;this.onclose?.();}
}
export class FakeSourceKeywordIndexedDB {
  constructor(){this.rows=new Map();this.database=new FakeDatabase(this.rows);this.calls=0;}
  open(name,version){
    assert.equal(name,'temu-source-keyword-research-v1');assert.equal(version,1);this.calls++;
    const req={result:this.database,onupgradeneeded:null,onsuccess:null,onerror:null,onblocked:null,error:null};
    setTimeout(()=>{if(this.calls===1)req.onupgradeneeded?.();req.onsuccess?.();},0);
    return req;
  }
}

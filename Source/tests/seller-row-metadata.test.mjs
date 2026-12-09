import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const {recordFromRow,parseVisibleSellerSkuIds,parseVisibleSellerGoodsIds,parseVisibleSellerTitle}=
  loadTs(path.join(root,'src/seller/operations-reader.ts'));

// A minimal table-row DOM fixture: actual Temu textContent often concatenates
// sibling SPANs with NO space between title/Default/Category/Goods/SKU labels.
// This reproduces the missing-title regression without a remote Seller login.
function cell(text){
  return {textContent:text,innerText:text,childNodes:[{nodeType:3,textContent:text}],
    querySelectorAll:()=>[],closest:()=>null};
}
function sellerRow({title,goodsId,skuId,category,status='Incomplete',substatus='Product to be completed',price='$99.00',extraCell=false}){
  const product=cell(`${title}DefaultCategory: ${category}Goods ID: ${goodsId}Contribution Goods: 456789SKU ID: ${skuId}Contribution SKU ID: 999999`);
  const statusCell=cell(`${status} ${substatus} 11/19/2026`);
  const priceCell=cell(price);
  const other=cell('Checkbox');
  const cells=extraCell?[other,cell('unrelated visual column'),product,statusCell,priceCell]:[other,product,statusCell,priceCell];
  return {cells,closest:()=>null,querySelector(selector){
    if(selector==='[class*="statusTagWrapper-"]')return {closest:()=>statusCell};
    if(selector==='[class*="supplyPrice-"]')return {closest:()=>priceCell};
    return null;
  }};
}

test('Incomplete: read full Title, SKU and Category from the cell containing the exact Goods ID, regardless of column offset',()=>{
  const goodsId='610022708846093', skuId='174861003567559', title='L-Shaped Faux Leather Sofa, Deep Seat with Storage, Brown';
  const row=sellerRow({title,goodsId,skuId,category:'Office Desks',extraCell:true,price:'$150.00'});
  const parsed=recordFromRow(row,goodsId,1,0);
  assert.equal(parsed.productTitle,title);
  assert.deepEqual(parsed.skuIds,[skuId]);
  assert.equal(parsed.category,'Office Desks');
  assert.equal(parsed.goodsId,goodsId);
  assert.equal(parsed.basePrice,'$150.00');
  assert.equal(parsed.substatus,'Product to be completed');
});

test('Inactive: same metadata reader works with a different table layout and repeated Goods ID across SKU rows',()=>{
  const goodsId='610525220023592', title='Microwave Ready Meals Variety, Choose 1 of 15 Flavors';
  const variants=['162594576924796','162594576940988','162594576957372'];
  for(const [i,skuId] of variants.entries()){
    const row=sellerRow({title,goodsId,skuId,category:'Packaged Pasta Dinner Dishes',status:'Inactive',substatus:'Out of stock'});
    const parsed=recordFromRow(row,goodsId,1,i);
    assert.equal(parsed.productTitle,title);
    assert.equal(parsed.category,'Packaged Pasta Dinner Dishes');
    assert.deepEqual(parsed.skuIds,[skuId]);
    assert.equal(parsed.status,'Inactive');
  }
});

test('Concatenated Temu text extracts actual Goods and SKU IDs but not Contribution IDs',()=>{
  const text='Soup PackDefaultCategory: Condensed SoupGoods ID: 610022708846093Contribution Goods ID: 55555SKU ID: 174861003567559Contribution SKU ID: 88888';
  assert.deepEqual(parseVisibleSellerGoodsIds(text),['610022708846093']);
  assert.deepEqual(parseVisibleSellerSkuIds(text),['174861003567559']);
  assert.deepEqual(parseVisibleSellerGoodsIds('Contribution Goods ID: 55555'),[]);
  assert.deepEqual(parseVisibleSellerSkuIds('Contribution SKU ID: 88888'),[]);
});

test('Title parser extracts only product name when spans are glued and ignores incomplete metadata-only cells',()=>{
  assert.equal(parseVisibleSellerTitle('Dog Food 12 ozDefaultCategory: Pet FoodGoods ID: 610022708846093SKU ID: 174861003567559'),'Dog Food 12 oz');
  assert.equal(parseVisibleSellerTitle('Chicken Broth 32 oz\nDefault\nCategory: Broths\nGoods ID: 610022708846093'),'Chicken Broth 32 oz');
  assert.equal(parseVisibleSellerTitle('Default\nCategory: Office Desks\nGoods ID: 610022708846093'),'');
  assert.equal(parseVisibleSellerTitle('Goods ID: 610022708846093SKU ID: 174861003567559'),'');
});

test('Metadata for a different Goods ID is never borrowed into the requested Seller target',()=>{
  const row=sellerRow({title:'Product from another Goods ID',goodsId:'610022708846093',skuId:'174861003567559',category:'Office Desks'});
  const mismatch=recordFromRow(row,'610022708846099',1,0);
  assert.equal(mismatch.productTitle,'');
  assert.deepEqual(mismatch.skuIds,[]);
  assert.equal(mismatch.category,'');
});

test('The source keeps one shared Incomplete/Inactive extractor; no new queue or edit actions',async()=>{
  const fs=await import('node:fs/promises');
  const [source,scan]=await Promise.all([
    fs.readFile(path.join(root,'src/seller/operations-reader.ts'),'utf8'),
    fs.readFile(path.join(root,'src/seller/target-scanner.ts'),'utf8')
  ]);
  assert.match(source,/export function recordFromRow\(/);
  assert.match(scan,/display=recordFromRow\(row,goodsId,page,index\)/);
  assert.doesNotMatch(source,/\.dispatchEvent\(|chrome\.tabs\.update|submit\(/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './helper.mjs';
const serviceApi=loadTs(new URL('../src/background/price-update-service.ts',import.meta.url).pathname);
const database=loadTs(new URL('../src/database/indexed-db.ts',import.meta.url).pathname);
const mallApi=loadTs(new URL('../src/background/seller-mall-sync.ts',import.meta.url).pathname);
const {DEFAULT_COMPETITOR_PRICING,COMPETITOR_PRICING_SETTINGS_KEY}=loadTs(new URL('../src/pricing/competitor.ts',import.meta.url).pathname);
const mall='741070853862651',goods='610572464653021',sku='158918084937322',sourceKey='100:200';
const priceItem={id:'price-item',goodsId:goods,skuId:sku,skuIds:[sku],productTitle:'Example product',sourceKey,sourceGoodsId:'200',oldBasePrice:99,newBasePrice:35.12,priceOrigin:'estimated',page:1,status:'ready',reason:'ready',step:'prepare',submitAttempted:false,confirmAttempted:false};
const initialState={status:'Idle',items:[],timing:{stepDelayMs:1,itemDelayMs:1}};
async function fixture(run){
  const oldChrome=globalThis.chrome,oldProducts=database.productsAll,oldHistory=database.listingsForMall,oldVerify=mallApi.requireSellerShopTab;
  const data={settings:{...DEFAULT_COMPETITOR_PRICING},sources:[{key:sourceKey,mallId:'100',sourceGoodsId:'200',price:32.85}],history:[{sellerMallId:mall,targetGoodsId:goods,sourceKey,sourceGoodsId:'200',legacyImported:false}],initial:structuredClone(initialState),starts:[],verifies:[]};
  globalThis.chrome={storage:{local:{async get(key){return key===COMPETITOR_PRICING_SETTINGS_KEY?{[key]:data.settings}:{};},async set(){}}}};
  database.productsAll=async()=>data.sources;database.listingsForMall=async()=>data.history;
  mallApi.requireSellerShopTab=async args=>{data.verifies.push(args);if(data.mallError)throw Error('Mall changed');return args;};
  const service=new serviceApi.PriceUpdateService({snapshot:async()=>data.initial});
  const state={schema:1,revision:1,status:'Ready',plan:{id:'plan-a',inactiveRestrictionsVersion:1,sellerMallId:mall,tabId:3,windowId:1,capturedAt:new Date().toISOString(),settings:{...DEFAULT_COMPETITOR_PRICING},items:[structuredClone(priceItem)]},selectedIds:[],pauseRequested:false,receipts:[],updatedAt:new Date().toISOString()};
  service.engine.snapshot=async()=>structuredClone(state);
  service.engine.start=async(...args)=>{data.starts.push(args);return structuredClone(state);};
  try{await run({service,data,state});}finally{globalThis.chrome=oldChrome;database.productsAll=oldProducts;database.listingsForMall=oldHistory;mallApi.requireSellerShopTab=oldVerify;}
}
test('Price start validates the current source Base and exact Mall mapping before starting the frozen plan',()=>fixture(async({service,data})=>{
  await service.start('plan-a',['price-item']);
  assert.deepEqual(data.starts,[['plan-a',['price-item']]]);
  assert.deepEqual(data.verifies,[{tabId:3,windowId:1,sellerMallId:mall}]);
}));
test('A changed manual Base, missing source or changed pricing config cannot send the stale preview',()=>fixture(async({service,data})=>{
  data.sources[0].pricing={manualBasePrice:36};
  await assert.rejects(service.start('plan-a',['price-item']),/Giá Base đề xuất đã thay đổi/);
  data.sources=[];
  await assert.rejects(service.start('plan-a',['price-item']),/thiếu dữ liệu/);
  data.sources=[{key:sourceKey,mallId:'100',sourceGoodsId:'200',price:32.85}];
  data.settings.promotionPercent=20;
  await assert.rejects(service.start('plan-a',['price-item']),/Thiết lập giá đã thay đổi/);
  assert.equal(data.starts.length,0);
}));
test('Wrong Mall history and active Initial Listing prevent starting price mutation',()=>fixture(async({service,data})=>{
  data.history[0].sellerMallId='999';
  await assert.rejects(service.start('plan-a',['price-item']),/Liên kết nguồn/);
  data.history[0].sellerMallId=mall;data.initial.status='Running';
  await assert.rejects(service.start('plan-a',['price-item']),/Chỉnh sửa sản phẩm/);
  data.initial.status='Idle';data.mallError=true;
  await assert.rejects(service.start('plan-a',['price-item']),/Mall changed/);
  assert.equal(data.starts.length,0);
}));
test('Paused price checkpoint blocks other Seller navigation; completed work releases it',()=>fixture(async({service,state})=>{
  state.status='Paused';
  await assert.rejects(service.assertOtherOperationAllowed(),/Hàng đợi giá/);
  state.status='Completed';
  await service.assertOtherOperationAllowed();
}));

test('Price start refuses a saved plan from before the shared Inactive restriction check',()=>fixture(async({service,data,state})=>{
  delete state.plan.inactiveRestrictionsVersion;
  await assert.rejects(service.start('plan-a',['price-item']),error=>error.code==='PRICE_INACTIVE_RESCAN_REQUIRED');
  assert.equal(data.starts.length,0);
}));

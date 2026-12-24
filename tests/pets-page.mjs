import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {RULES} from '../deploy/pet-game/pets.js';
// /pets against a mocked API. Set PETS_SHOTS to a folder to keep screenshots.
const root=new URL('../',import.meta.url).pathname;
async function server(){const s=createServer(async(req,res)=>{try{let p=new URL(req.url,'http://local').pathname;if(p.endsWith('/'))p+='index.html';const f=resolve(root,'.'+p);if(!f.startsWith(root))throw Error();const b=await readFile(f);res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.png')?'image/png':'text/html');res.end(b);}catch{res.writeHead(404);res.end();}});await new Promise(r=>s.listen(0,'127.0.0.1',r));return s;}
// A room like one a player would build: plank floor, two brick walls, a window, a bed and a flower.
const PALETTE=[{n:'oak_planks',c:'#aa8a55',h:1},{n:'bricks',c:'#9b5a4a',h:1},{n:'glass',c:'#cfe8ff',h:1},{n:'barrel',c:'#8a6a3c',h:1},{n:'red_carpet',c:'#b02e26',h:0.0625},{n:'poppy',c:'#d9362b',h:0.5,s:1},{n:'oak_fence',c:'#aa8a55',h:1,s:1}];
function room(){const cells=[];for(let y=0;y<7;y++)for(let z=0;z<9;z++)for(let x=0;x<9;x++){let c=0;if(y===0)c=1;else if((x===0||z===0)&&y<=3)c=y===2&&(x===4||z===4)?3:2;else if(y===1){if(x===4&&z===4)c=4;else if(x>=5&&x<=6&&z===2)c=5;else if(x===2&&z===6)c=6;else if(x===7&&z===6)c=7;}cells.push(c);}return {palette:PALETTE,cells};}
const rules={species:RULES.species,shop:RULES.shop,coinsPerDiamond:100,dailyCoins:10,adultAfterCareDays:7};
const happy=()=>({status:'ok',serverOnline:true,rules,coins:240,home:{world:'world',x:0,y:64,z:0},away:null,room:room(),command:null,
 barrel:[{id:'carrot',count:12},{id:'diamond',count:3},{id:'shop:ball',count:1},{id:'shop:collar',count:1}],
 pet:{id:'p1',name:'Clover',species:'rabbit',personality:'curious',accessory:'collar',adult:true,careDays:9,stats:{hunger:62,hygiene:24,happiness:80,energy:90}}});
async function launch(){const s=await server(),browser=await chromium.launch();return {browser,origin:`http://127.0.0.1:${s.address().port}`,done:async()=>{await browser.close();s.close();}};}
async function open(browser,origin,me,{signed=true,width=1440,scheme='light',calls=[],species}={}){
 const context=await browser.newContext({viewport:{width,height:900},colorScheme:scheme,reducedMotion:'reduce'});
 if(signed)await context.addInitScript(()=>{localStorage.setItem('destin-who',JSON.stringify({name:'Carter',email:'test@example.com'}));localStorage.setItem('family-session',JSON.stringify({name:'Carter',token:'t'}));});
 const state=typeof me==='function'?me():me;if(species&&state.pet)state.pet.species=species;
 await context.route('https://fam-api.xgold.tech/**',route=>{
  const p=new URL(route.request().url()).pathname.replace('/family',''),body=route.request().postDataJSON?.();
  if(p==='/users')return route.fulfill({json:{users:[{id:'c',name:'Carter',registered:true}]}});
  if(p.startsWith('/pets/')){
   if(state===null)return route.fulfill({status:404,body:'Route not found'});
   if(p==='/pets/me')return route.fulfill({json:state});
   calls.push([p,body]);
   if(p==='/pets/care'){if(body.action==='bathe')state.pet.stats.hygiene=100;return route.fulfill({json:{message:'Clover is squeaky clean.',coins:10,state}});}
   if(p==='/pets/adopt'){Object.assign(state,happy(),{home:null,room:null,barrel:[],coins:0});state.pet.name=body.name;return route.fulfill({status:201,json:state});}
   return route.fulfill({status:202,json:{state}});
  }
  return route.fulfill({status:404,json:{error:'Not mocked'}});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/pets/');
 return {page,errors,calls,context};
}
const shot=async(page,name)=>{if(process.env.PETS_SHOTS){await page.waitForTimeout(300);await page.screenshot({path:`${process.env.PETS_SHOTS}/${name}.png`,fullPage:true});}};

test('signed out, not installed, closed and unlinked each say what to do',async()=>{
 const {browser,origin,done}=await launch();
 try{
  for(const [me,signed,title] of [[happy,false,'Meet your pet.'],[null,true,'Coming soon.'],[{status:'closed',rules},true,'Coming soon.'],[{status:'unlinked',rules},true,'Link Minecraft first.']]){
   const {page,errors,context}=await open(browser,origin,me,{signed});
   await page.locator('#gate-title',{hasText:title}).waitFor();assert.equal(await page.locator('#game').isVisible(),false);assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await done();}
});
test('adopting sends the choice and then asks for a room',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,calls,errors}=await open(browser,origin,{status:'new',rules,serverOnline:true});
  await page.locator('#adopt').waitFor();await shot(page,'adopt');
  await page.getByText('Fox',{exact:true}).click();await page.fill('#pet-name','Maple');await page.click('#adopt button[type=submit]');
  await page.locator('#stage-note',{hasText:'/pet claim'}).waitFor();
  assert.deepEqual(calls[0],['/pets/adopt',{species:'fox',name:'Maple'}]);assert.deepEqual(errors,[]);
 }finally{await done();}
});
test('feed, bathe, shop, trade and tabs',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,calls,errors}=await open(browser,origin,happy);
  await page.locator('#title',{hasText:'Clover.'}).waitFor();
  await page.locator('#foods .item',{hasText:'Carrot'}).click();
  await page.click('#bathe');for(let i=0;i<4;i++)await page.click('#scrub');await shot(page,'bath');await page.click('#scrub');
  await page.locator('#message',{hasText:'squeaky clean'}).waitFor();
  await page.click('#tab-shop');await page.locator('#coins',{hasText:'240'}).waitFor();
  assert.equal(await page.locator('#shop .item',{hasText:'Pet bed'}).isDisabled(),false);
  await page.locator('#shop .item',{hasText:'Red collar'}).click();
  await page.fill('#diamonds','2');await page.click('#trade button');
  await page.waitForTimeout(200);
  assert.deepEqual(calls.map(c=>c[0]),['/pets/feed','/pets/care','/pets/wear','/pets/trade']);
  assert.deepEqual(calls[3][1],{diamonds:2});assert.deepEqual(calls[2][1],{item:null});
  await page.locator('#tab-shop').press('ArrowLeft');assert.equal(await page.locator('#panel-walk').isVisible(),true);
  await page.click('#walk');await page.locator('#walk-text',{hasText:'Strolling with Clover'}).waitFor();await shot(page,'walk');
  assert.deepEqual(errors,[]);
 }finally{await done();}
});
test('the room draws, fits every width in light and dark, and a runaway leaves it empty',async()=>{
 const {browser,origin,done}=await launch();
 try{
  for(const [width,scheme,species] of [[375,'light','rabbit'],[768,'dark','cat'],[1440,'light','wolf'],[1440,'dark','fox'],[768,'light','parrot']]){
   const {page,errors,context}=await open(browser,origin,happy,{width,scheme,species});
   await page.locator('#stats .meter').first().waitFor();await page.waitForTimeout(200);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll at '+width);
   const colors=await page.evaluate(()=>{const c=document.getElementById('stage'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,s=new Set();for(let i=0;i<d.length;i+=997*4)if(d[i+3])s.add(d[i]+','+d[i+1]+','+d[i+2]);return s.size;});
   assert.ok(colors>6,'the room is drawn');
   for(const b of await page.locator('main button:visible').all())assert.ok((await b.boundingBox()).height>=43.5,'tap target');
   await shot(page,`${species}-${width}-${scheme}`);assert.deepEqual(errors,[]);await context.close();
  }
  const {page}=await open(browser,origin,()=>({...happy(),away:{world:'world',x:125,z:-200}}));
  await page.locator('#stage-note',{hasText:'ran away'}).waitFor();assert.equal(await page.locator('#bathe').isDisabled(),true);
 }finally{await done();}
});

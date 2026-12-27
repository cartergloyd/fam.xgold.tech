import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {clean2048,replay2048} from '../deploy/pet-game/pets.js';
// /pets/2048 against a mocked save API. Set PETS_SHOTS to a folder to keep screenshots.
const root=new URL('../',import.meta.url).pathname;
async function server(){const s=createServer(async(req,res)=>{try{let p=new URL(req.url,'http://local').pathname;if(p.endsWith('/'))p+='index.html';const f=resolve(root,'.'+p);if(!f.startsWith(root))throw Error();const b=await readFile(f);res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.png')?'image/png':'text/html');res.end(b);}catch{res.writeHead(404);res.end();}});await new Promise(r=>s.listen(0,'127.0.0.1',r));return s;}
const board=(values,extra={})=>({grid:{size:4,cells:[0,1,2,3].map(x=>[0,1,2,3].map(y=>values(x,y)?{position:{x,y},value:values(x,y)}:null))},score:0,over:false,won:false,keepPlaying:false,...extra});
async function open(browser,origin,{remote,width=1440,scheme='light',signed=true,posts=[],claims=[]}={}){
 const context=await browser.newContext({viewport:{width,height:900},colorScheme:scheme,reducedMotion:'reduce',hasTouch:width<700});
 if(signed)await context.addInitScript(()=>{localStorage.setItem('destin-who',JSON.stringify({name:'Carter',email:'test@example.com'}));localStorage.setItem('family-session',JSON.stringify({name:'Carter',token:'t'}));});
 await context.route('https://fam-api.xgold.tech/**',route=>{
  const p=new URL(route.request().url()).pathname.replace('/family','');
  if(p==='/users')return route.fulfill({json:{users:[{id:'c',name:'Carter',registered:true}]}});
  if(p==='/pets/game/2048/finish'){claims.push(route.request().postDataJSON());return route.fulfill({json:{coins:7,paid:1,limit:3}});}
  if(p!=='/pets/game/2048'||remote===undefined)return route.fulfill({status:404,json:{error:'Not mocked'}});
  if(route.request().method()==='POST'){const body=route.request().postDataJSON();posts.push(body);remote=body;}
  return route.fulfill({json:remote});
 });
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/pets/2048/');await page.locator('.tile').first().waitFor();
 return {page,errors,posts,context};
}
const names=page=>page.locator('.tile small').allTextContents();
const shot=async(page,name)=>{if(process.env.PETS_SHOTS){await page.waitForTimeout(300);await page.screenshot({path:`${process.env.PETS_SHOTS}/${name}.png`,fullPage:true});}};

test('the server accepts the game’s own boards and nothing odd',()=>{
 const good=board((x,y)=>x===y?4:0);assert.deepEqual(clean2048(good),good);assert.equal(clean2048(null),null);
 for(const bad of [{},board(()=>3),{...good,score:-1},{...good,over:'no'}])assert.equal(clean2048(bad),undefined);
});
test('account save loads, keys and swipes craft, and the result is saved',async()=>{
 const s=await server(),browser=await chromium.launch(),origin=`http://127.0.0.1:${s.address().port}`;
 try{
  const sticks=board((x,y)=>y===0&&x<2?2:0);
  const {page,errors,posts,context}=await open(browser,origin,{remote:{best:500,state:sticks,at:1000}});
  await page.getByText('Saved to your account.').waitFor();
  assert.deepEqual(await names(page),['Stick','Stick']);assert.equal(await page.locator('#best').textContent(),'500');
  await page.keyboard.press('ArrowLeft');
  await page.locator('.tile small',{hasText:'Planks'}).first().waitFor();assert.equal(await page.locator('#score').textContent(),'4');
  await page.waitForFunction(()=>document.getElementById('save').textContent==='Saved to your account.');
  assert.equal(posts.at(-1).state.score,4);assert.ok(posts.at(-1).at>1000);assert.ok(clean2048(posts.at(-1).state));
  await page.reload();await page.locator('.tile small',{hasText:'Planks'}).first().waitFor();
  await shot(page,'2048-desktop');assert.deepEqual(errors,[]);await context.close();

  // Win, keep going, then a dead board; swipe on a phone in dark mode.
  const nearly=board((x,y)=>y===0&&x<2?1024:0);
  const v=await open(browser,origin,{remote:{best:0,state:nearly,at:5},width:375,scheme:'dark'});
  await v.page.getByText('Saved to your account.').waitFor();
  const box=await v.page.locator('#board').boundingBox(),y=box.y+box.height/2;
  await v.page.mouse.move(box.x+box.width*.8,y);await v.page.mouse.down();await v.page.mouse.move(box.x+box.width*.2,y);await v.page.mouse.up();
  await v.page.locator('#over-title',{hasText:'Diamond.'}).waitFor();await shot(v.page,'2048-win');
  await v.page.locator('#keep').click();assert.equal(await v.page.locator('#over').isVisible(),false);
  assert.ok(await v.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await v.page.locator('#new').click();assert.equal((await names(v.page)).length,2);assert.equal(await v.page.locator('#score').textContent(),'0');
  await shot(v.page,'2048-phone');assert.deepEqual(v.errors,[]);await v.context.close();

  // Every item draws, and names fit their tiles on a phone.
  const all=board((x,y)=>2**Math.min(13,x+y*4+1),{over:true});
  const w=await open(browser,origin,{remote:{best:0,state:all,at:5},width:375});
  await w.page.locator('#over-title',{hasText:'No moves left.'}).waitFor();
  assert.ok(await w.page.locator('.tile').evaluateAll(t=>t.every(n=>n.scrollWidth<=n.clientWidth&&n.scrollHeight<=n.clientHeight)));
  await w.page.evaluate(()=>document.getElementById('over').hidden=true);await shot(w.page,'2048-all');await w.context.close();
 }finally{await browser.close();s.close();}
});
test('the classic skin drops the items, keeps the same board, and is remembered',async()=>{
 const s=await server(),browser=await chromium.launch(),origin=`http://127.0.0.1:${s.address().port}`;
 try{
  const all=board((x,y)=>2**Math.min(17,x+y*4+2));
  for(const width of [375,1440]){
   const {page,errors,context}=await open(browser,origin,{remote:{best:0,state:all,at:5},width});
   await page.getByText('Saved to your account.').waitFor();
   await page.getByRole('button',{name:'Classic'}).click();
   await page.locator('.board.classic .tile b',{hasText:'65536'}).waitFor();
   assert.equal(await page.locator('.tile img').count(),0);assert.equal(await page.locator('#ladder').isVisible(),false);assert.equal(await page.title(),'2048');
   assert.ok(await page.locator('.tile').evaluateAll(t=>t.every(n=>n.scrollWidth<=n.clientWidth&&n.scrollHeight<=n.clientHeight)));
   await shot(page,'2048-classic-'+width);
   await page.reload();await page.locator('.board.classic .tile').first().waitFor();
   await page.getByRole('button',{name:'Minecraft'}).click();await page.locator('.tile img').first().waitFor();
   assert.equal(await page.locator('#ladder').isVisible(),true);assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await browser.close();s.close();}
});
test('a game played in the page replays to the same board on the server, and is claimed once',async()=>{
 const s=await server(),browser=await chromium.launch(),origin=`http://127.0.0.1:${s.address().port}`;
 try{
  const claims=[],{page,errors,context}=await open(browser,origin,{remote:{best:0,state:null,at:0},claims});
  await page.getByText('Saved to your account.').waitFor();
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('craft2048:Carter')).state);
  for(let i=0;i<60;i++)await page.keyboard.press(['ArrowLeft','ArrowUp','ArrowRight','ArrowUp','ArrowLeft','ArrowDown'][(i*7+(i>>3))%6]);
  const state=await saved(),game=replay2048(state.run.seed,state.run.moves);
  assert.ok(state.run.moves.length>20);assert.equal(game.score,state.score);
  assert.deepEqual(game.cells,state.grid.cells.map(c=>c.map(t=>t?t.value:0)));assert.deepEqual(clean2048(state),state);
  await page.reload();await page.locator('.tile').first().waitFor();await page.getByText('Saved to your account.').waitFor();
  assert.deepEqual((await saved()).run,state.run);
  await page.locator('#new').click();
  await page.getByText('+7 coins. 1 of 3 paid games today.').waitFor();
  assert.deepEqual(claims,[state.run]);assert.notEqual((await saved()).run.seed,state.run.seed);
  assert.deepEqual(errors,[]);await context.close();
 }finally{await browser.close();s.close();}
});
test('signed out, or against a server without saves, the game still plays and stays on the device',async()=>{
 const s=await server(),browser=await chromium.launch(),origin=`http://127.0.0.1:${s.address().port}`;
 try{
  for(const [signed,text] of [[false,'Saved on this device.'],[true,'Saved on this device. Your account will catch up.']]){
   const {page,errors,context}=await open(browser,origin,{signed});
   await page.locator('#save',{hasText:text}).waitFor();
   const before=await page.evaluate(()=>document.getElementById('said').textContent);
   for(const key of ['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'])await page.keyboard.press(key);
   await page.waitForFunction(b=>document.getElementById('said').textContent!==b,before);
   // Merged tiles stay drawn under the new one, so compare the board's description rather than the tiles.
   const said=()=>page.evaluate(()=>document.getElementById('said').textContent),moved=await said();await page.reload();await page.locator('.tile').first().waitFor();assert.equal(await said(),moved);
   assert.equal(await page.locator('#signin').isVisible(),!signed);assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await browser.close();s.close();}
});

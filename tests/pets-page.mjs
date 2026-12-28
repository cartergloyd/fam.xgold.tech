import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {RULES,shopFor} from '../deploy/pet-game/pets.js';
// /pets against a mocked API. Set PETS_SHOTS to a folder to keep screenshots.
const root=new URL('../',import.meta.url).pathname;
async function server(){const s=createServer(async(req,res)=>{try{let p=new URL(req.url,'http://local').pathname;if(p.endsWith('/'))p+='index.html';const f=resolve(root,'.'+p);if(!f.startsWith(root))throw Error();const b=await readFile(f);res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.png')?'image/png':'text/html');res.end(b);}catch{res.writeHead(404);res.end();}});await new Promise(r=>s.listen(0,'127.0.0.1',r));return s;}
// A room like one a player would build: plank floor, two brick walls, a window, a bed and a flower.
const PALETTE=[{n:'oak_planks',c:'#aa8a55',h:1},{n:'bricks',c:'#9b5a4a',h:1},{n:'glass',c:'#cfe8ff',h:1},{n:'barrel',c:'#8a6a3c',h:1},{n:'red_carpet',c:'#b02e26',h:0.0625},{n:'poppy',c:'#d9362b',h:0.5,s:1},{n:'oak_fence',c:'#aa8a55',h:1,s:1}];
function room(){const cells=[];for(let y=0;y<6;y++)for(let z=0;z<9;z++)for(let x=0;x<9;x++){let c=0;if(y===0)c=1;else if((x===0||z===0)&&y<=3)c=y===2&&(x===4||z===4)?3:2;else if(y===1){if(x===4&&z===4)c=4;else if(x>=5&&x<=6&&z===2)c=5;else if(x===2&&z===6)c=6;else if(x===7&&z===6)c=7;}cells.push(c);}return {palette:PALETTE,cells};}
const rules={species:RULES.species,shop:shopFor('rabbit'),coinsPerDiamond:100,dailyCoins:10,adultAfterCareDays:7};
const happy=()=>({status:'ok',serverOnline:true,rules,coins:240,home:{world:'world',x:0,y:64,z:0},away:null,room:room(),command:null,
 wearables:{'shop:collar':['neck']},barrel:[{id:'carrot',count:12},{id:'diamond',count:3},{id:'shop:ball',count:1},{id:'shop:collar',count:1},{id:'shop:brush',count:1}],
 pet:{id:'p1',name:'Clover',species:'rabbit',personality:'curious',outfit:{neck:'collar'},wearing:{neck:'shop:collar'},wardrobe:[],adult:true,careDays:9,stats:{hunger:62,hygiene:24,happiness:80,energy:90}}});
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
test('no barrel gives instructions; a placed barrel shows the empty space',async()=>{
 const {browser,origin,done}=await launch();
 try{
  let v=await open(browser,origin,{status:'new',rules,serverOnline:true});
  await v.page.locator('#setup',{hasText:'!pet'}).waitFor();assert.match(await v.page.locator('#animals').textContent(),/armadillo/);assert.equal(await v.page.locator('#game').isVisible(),false);await shot(v.page,'setup');await v.context.close();
  v=await open(browser,origin,{status:'waiting',rules,serverOnline:true,home:{world:'world',x:0,y:64,z:0},room:room(),barrel:[]});
  await v.page.locator('#title',{hasText:'Your space is ready.'}).waitFor();assert.equal(await v.page.locator('#care').isVisible(),false);assert.equal(await v.page.locator('#setup').isVisible(),false);await shot(v.page,'waiting');assert.deepEqual(v.errors,[]);
 }finally{await done();}
});
test('every animal and its variants draw',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,errors}=await open(browser,origin,happy);await page.locator('#hud .meter').first().waitFor();
  const variants={rabbit:'white',cat:'siamese',wolf:'black',fox:'snow',parrot:'blue',horse:'black:none',frog:'cold',camel:null,llama:'brown',turtle:null,armadillo:null};
  await page.evaluate(v=>{const c=document.createElement('canvas');c.id='zoo';c.style.cssText='position:fixed;inset:0;width:1200px;height:600px;z-index:99;background:#000';document.body.append(c);
   const tiles=document.createElement('canvas');tiles.width=1200;tiles.height=600;const t=tiles.getContext('2d');
   Object.entries(v).forEach(([species,variant],i)=>{const small=document.createElement('canvas');small.style.cssText='position:fixed;width:200px;height:300px';document.body.append(small);
    window.petDraw.render(small,{room:{palette:[{n:'oak_planks',c:'#8a7350',h:1}],cells:Array.from({length:486},(_,j)=>{const x=j%9,z=Math.floor(j/9)%9;return j<81&&x>=3&&x<=5&&z>=3&&z<=5?1:0;})},turns:0,pet:{species,variant,outfit:{head:'hat'},scale:2.6,x:4.5,z:4.5,y:1,facing:0}});
    t.drawImage(small,(i%6)*200,Math.floor(i/6)*300,200,300);small.remove();});
   c.width=1200;c.height=600;c.getContext('2d').drawImage(tiles,0,0);},variants);
  if(process.env.PETS_SHOTS)await page.locator('#zoo').screenshot({path:`${process.env.PETS_SHOTS}/zoo.png`});
  assert.deepEqual(errors,[]);
 }finally{await done();}
});
const go=async(page,tab)=>{await page.click('#menu-button');await page.click(tab);};
// Drags an inventory item to a point inside the room.
async function dragTo(page,item,where,{wiggle=0}={}){
 await page.locator('#stage').evaluate(e=>e.scrollIntoView({block:'start'}));await page.waitForTimeout(150);
 const from=await page.locator(`#items [data-item="${item}"]`).boundingBox(),box=await page.locator('#stage').boundingBox();
 const at=await page.evaluate(w=>{const v=document.getElementById('stage').view;
  if(w==='pet')return window.lastPet;return {x:v.ox+w[0]*v.scale,y:v.oy+w[1]*v.scale};},where);
 await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();
 await page.mouse.move(box.x+at.x,box.y+at.y,{steps:6});
 for(let i=0;i<wiggle;i++)await page.mouse.move(box.x+at.x+(i%2?40:-40),box.y+at.y,{steps:4});
 await page.mouse.up();await page.waitForTimeout(150);
}
// Remembers where the pet was last drawn, so a test can drop things on it.
const spy=page=>page.evaluate(()=>{const render=window.petDraw.render;window.petDraw.render=(c,s)=>{const at=render(c,s);if(c.id==='stage')window.lastPet=at;return at;};});
test('drag food, water, a brush and furniture from the inventory; buy and trade',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,calls,errors}=await open(browser,origin,()=>{const s=happy();s.pet={...s.pet,friendship:10,trust:30,tricks:[],toDiscover:9,favorites:{},relations:[],collection:[],milestones:[]};s.barrel.push({id:'shop:lamp',count:1});s.wearables={'shop:collar':['neck']};s.pet.wearing={};return s;});
  await page.locator('#title',{hasText:'Clover'}).waitFor();await spy(page);await page.waitForTimeout(200);
  await dragTo(page,'carrot','pet');
  await dragTo(page,'water','pet');
  await dragTo(page,'shop:ball','pet');
  await dragTo(page,'shop:lamp',[0,3.5]);
  await dragTo(page,'water',[-6,0]); // dropped nowhere near: nothing happens
  await dragTo(page,'shop:brush','pet',{wiggle:14});await shot(page,'brushed');
  const sent=()=>calls.map(c=>[c[0],c[1].food||c[1].action||c[1].item]);
  assert.deepEqual(sent(),[['/pets/feed','carrot'],['/pets/care','water'],['/pets/care','play'],['/pets/place','lamp'],['/pets/care','bathe']]);
  assert.deepEqual([calls[3][1].x,calls[3][1].z],[4,4]);
  await go(page,'#tab-shop');await page.locator('#shop .item',{hasText:'Carrot'}).click();await page.waitForTimeout(100);
  await page.fill('#diamonds','2');await page.click('#trade button');await page.waitForTimeout(200);
  assert.deepEqual(sent().slice(5),[['/pets/buy','food:carrot'],['/pets/trade',undefined]]);
  assert.deepEqual(errors,[]);
 }finally{await done();}
});
test('without dragging: tap an item, then use it',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,calls,errors}=await open(browser,origin,happy);await page.locator('#items .slot').first().waitFor();
  await page.locator('#items [data-item="carrot"]').press('Enter');await page.locator('#use button',{hasText:'Feed'}).click();await page.waitForTimeout(100);
  await page.click('#items [data-item="shop:collar"]');await page.locator('#use button',{hasText:'Put on or take off'}).click();await page.waitForTimeout(100);
  await page.click('#items [data-item="shop:brush"]');for(let i=0;i<4;i++){await page.locator('#use button',{hasText:'Scrub'}).click();await page.waitForTimeout(30);}await page.waitForTimeout(150);
  assert.deepEqual(calls.map(c=>c[0]),['/pets/feed','/pets/wear','/pets/care']);
  await go(page,'#tab-walk');await page.click('#walk');await page.locator('#message',{hasText:'Strolling with Clover'}).waitFor();await shot(page,'walk');
  assert.deepEqual(errors,[]);
 }finally{await done();}
});
test('the room draws, fits every width in light and dark, and a runaway leaves it empty',async()=>{
 const {browser,origin,done}=await launch();
 try{
  for(const [width,scheme,species] of [[375,'light','rabbit'],[768,'dark','cat'],[1440,'light','wolf'],[1440,'dark','fox'],[768,'light','parrot']]){
   const {page,errors,context}=await open(browser,origin,happy,{width,scheme,species});
   await page.locator('#hud .meter').first().waitFor();await page.waitForTimeout(700);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.documentElement.scrollHeight<=innerHeight),'the page does not scroll at '+width);
   const colors=await page.evaluate(()=>{const c=document.getElementById('stage'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,s=new Set();for(let i=0;i<d.length;i+=997*4)if(d[i+3])s.add(d[i]+','+d[i+1]+','+d[i+2]);return s.size;});
   assert.ok(colors>6,'the room is drawn');
   for(const b of await page.locator('main button:visible, main nav a:visible, main select:visible').all())assert.ok((await b.boundingBox()).height>=43.5,'tap target');
   await shot(page,`${species}-${width}-${scheme}`);assert.deepEqual(errors,[]);await context.close();
  }
  {
   const {page,errors}=await open(browser,origin,happy);await page.locator('#hud .meter').first().waitFor();await page.waitForTimeout(200);
   const painted=()=>page.evaluate(()=>{const c=document.getElementById('stage');return c.toDataURL();});
   const before=await painted();await page.click('#menu-button');await page.locator('#ceiling').fill('1');await page.waitForTimeout(300);assert.notEqual(await painted(),before,'lowering the ceiling redraws');await shot(page,'ceiling');assert.deepEqual(errors,[]);
  }
  const {page,calls}=await open(browser,origin,()=>({...happy(),away:{world:'world',x:125,z:-200}}),{width:375});
  await page.locator('#title',{hasText:'Clover ran away!'}).waitFor();assert.equal(await page.locator('#game').isVisible(),false);
  assert.match(await page.locator('#runaway').textContent(),/more than 7 days.*x 125, z -200, about 225 blocks northeast of their home.*right-click/s);
  await shot(page,'runaway');await page.click('#runaway-buy');await page.waitForTimeout(150);
  assert.deepEqual(calls[0],['/pets/buy',{item:'food:carrot'}]);
 }finally{await done();}
});
const full=(doing)=>{const s=happy();s.pet={...s.pet,stats:{...s.pet.stats,thirst:80,exercise:40,social:55},nature:{primary:'shy',secondary:'curious'},feeling:'content',friendship:41,trust:33,usualFood:'carrot',
  milestones:[{day:'2027-01-01',text:'came to live with you'}],tricks:[{id:'spin',label:'Spin',proficiency:85,mastered:true},{id:'sit',label:'Sit',proficiency:10,mastered:false}],toDiscover:4,reward:'treat',habitat:'grass and hay',
  favorites:{food:'carrot',toy:'ball',sleep:'the bed',disliked:'dandelion'},relations:[{name:'Ann',kind:'player',affinity:2,met:2},{name:'Biscuit',kind:'pet',affinity:6,met:1}],collection:[{name:'an acorn'}],doing};
  s.barrel.push({id:'shop:lamp',count:1});return s;};
const doing=(move,pose,fx,until=5)=>({id:'x',move,pose,fx,look:false,line:'is being tested',until});
test('an older server hides what it cannot answer',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const v=await open(browser,origin,happy);await v.page.locator('#hud .meter').first().waitFor();
  await v.page.locator('#stage').focus();await v.page.keyboard.press('Enter');await v.page.waitForTimeout(100);assert.deepEqual(v.calls,[],'nothing to pet on an older server');assert.equal(await v.page.locator('#tab-tricks').getAttribute('hidden'),'');assert.equal(await v.page.locator('#stats > div').count(),4);assert.deepEqual(v.errors,[]);
 }finally{await done();}
});
test('every kind of behavior acts out',async()=>{
 const {browser,origin,done}=await launch();
 try{
  for(const d of [['spot',null,'hop'],['run',null,'mimic'],['owner','sit','hearts'],['corner','sit',null],['retreat',null,'turn'],['bed','sleep','sleep'],['furniture',null,'dig'],['stay',null,'spin'],['barrel',null,'sound'],['neighbor',null,'nibble'],['front','sit',null]]){
   const v=await open(browser,origin,()=>full(doing(...d)));
   await v.page.locator('#doing',{hasText:'Clover is being tested.'}).waitFor();await v.page.waitForTimeout(150);
   if(d[0]==='bed')await shot(v.page,'napping');
   assert.deepEqual(v.errors,[],d[0]);await v.context.close();
  }
 }finally{await done();}
});
test('personality, needs, tricks and memories fit a phone and a desktop',async()=>{
 const {browser,origin,done}=await launch();
 try{
  for(const width of [375,1440]){
   const v=await open(browser,origin,()=>full(doing('stay',null,null)),{width}),{page,calls}=v;
   await page.locator('#hud .meter').first().waitFor();
   assert.match(await page.locator('#lead').textContent(),/shy rabbit, with a curious streak\. Feeling content\./);
   assert.equal(await page.locator('#stats > div').count(),9);
   await spy(page);await page.waitForTimeout(200);await page.locator('#stage').click({position:await page.evaluate(()=>window.lastPet)});await page.waitForTimeout(100);
   await go(page,'#tab-tricks');await page.locator('#tricks .item',{hasText:'Spin'}).click();await page.waitForTimeout(100);await shot(page,'tricks-'+width);
   await go(page,'#tab-shop');await shot(page,'shop-'+width);
   await go(page,'#tab-memories');await page.locator('#memories').waitFor();assert.match(await page.locator('#memories').textContent(),/Not keen on dandelion.*Biscuit.*an acorn/s);
   assert.deepEqual(calls.map(c=>[c[0],c[1].action||c[1].trick]),[['/pets/care','pet'],['/pets/train','spin']]);
   assert.ok(calls[0][1].requestId);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll at '+width);
   for(const b of await page.locator('main button:visible, main nav a:visible, main select:visible').all())assert.ok((await b.boundingBox()).height>=43.5,'tap target');
   assert.deepEqual(v.errors,[]);await v.context.close();
  }
 }finally{await done();}
});
const POSES=['idle','walk','run','drink','sit','sleep','eat','dig','groom','thump','alert','look','call','love','bow','hop','shake'];
test('each animation changes how every animal is drawn',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,errors}=await open(browser,origin,happy);await page.locator('#hud .meter').first().waitFor();
  const {same,sheet}=await page.evaluate(poses=>{
   const species=['rabbit','cat','wolf','fox','parrot','horse','frog','camel','llama','turtle','armadillo'],same=[];
   const sheet=document.createElement('canvas');sheet.width=110*poses.length;sheet.height=110*species.length;const t=sheet.getContext('2d');t.fillStyle='#000';t.fillRect(0,0,sheet.width,sheet.height);
   const room={palette:[{n:'p',c:'#8a7350',h:1}],cells:Array.from({length:486},(_,j)=>j===40?1:0)};
   species.forEach((s,row)=>{let rest;poses.forEach((name,col)=>{const c=document.createElement('canvas');c.style.cssText='position:fixed;width:700px;height:700px';document.body.append(c);
     window.petDraw.render(c,{room,turns:0,pet:{species:s,scale:6,x:4.5,z:4.5,y:1,facing:1,anim:{name,t:0.21}}});
     const data=c.toDataURL();if(name==='idle')rest=data;else if(data===rest)same.push(s+' '+name);
     const k=c.width/700;t.drawImage(c,190*k,120*k,320*k,320*k,col*110,row*110,110,110);c.remove();});});
   return {same,sheet:sheet.toDataURL()};
  },POSES);
  if(process.env.PETS_SHOTS)await (await import('node:fs/promises')).writeFile(process.env.PETS_SHOTS+'/poses.png',Buffer.from(sheet.split(',')[1],'base64'));
  // Some animals have no part a pose would move, such as ears on a frog.
  assert.ok(same.length<12,same.join(', '));assert.deepEqual(errors,[]);
 }finally{await done();}
});
test('the closet dresses the pet in real gear, bought looks and odd things, and help stays reachable',async()=>{
 const {browser,origin,done}=await launch();
 try{
  for(const width of [375,1440]){
   const {page,calls,errors,context}=await open(browser,origin,()=>{const s=happy();s.pet={...s.pet,friendship:5,trust:30,tricks:[],toDiscover:9,favorites:{},relations:[],collection:[],milestones:[],wardrobe:['saddle'],
     outfit:{head:'diamond_helmet',body:'diamond_chestplate',feet:'leather_boots',back:'saddle',held:'apple',neck:'collar'},wearing:{head:'diamond_helmet',neck:'shop:collar'}};
    s.barrel.push({id:'diamond_helmet',count:1},{id:'oak_planks',count:3});s.wearables={'diamond_helmet':['head','held'],'shop:collar':['neck'],'shop:saddle':['back'],oak_planks:['held','head'],carrot:['held','head'],diamond:['held','head']};return s;},{width});
   await page.locator('#hud .meter').first().waitFor();await page.waitForTimeout(700);await shot(page,'dressed-'+width);
   await go(page,'#tab-closet');await page.locator('#closet select').first().waitFor();
   await page.selectOption('#closet [data-slot="head"]','oak_planks');await page.waitForTimeout(150);
   assert.deepEqual(calls.at(-1),['/pets/wear',{slot:'head',item:'oak_planks'}]);await shot(page,'closet-'+width);
   await go(page,'#tab-help');await page.getByText('Make room for a pet.').waitFor();assert.equal(await page.locator('#stage').isVisible(),false);
   await go(page,'#tab-games');await page.locator('#page-games').waitFor();assert.equal(await page.locator('a[href="/pets/2048/"]').first().isVisible(),true);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll at '+width);
   assert.deepEqual(errors,[]);await context.close();
  }
 }finally{await done();}
});
test('every animal in armor, a saddle and a block hat',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,errors}=await open(browser,origin,happy);await page.locator('#hud .meter').first().waitFor();
  const sheets=await page.evaluate(async()=>{
   const species=['rabbit','cat','wolf','fox','parrot','horse','frog','camel','llama','turtle','armadillo'];
   const outfits={bare:{},armored:{head:'diamond_helmet',body:'iron_chestplate',legs:'golden_leggings',feet:'leather_boots',back:'saddle',held:'apple'},odd:{head:'oak_planks',body:'red_carpet',neck:'collar',held:'diamond'},special:{body:'diamond_horse_armor',head:'hat'}};
   const out={};
   for(const [label,outfit] of Object.entries(outfits)){
    const sheet=document.createElement('canvas');sheet.width=1200;sheet.height=600;const t=sheet.getContext('2d');t.fillStyle='#dfe3e8';t.fillRect(0,0,1200,600);
    const canvases=species.map(s=>{const c=document.createElement('canvas');c.style.cssText='position:fixed;left:0;top:0;width:200px;height:200px';document.body.append(c);return [s,c];});
    for(let i=0;i<2;i++){canvases.forEach(([s,c])=>window.petDraw.portrait(c,{species:s,outfit:s==='wolf'&&label==='special'?{body:'wolf_armor'}:outfit}));await new Promise(r=>setTimeout(r,700));}
    canvases.forEach(([,c],i)=>{t.drawImage(c,(i%6)*200,Math.floor(i/6)*300+40,200,200);c.remove();});
    out[label]=sheet.toDataURL();
   }
   return out;
  });
  assert.equal(new Set(Object.values(sheets)).size,4);
  if(process.env.PETS_SHOTS)for(const [k,v] of Object.entries(sheets))await (await import('node:fs/promises')).writeFile(`${process.env.PETS_SHOTS}/wear-${k}.png`,Buffer.from(v.split(',')[1],'base64'));
  assert.deepEqual(errors,[]);
 }finally{await done();}
});
test('the horse is rendered in 3D: every action and outfit draws, and without WebGL the old horse stands in',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const horse=()=>{const s=happy();s.pet={...s.pet,species:'horse',variant:'chestnut:white',outfit:{back:'saddle'}};return s;};
  const {page,errors}=await open(browser,origin,horse);await page.locator('#hud .meter').first().waitFor();
  await page.waitForFunction(()=>window.petHorse);
  const drawn=await page.evaluate(()=>{const c=document.createElement('canvas');c.style.cssText='position:fixed;width:200px;height:200px';document.body.append(c);
   const painted=()=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>200)n++;return n;};
   const outfits=[{},{back:'saddle',body:'iron_horse_armor',neck:'collar',head:'hat'},{body:'red_carpet',head:'bow',held:'carrot',feet:'diamond_boots'},{head:'pumpkin',legs:'iron_leggings'}];
   return ['idle','walk','run','sit','sleep','eat','drink','dig','thump','groom','alert','look','call','love','bow','hop','shake'].map((name,i)=>{window.petDraw.portrait(c,{species:'horse',variant:'black:white_dots',outfit:outfits[i%4]},{name,t:1.2});return painted();});});
  assert.ok(drawn.every(n=>n>500),String(drawn));
  // In the room its hooves land on the point it is given.
  const feet=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=400;const x=c.getContext('2d');
   window.petHorse.draw(x,{species:'horse',variant:'black:none',outfit:{}},{name:'idle',t:0},{x:200,y:300,scale:40,ratio:1,facing:0,size:1.7});
   const d=x.getImageData(0,0,400,400).data;for(let row=399;row>=0;row--)for(let col=0;col<400;col++)if(d[(row*400+col)*4+3]>200)return row;});
  assert.ok(Math.abs(feet-300)<40,`hooves at ${feet}`);assert.deepEqual(errors,[]);
  const plain=await browser.newContext();await plain.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...rest){return /webgl/.test(type)?null:get.call(this,type,...rest);};});
  const old=await plain.newPage();await old.goto(origin+'/pets/horses/');await old.waitForTimeout(800);
  assert.equal(await old.evaluate(()=>!!window.petHorse),false);
  assert.ok(await old.evaluate(()=>{const c=document.querySelector('#horses canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>0);}));
 }finally{await done();}
});
test('turning the room leaves the horse about where it was on screen',async()=>{
 const {browser,origin,done}=await launch();
 try{
  const {page,errors}=await open(browser,origin,()=>{const s=happy();s.pet={...s.pet,species:'horse',variant:'chestnut:white',outfit:{}};return s;},{width:390});
  await page.locator('#hud .meter').first().waitFor();await page.waitForFunction(()=>window.petHorse);
  await page.evaluate(()=>{const draw=window.petHorse.draw;window.petHorse.draw=(ctx,pet,anim,at)=>{window.at=at;return draw(ctx,pet,anim,at);};});
  const seen=[];
  for(let i=0;i<5;i++){await page.waitForTimeout(200);seen.push(await page.evaluate(()=>window.at));await shot(page,'turn'+i);await page.click('#turn');}
  for(const [i,a] of seen.entries())if(i)assert.ok(Math.hypot(a.x-seen[i-1].x,a.y-seen[i-1].y)<a.scale*3,JSON.stringify(seen));
  assert.deepEqual(errors,[]);
 }finally{await done();}
});

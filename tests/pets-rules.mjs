import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RULES,statsAt,care,ranAway,dayOf} from '../deploy/pet-game/pets.js';
const HOUR=3600000,now=Date.parse('2027-01-10T18:00:00Z');
const pet=(extra={})=>({name:'Clover',species:'rabbit',hunger:70,hygiene:70,happiness:70,energy:50,stats_at:new Date(now),last_care_at:new Date(now),world:'world',away_since:null,walked_at:null,played_at:null,...extra});

test('stats wear down with time, energy comes back, and both stay within 0–100',()=>{
 assert.deepEqual(statsAt(pet(),now+10*HOUR),{energy:100,hunger:50,hygiene:60,happiness:55,thirst:75,social:85,exercise:85});
 assert.equal(statsAt(pet(),now+1000*HOUR).hunger,RULES.statFloor,'a long absence stops at the floor');
});
test('a runaway’s stats are frozen at the moment they left',()=>{
 assert.equal(statsAt(pet({away_since:new Date(now+5*HOUR)}),now+500*HOUR).hunger,60);
});
test('pets run away only after seven whole days without care, and only from a claimed home',()=>{
 assert.equal(ranAway(pet(),now+7*24*HOUR),false);
 assert.equal(ranAway(pet(),now+7*24*HOUR+1),true);
 assert.equal(ranAway(pet({world:null}),now+30*24*HOUR),false);
 assert.equal(ranAway(pet({away_since:new Date(now)}),now+30*24*HOUR),false);
});
test('feeding takes only the right food, and the favorite does more',()=>{
 assert.throws(()=>care(pet(),'feed',now,'cooked_beef'),/won't eat/);
 assert.throws(()=>care(pet(),'feed',now,'shop:ball'),/won't eat/);
 assert.throws(()=>care(pet({hunger:99}),'feed',now,'carrot'),/isn't hungry/);
 assert.equal(care(pet(),'feed',now,'dandelion').patch.hunger,95);
 const favorite=care(pet({hunger:20}),'feed',now,'carrot').patch;
 assert.equal(favorite.hunger,55);assert.equal(favorite.happiness,80);
 assert.equal(care(pet({hunger:20}),'feed',now,'shop:treat').patch.happiness,90);
});
test('bathing, walking and playing have their limits',()=>{
 assert.equal(care(pet(),'bathe',now).patch.hygiene,100);
 assert.throws(()=>care(pet({hygiene:95}),'bathe',now),/already clean/);
 assert.equal(care(pet(),'walk',now).patch.energy,25);
 assert.throws(()=>care(pet({energy:5}),'walk',now),/too tired/);
 assert.throws(()=>care(pet({walked_at:new Date(now-10*60000)}),'walk',now),/in 50 min/);
 assert.throws(()=>care(pet({away_since:new Date(now)}),'bathe',now),/ran away/);
 assert.throws(()=>care(pet(),'constructor',now),/Unknown/);
});
test('the daily reward day follows the family time zone',()=>{
 assert.equal(dayOf(Date.parse('2027-01-10T05:59:00Z')),'2027-01-09');
 assert.equal(dayOf(Date.parse('2027-01-10T06:00:00Z')),'2027-01-10');
});
test('every species has a favorite it will eat, and every shop item a material',()=>{
 for(const s of Object.values(RULES.species))assert.ok(s.foods.includes(s.favorite));
 for(const i of Object.values(RULES.shop))assert.ok(i.price>0&&/^[a-z_]+$/.test(i.material));
});

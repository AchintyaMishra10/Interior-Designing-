import { distPath } from './paths.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {createBudget,estimate} from '../dist/budget.js';
import {freshLayout,layouts} from '../dist/layouts.js';
const html=fs.readFileSync(distPath+'layout.html','utf8');
const {window}=new JSDOM(html,{url:'https://forma.test'});Object.assign(globalThis,{document:window.document,localStorage:window.localStorage});
const $=id=>document.getElementById(id),edit=(id,value,event='input')=>{const el=typeof id==='string'?$(id):id;el.value=value;el.dispatchEvent(new window.Event(event,{bubbles:true}));};
const money=()=>Number($('budget-total').textContent.replace(/[^\d]/g,''));
const s=freshLayout('walnut-house'),update=createBudget('walnut-house');
update(s);
const starting=money();
// Values independently calculated for the default design, including gross wall area, four fixtures and percentage allowances.
const direct=Math.round(5.8*4.8*1500)+Math.round(2*(5.8+4.8)*2.7*260)+4*3200+7200+32000+18500+2400+65000;
const fitting=Math.round(direct*.1);assert.equal(starting,direct+fitting+Math.round((direct+fitting)*.1));
edit('budget-target',starting-100);assert.match($('budget-balance').textContent,/100 over/);edit('budget-target',starting);assert.match($('budget-balance').textContent,/Exactly/);
edit('budget-target',starting+1000);assert.match($('budget-balance').textContent,/1,000 left/);
s.items.push({...s.items[1],id:'added'});update(s);assert.equal(money()-starting,38720);
s.items.pop();s.width=6.5;update(s);assert.ok(money()>starting);s.width=5.8;update(s);assert.equal(money(),starting);
edit('budget-tier','bespoke','change');assert.ok(money()>starting);
edit('budget-tier','essential','change');assert.equal(money(),starting);
edit(document.querySelector('[data-rate="sofa"]'),0);assert.equal(starting-money(),38720);
edit('budget-fitting',0);edit('budget-reserve',0);assert.equal(money(),direct-32000);
for(const el of document.querySelectorAll('[data-scope]'))el.click();assert.equal(money(),0);
document.querySelector('[data-scope="floor"]').click();assert.equal(money(),Math.round(5.8*4.8*1500));
edit('budget-target',50001);createBudget('walnut-house')(s);assert.equal($('budget-target').value,'50001');assert.equal(money(),Math.round(5.8*4.8*1500));
for(const id of Object.keys(layouts)){const room=freshLayout(id);createBudget(id)(room);assert.ok(Number.isFinite(money()));assert.match($('budget-room').textContent,new RegExp(room.title));}
window.close();console.log('Pass: independent cost calculation, quantities and dimensions, finish tiers, custom rates, target comparison, scope toggles, percentages and per-room storage.');

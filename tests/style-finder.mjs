import { pathToFileURL } from 'node:url';
import { distPath } from './paths.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
const dir=distPath;
const markup=fs.readFileSync(dir+'index.html','utf8');
let run=0;
async function open(saved){
 const {window}=new JSDOM(markup,{url:'https://forma.test'});
 Object.assign(globalThis,{document:window.document,localStorage:window.localStorage});
 if(saved)window.localStorage.setItem('forma-style-finder-v1',saved);
 await import(pathToFileURL(dir+'style-finder.js').href+'?run='+run++);
 const $=id=>document.getElementById(id);
 return {window,$,answer(style){
  const radio=$('quiz-options').querySelector('input[value="'+style+'"]');radio.click();
  assert.equal($('quiz-next').disabled,false);$('quiz-next').click();
 }};
}
for(const [style,room] of Object.entries({modern:'courtyard-house',luxury:'walnut-house',minimalist:'linen-suite'})){
 const ui=await open(),{$,window}=ui;
 assert.equal($('quiz-next').disabled,true);
 for(let i=0;i<3;i++)ui.answer(style);
 assert.equal($('quiz-result').hidden,false);assert.equal($('matched-style').textContent.toLowerCase(),style);
 assert.match($('matched-plan').href,new RegExp(room+'$'));assert.match($('matched-budget').href,new RegExp(room+'#budget$'));
 assert.ok(fs.existsSync(dir+$('matched-photo').getAttribute('src')));
 const saved=localStorage.getItem('forma-style-finder-v1');window.close();
 const reopened=await open(saved);assert.equal(reopened.$('matched-style').textContent.toLowerCase(),style);
 reopened.$('quiz-restart').click();assert.ok(reopened.$('quiz-result').hidden);assert.ok(reopened.$('quiz-next').disabled);
 reopened.window.close();
}
const {$,window,answer}=await open();answer('luxury');$('quiz-prev').click();assert.ok($('quiz-options').querySelector('[value="luxury"]').checked);answer('modern');answer('luxury');answer('minimalist');assert.equal($('matched-style').textContent,'Modern');
for(const n of [0,27,100]){
 $('transformation-slider').value=n;$('transformation-slider').dispatchEvent(new window.Event('input'));
 assert.equal($('transformation-image').style.getPropertyValue('--split'),n+'%');
 assert.match($('transformation-slider').getAttribute('aria-valuetext'),new RegExp('^'+n+' percent before'));
}
window.close();console.log('Pass: three distinct quiz results, room handoffs, change answer, retake, persistence, three-way tie, before/after slider endpoints and intermediate position.');

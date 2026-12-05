import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaults} from '../lib/state.js';
import {parseLeague} from '../lib/leagues.js';
import {setupProduction} from '../lib/broadcast.js';
import {pauseGraphic} from '../public/broadcast-output.js';
import {globalCountdown,countdownSeconds,countdownText,stableCountdownHTML} from '../public/countdown-view.js';

test('Preview and every broadcast pause cue share the running global countdown',()=>{
 const cfg=JSON.parse(readFileSync(new URL('../config/leagues.json',import.meta.url)))[0];
 const league=parseLeague(JSON.parse(readFileSync(new URL('./fixtures/division-1.json',import.meta.url))),cfg);
 const state=setupProduction(defaults(),{leagueId:cfg.id,matchId:'row-4',draftUrl:'https://drafter.lol/draft/X3MGLG_S?game=1',revision:0},league,1000);
 state.countdown={duration:600,remaining:187,endAt:188000};
 const scene=state.preview.pause;
 for(const bus of ['preview','program'])for(const cue of ['match','standings','today','projection','lineup1','lineup2']){
  const first=pauseGraphic(scene,cue,1000,bus,globalCountdown(state));
  assert.match(first,/<strong data-countdown-value>03:07<\/strong>/);
  const next=pauseGraphic(scene,cue,2000,bus,globalCountdown(state));
  assert.match(next,/<strong data-countdown-value>03:06<\/strong>/);
  assert.equal(stableCountdownHTML(next),stableCountdownHTML(first),'Clock tick must not recreate graphic DOM');
 }
 assert.equal(countdownSeconds(state.countdown,200000),0);
 assert.equal(countdownText(countdownSeconds({remaining:83,endAt:null},999999)), '01:23');
});

test('Holding countdown updates in place while real fixture time changes remain visible',()=>{
 const holding=n=>`<div class="countdown" data-countdown-value>${n}</div><strong>19:00</strong>`;
 assert.equal(stableCountdownHTML(holding('10:00')),stableCountdownHTML(holding('09:59')));
 assert.notEqual(stableCountdownHTML(holding('10:00')),stableCountdownHTML(holding('10:00').replace('19:00','20:00')));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rankTeams} from '../lib/tiebreak.js';
import {projections} from '../lib/broadcast.js';
const teams=(ids,points=3)=>ids.map(id=>({id,points}));
const game=(a,b,x,y)=>({id:a+b,team1Id:a,team2Id:b,score1:x,score2:y,completed:true});
const places=rows=>Object.fromEntries(rows.map(t=>[t.id,[t.min,t.max]]));
test('Two teams: head-to-head precedes overall map difference',()=>{
 const rows=rankTeams(teams(['A','B']),[game('A','B',2,1),game('A','X',0,2),game('B','X',2,0)]);
 assert.deepEqual(places(rows),{A:[1,1],B:[2,2]});
});
test('Three-team internal table only counts series between those teams',()=>{
 const rows=rankTeams(teams(['A','B','C']),[game('A','B',2,0),game('A','C',2,0),game('B','C',2,0),game('C','X',2,0),game('C','Y',2,0)]);
 assert.deepEqual(places(rows),{A:[1,1],B:[2,2],C:[3,3]});
});
test('A split by overall map difference restarts the remaining pair at head-to-head',()=>{
 const rows=rankTeams(teams(['A','B','C']),[game('A','B',2,0),game('B','C',2,0),game('C','A',2,1),game('C','X',2,1)]);
 assert.deepEqual(places(rows),{A:[1,1],B:[2,2],C:[3,3]});
});
test('Unresolved circular tie remains an interval; unfinished games are ignored',()=>{
 const games=[game('A','B',2,0),game('B','C',2,0),game('C','A',2,0),{...game('A','C',1,0),completed:false}];
 assert.deepEqual(places(rankTeams(teams(['A','B','C']),games)),{A:[1,3],B:[1,3],C:[1,3]});
});
test('Projection combines 2–0 and 2–1 finishes and respects already played maps',()=>{
 const match={id:'next',team1Id:'A',team2Id:'B',format:'BO3',completed:false,score1:null,score2:null};
 const l={teams:[...teams(['A','B','D'],0),...teams(['C'],3)],matches:[game('C','D',2,1),match]};
 assert.deepEqual(projections(l,match).teams[0].win,{points:3,min:1,max:2});
 assert.deepEqual(projections(l,{...match,score2:1}).teams[0].win,{points:3,min:1,max:2});
 l.teams.find(t=>t.id==='A').played=2;
 assert.equal(projections(l,match).available,false);
});

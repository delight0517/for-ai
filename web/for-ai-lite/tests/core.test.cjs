const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../core.js');
const note = (id, extra={}) => c.validate({id,title:'취업 준비',body:'면접 기록',tags:['학습'],priority:2,confirmed:false,createdAt:100,updatedAt:100,expiresAt:200,...extra});
test('expiry boundary and confirmed retention', () => {
  assert.equal(c.expired(note('a'),199),false);
  assert.equal(c.expired(note('a'),200),true);
  assert.equal(c.expired(note('b',{confirmed:true}),300),false);
});
test('search requires every term and ranks priority', () => {
  const a=note('a'), b=note('b',{priority:3});
  assert.deepEqual(c.select([a,b],'취업 학습',150).map(n=>n.id),['b','a']);
  assert.equal(c.select([a,b],'없는말',150).length,0);
  assert.equal(c.select([a,b],'',201).length,0);
});
test('backup validates and rejects duplicate IDs', () => {
  const backup = notes => JSON.stringify({format:'for-ai-lite-v1',notes});
  assert.equal(c.parseBackup(backup([note('a')])).length,1);
  assert.throws(()=>c.parseBackup(backup([note('a'),note('a')])));
  assert.throws(()=>c.parseBackup(backup([{id:'x'}])));
  assert.throws(()=>c.parseBackup('{"format":"unknown","notes":[]}'));
});
test('context respects budget, confirmation and expiry', () => {
  const a=note('a',{confirmed:true,title:'확인',body:'짧은 내용'});
  const b=note('b',{priority:3});
  assert.match(c.buildContext([a,b],250,100),/확인/);
  assert.doesNotMatch(c.buildContext([a,b],250,100),/면접 기록/);
  assert.equal(c.buildContext([a],250,2),'');
});

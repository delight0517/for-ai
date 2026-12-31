import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handle} from './worker.mjs';
class D1 {
 constructor(){this.db=new DatabaseSync(':memory:');this.db.exec(readFileSync(new URL('./migrations/0001_reader.sql',import.meta.url),'utf8'))}
 prepare(sql){let db=this.db;return {bind(...args){return {
  first:async()=>db.prepare(sql).get(...args)||null,
  all:async()=>({results:db.prepare(sql).all(...args)}),
  run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})
 }}}}
 async batch(stmts){return Promise.all(stmts.map(s=>s.run()))}
}
test('private ownership, publishing and conversation',async()=>{
 let env={DB:new D1(),RATE_SALT:'test-only-secret'};
 async function request(path,method='GET',data,cookie='',origin='https://reader.test'){
  return handle(new Request('https://reader.test/api/reader/'+path,{method,headers:{
   ...(method==='GET'?{}:{origin}),...(data?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})
  },...(data?{body:JSON.stringify(data)}:{})}),env);
 }
 let a=await request('register','POST',{name:'A'}),b=await request('register','POST',{name:'B'});
 let ca=a.headers.get('set-cookie').split(';')[0],cb=b.headers.get('set-cookie').split(';')[0];
 let key=(await a.json()).recoveryKey;assert.match(key,/^[a-f0-9]{64}$/);
 let book=(await (await request('books','POST',{title:'책',body:'본문',visibility:'private'},ca)).json()).id;
 assert.equal((await request('books/'+book,'GET',null,cb)).status,404);
 assert.equal((await request('books/'+book,'PUT',{title:'침입',body:'본문'},cb)).status,404);
 assert.equal((await request('posts','POST',{body:'댓글',book},cb)).status,404);
 assert.equal((await request('books/'+book,'PUT',{title:'책',body:'본문',visibility:'public'},ca)).status,200);
 assert.equal((await request('books/'+book)).status,200);
 let post=(await (await request('posts','POST',{body:'좋은 책',book},cb)).json()).id;
 assert.equal((await request('posts','POST',{body:'감사합니다',book,parent:post},ca)).status,201);
 assert.equal((await (await request('posts?book='+book)).json()).posts.length,2);
 assert.equal((await request('posts/'+post,'DELETE',null,ca)).status,404);
 assert.equal((await request('books','POST',{title:'x',body:'y'},ca,'https://evil.test')).status,403);
 assert.equal((await request('books','POST',{title:'x',body:'y'})).status,401);
 assert.equal((await request('login','POST',{key})).status,200);
 assert.equal((await request('books/'+book,'DELETE',null,ca)).status,200);
 assert.equal((await request('posts?book='+book)).status,404);
});
test('unconfigured service fails closed',async()=>{
 assert.equal((await handle(new Request('https://reader.test/api/reader/session'),{})).status,503);
});

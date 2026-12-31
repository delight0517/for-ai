const COOKIE = '__Host-forai_reader';
const encoder = new TextEncoder();
const json = (data, status=200, extra={}) => new Response(JSON.stringify(data), {
  status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',
    'x-content-type-options':'nosniff', ...extra}
});
const fail = (status, message) => json({error:message},status);
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,'0')).join('');
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))), b=>b.toString(16).padStart(2,'0')).join('');
const cookie = key => COOKIE+'='+key+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000';
const clearCookie = COOKIE+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
const stmt = (db,sql,...args) => db.prepare(sql).bind(...args);
const one = (db,sql,...args) => stmt(db,sql,...args).first();
const all = async (db,sql,...args) => (await stmt(db,sql,...args).all()).results;
const run = (db,sql,...args) => stmt(db,sql,...args).run();
const validId = s => typeof s==='string' && /^[0-9a-f-]{36}$/.test(s);
const clean = (s,max) => typeof s==='string' && s.trim().length>0 && s.trim().length<=max ? s.trim() : null;
async function identity(req,db) {
 const key=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
 if(!key||!/^[a-f0-9]{64}$/.test(key)) return null;
 return one(db,'SELECT id,name FROM accounts WHERE key_hash=?',await hash(key));
}
async function limit(db,bucket,max,now) {
 const expiry=(Math.floor(now/3600000)+1)*3600000;
 const r=await one(db,'INSERT INTO limits(bucket,hits,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',bucket+':'+expiry,expiry);
 return r.hits<=max;
}
async function input(req) {
 if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json')) return null;
 if(Number(req.headers.get('content-length')||0)>160000) return null;
 const reader=req.body?.getReader(); if(!reader)return null;
 let chunks=[],size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;
  if(size>160000){await reader.cancel();return null}chunks.push(value)}
 let bytes=new Uint8Array(size),offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
 try {const obj=JSON.parse(new TextDecoder().decode(bytes));return obj&&typeof obj==='object'&&!Array.isArray(obj)?obj:null} catch{return null}
}
export async function handle(req,env) {
 const url=new URL(req.url),path=url.pathname;
 if(!path.startsWith('/api/reader/')) return env.ASSETS ? env.ASSETS.fetch(req) : fail(404,'페이지가 없습니다.');
 if(!env.DB||!env.RATE_SALT) return fail(503,'공유 저장소가 아직 설정되지 않았습니다.');
 const db=env.DB,now=Date.now(),method=req.method;
 if(!['GET','POST','PUT','DELETE'].includes(method))return fail(405,'지원하지 않는 요청입니다.');
 if(method!=='GET' && req.headers.get('origin')!==url.origin) return fail(403,'같은 사이트에서 요청해 주세요.');
 const me=await identity(req,db);
 if(path==='/api/reader/session'&&method==='GET') return json({user:me||null});
 if(path==='/api/reader/logout'&&method==='POST')return json({ok:true},200,{'set-cookie':clearCookie});
 if(path==='/api/reader/register'&&method==='POST'||path==='/api/reader/login'&&method==='POST'){
  const ip=req.headers.get('CF-Connecting-IP')||'unknown';
  if(!await limit(db,'auth:'+await hash(env.RATE_SALT+':'+ip),20,now))return fail(429,'잠시 후 다시 시도하세요.');
  const data=await input(req);if(!data)return fail(400,'입력을 확인하세요.');
  if(path.endsWith('/register')){
   const name=clean(data.name,40);if(!name)return fail(400,'이름을 입력하세요.');
   const key=random(),id=crypto.randomUUID();
   await run(db,'INSERT INTO accounts(id,key_hash,name,created_at) VALUES(?,?,?,?)',id,await hash(key),name,now);
   return json({user:{id,name},recoveryKey:key},201,{'set-cookie':cookie(key)});
  }
  if(typeof data.key!=='string'||!/^[a-f0-9]{64}$/.test(data.key))return fail(401,'복구 키를 확인하세요.');
  const user=await one(db,'SELECT id,name FROM accounts WHERE key_hash=?',await hash(data.key));
  return user?json({user},200,{'set-cookie':cookie(data.key)}):fail(401,'복구 키를 확인하세요.');
 }
 if(path==='/api/reader/books'&&method==='GET'){
  const mine=url.searchParams.get('mine')==='1';
  if(mine&&!me)return fail(401,'로그인이 필요합니다.');
  const rows=mine?await all(db,'SELECT id,title,visibility,updated_at FROM books WHERE owner_id=? ORDER BY updated_at DESC LIMIT 100',me.id):
   await all(db,"SELECT b.id,b.title,b.updated_at,a.name AS author FROM books b JOIN accounts a ON a.id=b.owner_id WHERE visibility='public' ORDER BY updated_at DESC LIMIT 50");
  return json({books:rows});
 }
 if(/^\/api\/reader\/books\/[0-9a-f-]{36}$/.test(path)&&method==='GET'){
  const book=await one(db,`SELECT b.id,b.title,b.body,b.visibility,b.updated_at,a.name AS author,b.owner_id
   FROM books b JOIN accounts a ON a.id=b.owner_id WHERE b.id=? AND (b.visibility='public' OR b.owner_id=?)`,path.split('/').at(-1),me?.id||'');
  return book?json({book}):fail(404,'책을 찾을 수 없습니다.');
 }
 if(path==='/api/reader/posts'&&method==='GET'){
  const book=url.searchParams.get('book');
  if(book&&(!validId(book)||!await one(db,"SELECT id FROM books WHERE id=? AND visibility='public'",book)))return fail(404,'공개 책을 찾을 수 없습니다.');
  const rows=await all(db,`SELECT p.id,p.parent_id,p.body,p.created_at,a.name AS author,p.owner_id
   FROM posts p JOIN accounts a ON a.id=p.owner_id WHERE p.book_id IS ? AND p.hidden=0
   ORDER BY p.created_at DESC LIMIT 100`,book||null);
  return json({posts:rows});
 }
 if(!me)return fail(401,'로그인이 필요합니다.');
 if(!await limit(db,'write:'+me.id,120,now))return fail(429,'시간당 작성 한도에 도달했습니다.');
 if(path==='/api/reader/books'&&method==='POST'||/^\/api\/reader\/books\/[0-9a-f-]{36}$/.test(path)&&method==='PUT'){
  const data=await input(req),title=clean(data?.title,200),body=clean(data?.body,100000);
  const visibility=data?.visibility==='public'?'public':'private';
  if(!title||!body)return fail(400,'제목과 본문을 입력하세요.');
  if(method==='POST'){
   const id=crypto.randomUUID();await run(db,'INSERT INTO books(id,owner_id,title,body,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,me.id,title,body,visibility,now,now);
   return json({id},201);
  }
  const id=path.split('/').at(-1);
  const r=await run(db,'UPDATE books SET title=?,body=?,visibility=?,updated_at=? WHERE id=? AND owner_id=?',title,body,visibility,now,id,me.id);
  return r.meta.changes?json({id}):fail(404,'내 책을 찾을 수 없습니다.');
 }
 if(/^\/api\/reader\/books\/[0-9a-f-]{36}$/.test(path)&&method==='DELETE'){
  const r=await run(db,'DELETE FROM books WHERE id=? AND owner_id=?',path.split('/').at(-1),me.id);
  return r.meta.changes?json({ok:true}):fail(404,'내 책을 찾을 수 없습니다.');
 }
 if(path==='/api/reader/posts'&&method==='POST'){
  const data=await input(req),body=clean(data?.body,4000),book=data?.book||null,parent=data?.parent||null;
  if(!body||book&&!validId(book)||parent&&!validId(parent))return fail(400,'글 내용을 확인하세요.');
  if(book&&!await one(db,"SELECT id FROM books WHERE id=? AND visibility='public'",book))return fail(404,'공개 책이 없습니다.');
  if(parent&&!await one(db,'SELECT id FROM posts WHERE id=? AND book_id IS ? AND parent_id IS NULL AND hidden=0',parent,book))return fail(404,'원글을 찾을 수 없습니다.');
  const id=crypto.randomUUID();await run(db,'INSERT INTO posts(id,owner_id,book_id,parent_id,body,created_at) VALUES(?,?,?,?,?,?)',id,me.id,book,parent,body,now);
  return json({id},201);
 }
 if(/^\/api\/reader\/posts\/[0-9a-f-]{36}$/.test(path)&&method==='DELETE'){
  const r=await run(db,'DELETE FROM posts WHERE id=? AND owner_id=?',path.split('/').at(-1),me.id);
  return r.meta.changes?json({ok:true}):fail(404,'내 글을 찾을 수 없습니다.');
 }
 if(/^\/api\/reader\/report\/[0-9a-f-]{36}$/.test(path)&&method==='POST'){
  const id=path.split('/').at(-1),post=await one(db,'SELECT id FROM posts WHERE id=? AND owner_id<>? AND hidden=0',id,me.id);
  if(!post)return fail(404,'신고할 글이 없습니다.');
  await db.batch([
   stmt(db,'INSERT OR IGNORE INTO reports(reporter_id,post_id,created_at) VALUES(?,?,?)',me.id,id,now),
   stmt(db,'UPDATE posts SET hidden=1 WHERE id=? AND (SELECT COUNT(*) FROM reports WHERE post_id=?)>=3',id,id)
  ]);
  return json({ok:true});
 }
 return fail(404,'요청을 찾을 수 없습니다.');
}
export default {async fetch(req,env){try{return await handle(req,env)}catch{return fail(500,'저장소 요청에 실패했습니다. 잠시 후 다시 시도하세요.')}}};

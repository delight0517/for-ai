'use strict';
const $=id=>document.getElementById(id);
let user=null,online=false,db=null,current=null,remote=null,reading=null;
const status=s=>{$('readerStatus').textContent=s};
function node(tag,text,cls){let n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function button(label,fn){let b=node('button',label);b.type='button';b.onclick=()=>safe(fn);return b}
async function safe(fn){try{await fn()}catch(e){status(e.message||'작업에 실패했습니다.')}}
async function api(path,method='GET',body){
 let r;
 try{r=await fetch('/api/reader/'+path,{method,credentials:'same-origin',cache:'no-store',
  ...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})})}
 catch{throw Error('공유 서버에 연결할 수 없습니다. 기기 초안은 계속 사용할 수 있어요.')}
 let data;try{data=await r.json()}catch{throw Error('공유 서버가 아직 연결되지 않았습니다.')}
 if(!r.ok)throw Error(data.error||'공유 요청 실패');return data;
}
function accountUI(){
 $('who').textContent=user?'로그인 · '+user.name:online?'공유 계정으로 책과 글을 저장할 수 있습니다.':'공유 연결 미설정 또는 오프라인입니다.';
 $('register').hidden=!!user||!online;$('login').hidden=!!user||!online;$('logout').hidden=!user;
 $('sync').disabled=!user;$('postForm').hidden=!user;$('commentForm').hidden=!user;
}
async function session(){
 try{user=(await api('session')).user;online=true;status('공유 연결됨 · 공개 범위를 확인하세요.')}
 catch(e){user=null;online=false;status(e.message)}
 accountUI();
}
function openDB(){return new Promise((resolve,reject)=>{
 let r=indexedDB.open('for-ai-reader-drafts',1);
 r.onupgradeneeded=()=>r.result.createObjectStore('drafts',{keyPath:'id'});
 r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result)};
 r.onerror=()=>reject(Error('기기 저장소를 열 수 없습니다.'));
 r.onblocked=()=>reject(Error('다른 탭의 기록실을 닫아 주세요.'));
})}
function local(mode,fn){return new Promise((resolve,reject)=>{
 if(!db){reject(Error('기기 저장소를 사용할 수 없습니다.'));return}
 let tx=db.transaction('drafts',mode),store=tx.objectStore('drafts'),result;
 fn(store,v=>result=v);tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(Error('기기 저장 실패'));
})}
const listDrafts=()=>local('readonly',(s,done)=>{let r=s.getAll();r.onsuccess=()=>done(r.result)});
const saveDraft=d=>local('readwrite',s=>s.put(d));
function values(){let title=$('bookTitle').value.trim(),body=$('bookBody').value.trim();
 if(!title||!body)throw Error('제목과 본문을 입력하세요.');
 return {id:current||crypto.randomUUID(),title,body,visibility:$('visibility').value,updated:Date.now()};
}
function fill(d){current=d.id||null;remote=d.remote||null;$('bookTitle').value=d.title;$('bookBody').value=d.body;$('visibility').value=d.visibility||'private'}
function fresh(){current=remote=null;$('bookForm').reset()}
function item(parent,title,desc){let row=node('div',undefined,'reader-item');row.append(node('strong',title));if(desc)row.append(node('p',desc));parent.append(row);return row}
async function drafts(){
 let el=$('drafts');el.replaceChildren();
 for(const d of (await listDrafts()).sort((a,b)=>b.updated-a.updated)){
  let row=item(el,d.title,'기기 초안');row.append(button('편집',()=>fill(d)),button('삭제',async()=>{
   if(confirm('이 기기 초안을 삭제할까요?')){await local('readwrite',s=>s.delete(d.id));if(current===d.id)fresh();await drafts()}
  }));
 }
 if(!el.children.length)el.append(node('p','저장한 초안이 없습니다.'));
}
async function owned(){
 let el=$('owned');el.replaceChildren();if(!user){el.append(node('p','로그인하면 서버의 내 책을 볼 수 있어요.'));return}
 let data=await api('books?mine=1');
 for(const b of data.books){let row=item(el,b.title,b.visibility==='public'?'공개':'비공개');
  row.append(button('편집',async()=>{let {book}=await api('books/'+b.id);fill({...book,id:null,remote:book.id});status('서버 책 편집 중 · 저장하면 반영됩니다.')}),
   button('서버에서 삭제',async()=>{if(confirm('서버 책과 연결된 댓글을 삭제할까요?')){await api('books/'+b.id,'DELETE');if(remote===b.id)remote=null;await owned();status('서버에서 삭제했습니다.')}}));
 }
 if(!el.children.length)el.append(node('p','서버에 저장한 책이 없습니다.'));
}
async function books(){
 let el=$('publicList');el.replaceChildren();let {books}=await api('books');
 for(const b of books){let row=item(el,b.title,'저자 · '+b.author);row.append(button('읽기',()=>readBook(b.id)))}
 if(!books.length)el.append(node('p','공개된 책이 없습니다.'));
}
async function comments(id){
 let el=$('bookComments');el.replaceChildren();let {posts}=await api('posts?book='+encodeURIComponent(id));renderPosts(el,posts,id);
}
async function readBook(id){
 let {book}=await api('books/'+id);reading=id;tab('reader');$('readingTitle').textContent=book.title;
 $('readingBody').textContent=book.body;await comments(id);$('commentForm').hidden=!user||book.visibility!=='public';
}
function renderPosts(el,posts,book){
 const ordered=[...posts].sort((a,b)=>a.created_at-b.created_at);
 for(const p of ordered){
  let row=item(el,p.author,new Date(p.created_at).toLocaleString());if(p.parent_id)row.classList.add('reply');
  row.append(node('p',p.body));
  if(user&&p.owner_id===user.id)row.append(button('삭제',async()=>{
   if(confirm('글과 연결된 답글을 삭제할까요?')){await api('posts/'+p.id,'DELETE');await reloadPosts(book)}
  }));
  else if(user)row.append(button('신고',async()=>{if(confirm('이 글을 신고할까요?')){await api('report/'+p.id,'POST');status('신고를 접수했습니다.')}}));
  if(user&&!p.parent_id){
   let reply=node('form'),input=node('textarea');input.maxLength=4000;input.required=true;input.placeholder='답글';input.setAttribute('aria-label','답글');
   let send=node('button','답글 올리기');reply.hidden=true;reply.append(input,send);
   reply.onsubmit=e=>{e.preventDefault();safe(async()=>{await api('posts','POST',{body:input.value,book,parent:p.id});await reloadPosts(book)})};
   row.append(button('답글',()=>{reply.hidden=!reply.hidden}),reply);
  }
 }
 if(!posts.length)el.append(node('p','아직 글이 없습니다.'));
}
async function reloadPosts(book=null){
 if(book){await comments(book);return}
 let el=$('posts');el.replaceChildren();let {posts}=await api('posts');renderPosts(el,posts,null);
}
function tab(id){
 for(const name of ['mine','public','reader','community'])$(name).hidden=name!==id;
 document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-current',b.dataset.tab===id?'page':'false'));
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>safe(async()=>{
 tab(b.dataset.tab);if(b.dataset.tab==='public')await books();if(b.dataset.tab==='community')await reloadPosts();
 if(b.dataset.tab==='mine'){await drafts();await owned()}
}));
$('bookForm').onsubmit=e=>{e.preventDefault();safe(async()=>{let d=values();d.remote=remote;await saveDraft(d);current=d.id;await drafts();status('기기 초안을 저장했습니다.')})};
$('newBook').onclick=()=>{if(confirm('현재 편집 화면을 비우고 새 책을 시작할까요?'))fresh()};
$('sync').onclick=()=>safe(async()=>{
 if(!user)throw Error('로그인하세요.');let d=values();
 if(!confirm(d.visibility==='public'?'본문을 누구나 읽을 수 있도록 공개할까요?':'본문을 내 계정의 비공개 책으로 서버에 저장할까요?'))return;
 let r=await api(remote?'books/'+remote:'books',remote?'PUT':'POST',d);remote=r.id;current=d.id;d.remote=remote;
 await saveDraft(d);await drafts();await owned();status('서버에 저장했습니다.');
});
$('register').onsubmit=e=>{e.preventDefault();safe(async()=>{
 let r=await api('register','POST',{name:$('displayName').value});user=r.user;online=true;
 $('recovery').textContent=r.recoveryKey;$('keyBox').hidden=false;$('register').reset();accountUI();await owned();status('계정을 만들었습니다. 복구 키를 보관하세요.');
})};
$('hideKey').onclick=()=>{$('recovery').textContent='';$('keyBox').hidden=true};
$('login').onsubmit=e=>{e.preventDefault();safe(async()=>{user=(await api('login','POST',{key:$('key').value.trim()})).user;
 $('login').reset();accountUI();await owned();status('로그인했습니다.')})};
$('logout').onclick=()=>safe(async()=>{await api('logout','POST');user=null;remote=null;$('hideKey').click();accountUI();await owned();status('로그아웃했습니다.')});
$('postForm').onsubmit=e=>{e.preventDefault();safe(async()=>{await api('posts','POST',{body:$('postBody').value});e.target.reset();await reloadPosts();status('공개 글을 올렸습니다.')})};
$('commentForm').onsubmit=e=>{e.preventDefault();safe(async()=>{if(!reading)throw Error('책을 선택하세요.');await api('posts','POST',{body:$('comment').value,book:reading});e.target.reset();await comments(reading);status('댓글을 올렸습니다.')})};
$('refreshBooks').onclick=()=>safe(books);$('refreshPosts').onclick=()=>safe(()=>reloadPosts());$('closeReader').onclick=()=>{reading=null;tab('public');safe(books)};
$('backupBooks').onclick=()=>safe(async()=>{
 let blob=new Blob([JSON.stringify({version:1,drafts:await listDrafts()},null,2)],{type:'application/json'}),u=URL.createObjectURL(blob),a=node('a');a.href=u;a.download='for-ai-book-drafts.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)
});
$('importBooks').onchange=e=>safe(async()=>{
 let f=e.target.files[0];if(!f)return;
 try{if(f.size>10000000)throw Error('파일이 너무 큽니다.');let data=JSON.parse(await f.text());
 if(data.version!==1||!Array.isArray(data.drafts)||data.drafts.length>1000||!data.drafts.every(d=>typeof d.title==='string'&&d.title.length<=200&&typeof d.body==='string'&&d.body.length<=100000))throw Error('올바른 초안 백업이 아닙니다.');
 for(const d of data.drafts)await saveDraft({id:crypto.randomUUID(),title:d.title,body:d.body,visibility:'private',updated:Date.now()});
 await drafts();status('새 비공개 기기 초안으로 가져왔습니다.');
 }finally{e.target.value=''}
});
(async()=>{
 tab('mine');await safe(async()=>{db=await openDB();await drafts()});await session();await safe(owned);
 if('serviceWorker' in navigator&&window.isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();

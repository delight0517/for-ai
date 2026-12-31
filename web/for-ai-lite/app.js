'use strict';
const $ = id => document.getElementById(id);
const core = ForAiCore;
let db, notes = [], editing = null;
function message(s) { $('status').textContent = s; }
function openDatabase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('for-ai-lite', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('notes', {keyPath:'id'});
    req.onsuccess = () => { const database = req.result; database.onversionchange = () => database.close(); resolve(database); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => message('다른 탭을 닫은 뒤 다시 열어 주세요.');
  });
}
function transaction(mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('notes', mode), store = tx.objectStore('notes');
    let result;
    try { action(store, value => { result = value; }); } catch (e) { tx.abort(); reject(e); return; }
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(tx.error || Error('저장 실패'));
  });
}
const readAll = () => transaction('readonly', (s, done) => {
  const r = s.getAll(); r.onsuccess = () => done(r.result);
});
const put = n => transaction('readwrite', s => s.put(n));
const remove = ids => transaction('readwrite', s => ids.forEach(id => s.delete(id)));
async function refresh() { notes = await readAll(); render(); }
function resetEditor() {
  editing = null; $('editor').reset(); $('editorTitle').textContent = '새 기록'; $('cancel').hidden = true;
}
function edit(n) {
  editing = n.id; $('title').value = n.title; $('body').value = n.body;
  $('tags').value = n.tags.join(', '); $('priority').value = n.priority;
  const days = n.expiresAt === null ? 0 : Math.round((n.expiresAt-n.updatedAt)/core.DAY);
  $('retention').value = [0,7,30].includes(days) ? String(days) : '7';
  $('confirmed').checked = n.confirmed; $('editorTitle').textContent = '기록 편집';
  $('cancel').hidden = false; $('title').focus();
}
function element(tag, text, className) {
  const e = document.createElement(tag); if (text !== undefined) e.textContent = text;
  if (className) e.className = className; return e;
}
function button(label, fn) {
  const b = element('button', label, 'secondary'); b.type = 'button'; b.onclick = () => run(fn); return b;
}
async function run(fn) {
  try { if (!db) throw Error('기기 저장소를 열 수 없습니다'); await fn(); }
  catch (e) { message('작업 실패 · ' + (e.message || '저장소 오류')); }
}
function render() {
  const now = Date.now();
  const visible = core.select(notes, $('search').value, now).filter(n => !$('pinned').checked || n.confirmed);
  const frag = document.createDocumentFragment();
  for (const n of visible) {
    const card = element('article');
    card.append(element('h3', (n.confirmed ? '★ ' : '') + n.title));
    const priority = ['','낮음','보통','높음'][n.priority];
    const expiry = n.confirmed ? '확인 보관' : n.expiresAt === null ? '만료 없음' : new Date(n.expiresAt).toLocaleDateString('ko-KR') + ' 만료';
    card.append(element('p', priority + ' · ' + expiry + ' · ' + new Date(n.updatedAt).toLocaleString('ko-KR'), 'meta'));
    card.append(element('p', n.body));
    if (n.tags.length) card.append(element('p', n.tags.map(t => '#' + t).join(' '), 'meta'));
    const actions = element('div', undefined, 'actions');
    actions.append(button('편집', () => edit(n)), button(n.confirmed ? '보관 해제' : '확인 보관', async () => {
      await put({...n, confirmed: !n.confirmed}); await refresh(); message('보관 설정을 변경했습니다.');
    }), button('삭제', async () => {
      if (!confirm('이 기록을 삭제할까요?')) return;
      await remove([n.id]); if (editing === n.id) resetEditor(); await refresh(); message('기록을 삭제했습니다.');
    }));
    card.append(actions); frag.append(card);
  }
  if (!visible.length) frag.append(element('p', '표시할 기록이 없습니다.'));
  $('list').replaceChildren(frag);
  const expired = notes.filter(n => core.expired(n, now)).length;
  $('count').textContent = visible.length + '개 표시 · 만료 ' + expired + '개';
}
$('editor').onsubmit = e => {
  e.preventDefault();
  run(async () => {
    const title = $('title').value.trim(), body = $('body').value;
    if (!title) throw Error('제목을 입력해 주세요');
    const old = notes.find(n => n.id === editing), now = Date.now();
    if (editing && !old) throw Error('편집할 기록이 없습니다');
    const days = Number($('retention').value);
    const n = core.validate({id: old?.id || crypto.randomUUID(), title, body,
      tags: [...new Set($('tags').value.split(/[,#]/).map(t => t.trim()).filter(Boolean))],
      priority: Number($('priority').value), confirmed: $('confirmed').checked,
      createdAt: old?.createdAt ?? now, updatedAt: Math.max(now, old?.createdAt ?? now),
      expiresAt: days ? now + days * core.DAY : null});
    await put(n); resetEditor(); await refresh(); message('이 기기에 저장했습니다.');
  });
};
$('cancel').onclick = resetEditor;
$('search').oninput = $('pinned').onchange = render;
$('clean').onclick = () => run(async () => {
  const ids = notes.filter(n => core.expired(n, Date.now())).map(n => n.id);
  if (!ids.length) return message('만료된 기록이 없습니다.');
  if (!confirm('만료된 기록 ' + ids.length + '개를 영구 삭제할까요?')) return;
  await remove(ids); if (ids.includes(editing)) resetEditor(); await refresh(); message('만료 기록을 삭제했습니다.');
});
$('export').onclick = () => run(async () => {
  const all = await readAll(), blob = new Blob([JSON.stringify({format:'for-ai-lite-v1', notes:all}, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob), a = element('a'); a.href = url;
  a.download = 'for-ai-backup-' + new Date().toISOString().slice(0,10) + '.json';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  message('백업 파일을 내보냈습니다.');
});
$('import').onchange = () => run(async () => {
  const file = $('import').files[0]; if (!file) return;
  try {
    if (file.size > 25 * 1024 * 1024) throw Error('백업 파일은 25MB 이하여야 합니다');
    const incoming = core.parseBackup(await file.text());
    const added = await transaction('readwrite', (s, done) => {
      let count = 0;
      for (const n of incoming) {
        const r = s.get(n.id);
        r.onsuccess = () => { if (!r.result) { s.add(n); count++; } };
      }
      // All get callbacks run before the transaction completes.
      const marker = s.count(); marker.onsuccess = () => done(count);
    });
    await refresh(); message('새 기록 ' + added + '개를 가져왔습니다. 기존 ID는 유지했습니다.');
  } finally { $('import').value = ''; }
});
$('preview').onclick = () => run(async () => {
  const value = core.buildContext(await readAll());
  $('context').value = value; $('contextLabel').hidden = false; $('copy').hidden = !value;
  message(value ? '내용을 검토한 뒤 복사하세요. 외부로 전송하지 않았습니다.' : '전달할 기록이 없거나 글자 예산을 넘었습니다.');
});
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('context').value); message('문맥을 복사했습니다.'); }
  catch (_) { $('context').focus(); $('context').select(); message('선택된 내용을 직접 복사해 주세요.'); }
};
function connection() { $('connection').textContent = navigator.onLine ? '기기 저장 · 온라인' : '기기 저장 · 오프라인'; }
window.addEventListener('online', connection); window.addEventListener('offline', connection);
document.addEventListener('visibilitychange', () => { if (!document.hidden && db) run(refresh); });
connection();
(async () => {
  try { db = await openDatabase(); await refresh(); }
  catch (e) { message('기기 저장소를 열 수 없습니다. 브라우저 저장 권한을 확인하세요.'); $('editor').querySelector('button[type=submit]').disabled = true; }
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js').catch(() => message('오프라인 준비에 실패했습니다. 온라인에서 다시 열어 주세요.'));
  }
})();

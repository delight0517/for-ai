(function(root) {
  'use strict';
  const DAY = 86400000;
  const normalize = s => String(s ?? '').toLocaleLowerCase().normalize('NFKC').trim();
  function validate(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id ||
        raw.id.length > 160 || typeof raw.title !== 'string' || typeof raw.body !== 'string' ||
        raw.title.length > 200 || raw.body.length > 100000 ||
        !Number.isFinite(raw.createdAt) || !Number.isFinite(raw.updatedAt) ||
        raw.createdAt < 0 || raw.updatedAt < raw.createdAt ||
        !(raw.expiresAt === null || Number.isFinite(raw.expiresAt))) throw Error('잘못된 기록 형식');
    return {id: raw.id, title: raw.title, body: raw.body,
      tags: Array.isArray(raw.tags) ? raw.tags.filter(t => typeof t === 'string').slice(0, 12).map(t => t.slice(0, 40)) : [],
      priority: [1,2,3].includes(raw.priority) ? raw.priority : 2,
      confirmed: raw.confirmed === true, createdAt: raw.createdAt, updatedAt: raw.updatedAt,
      expiresAt: raw.expiresAt};
  }
  const expired = (n, now) => !n.confirmed && n.expiresAt !== null && n.expiresAt <= now;
  function select(notes, query, now = Date.now(), showExpired = false) {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    return notes.filter(n => (showExpired || !expired(n, now)) &&
      terms.every(t => normalize([n.title,n.body,...n.tags].join(' ')).includes(t)))
      .sort((a,b) => b.priority-a.priority || Number(b.confirmed)-Number(a.confirmed) || b.updatedAt-a.updatedAt || a.id.localeCompare(b.id));
  }
  function parseBackup(text) {
    const data = JSON.parse(text);
    if (!data || data.format !== 'for-ai-lite-v1' || !Array.isArray(data.notes) || data.notes.length > 10000)
      throw Error('지원하지 않는 백업 형식');
    const notes = data.notes.map(validate);
    if (new Set(notes.map(n => n.id)).size !== notes.length) throw Error('중복 기록 ID');
    return notes;
  }
  function buildContext(notes, now = Date.now(), budget = 6000) {
    if (!Number.isInteger(budget) || budget < 1) return '';
    const ranked = select(notes, '', now).sort((a,b) =>
      Number(b.confirmed)-Number(a.confirmed) || b.priority-a.priority || b.updatedAt-a.updatedAt);
    const parts = [];
    let used = 0;
    for (const n of ranked) {
      const part = '[기록] ' + n.title + (n.tags.length ? ' · ' + n.tags.join(', ') : '') + '\n' + n.body;
      const extra = (parts.length ? 2 : 0) + part.length;
      if (used + extra > budget) continue;
      parts.push(part); used += extra;
    }
    return parts.join('\n\n');
  }
  const api = {DAY, validate, expired, select, parseBackup, buildContext};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ForAiCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

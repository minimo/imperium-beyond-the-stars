// セーブデータの置き場所 (ブラウザー内の IndexedDB)。一覧に出す要約と本体を別の棚に置き、必ず一緒に書き換える
// 保存する状態の形 (World や艦・艦隊などの項目) を変えて古いセーブを読めなくしたら VERSION を上げる
export const VERSION = 1, SLOTS = ['auto', '1', '2', '3', '4', '5'], slotName = k => k === 'auto' ? 'オートセーブ' : `スロット${k}`;
const wait = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
export class Saves {
  constructor() {
    this.list = {}; this.db = null; this.broken = false;
    this.ready = (async () => { const q = indexedDB.open('imperium-beyond-the-stars', 1); q.onupgradeneeded = () => { q.result.createObjectStore('info'); q.result.createObjectStore('data'); }; this.db = await wait(q); await this.scan(); })().catch(e => { this.broken = true; console.warn('セーブを使えない', e); });
  }
  async scan() { const s = this.db.transaction('info').objectStore('info'), [k, v] = await Promise.all([wait(s.getAllKeys()), wait(s.getAll())]); this.list = Object.fromEntries(k.map((k, i) => [k, v[i]])); }
  // 読み込めるセーブの置き場所。新しい順
  get recent() { return SLOTS.filter(k => this.usable(k)).sort((a, b) => this.list[b].at - this.list[a].at); }
  usable(k) { return this.list[k]?.v === VERSION; }
  // fill(put) は put(状態) をその場で呼ぶ。状態は put の中で複製される
  write(k, info, fill) {
    return new Promise((ok, no) => {
      if (!this.db) throw new Error('保存先を開けない'); info = { ...info, v: VERSION, at: Date.now() }; const t = this.db.transaction(['info', 'data'], 'readwrite'); t.oncomplete = () => { this.list[k] = info; ok(); }; t.onabort = () => no(t.error || new Error('中断された'));
      try { t.objectStore('info').put(info, k); fill(o => t.objectStore('data').put(o, k)); } catch (e) { t.onabort = null; t.abort(); no(e); }
    });
  }
  async read(k) { if (!this.db) throw new Error('保存先を開けない'); if (!this.usable(k)) throw new Error(this.list[k] ? '別の版のセーブ' : 'セーブがない'); const o = await wait(this.db.transaction('data').objectStore('data').get(k)); if (!o) throw new Error('セーブがない'); return o; }
}

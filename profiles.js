/* てがき版・よみ版 共通：つかう人の 切り替え（きょうだいで 1台を つかうとき）
 * 1人目（id=1）は これまでの 保存キーを そのまま つかうので、前の きろくは 引きつがれる。
 * 2人目からは「p2:history」のように 分けて 保存する。どの アプリ よりも 先に 読みこむ。 */
'use strict';
const PROFILE_KEYS = ['history', 'favorites', 'review', 'stats', 'days', 'standardExplanation', 'testGrade', 'leftHanded', 'yomiMaxGrade', 'yomiInputMode', 'drillSet', 'drillBest', 'drillInput', 'drillMode', 'drillGrade', 'drillSrc', 'drillCount', 'drillSeen', 'drillMiss', 'drillSpeed'];
const PROFILE_MAX = 6;

const Profiles = {
  raw(key) { try { return localStorage.getItem(key); } catch { return null; } },
  put(key, v) { try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, v); } catch { /* 保存できない環境 */ } },
  list() {
    try {
      const l = JSON.parse(this.raw('profiles') || '[]');
      if (l.length) return l;
    } catch { /* こわれていたら 作りなおす */ }
    return [{ id: 1, name: 'じぶん', grade: 0 }];
  },
  save(list) { this.put('profiles', JSON.stringify(list)); },
  key(k, id = this.id) { return id === 1 ? k : `p${id}:${k}`; },
  get current() { return this.list().find((p) => p.id === this.id) || this.list()[0]; },
  add(name, grade) {
    const list = this.list();
    const id = Math.max(...list.map((p) => p.id)) + 1;
    this.save([...list, { id, name, grade }]);
    return id;
  },
  update(id, name, grade) {
    this.save(this.list().map((p) => (p.id === id ? { id, name, grade } : p)));
    this.put(this.key('testGrade', id), null);   // テストの 学年は、あたらしい 学年から
  },
  remove(id) {
    const list = this.list().filter((p) => p.id !== id);
    if (!list.length) return;
    PROFILE_KEYS.forEach((k) => this.put(this.key(k, id), null));
    this.save(list);
    if (id === this.id) this.use(list[0].id);
  },
  use(id) { this.put('profileId', String(id)); this.id = id; },
};
// ひらいている あいだは 同じ人（ほかの タブで 切り替えても まざらない）
Profiles.id = (() => {
  const id = +(Profiles.raw('profileId') || 1);
  return Profiles.list().some((p) => p.id === id) ? id : Profiles.list()[0].id;
})();

// いまの人の 保存場所
const LS = {
  get(k, id) { return Profiles.raw(Profiles.key(k, id)); },
  set(k, v) { Profiles.put(Profiles.key(k), v); },
  json(k, fallback, id) { try { return JSON.parse(this.get(k, id) || 'null') || fallback; } catch { return fallback; } },
};

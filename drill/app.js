/* テストたいさく：学校の テストと 同じ 形の よみ・かき・まとめ 問題 */
'use strict';
const $ = (s) => document.querySelector(s);
const S = { norm: null };                 // handwriting.js の recognize が 見る お手本
const SETS = { kanji: null, kana: null }; // お手本は 漢字と ひらがなで 分ける

const store = {
  get(k, fallback) { return LS.json(k, fallback); },
  set(k, v) { try { LS.set(k, JSON.stringify(v)); } catch { /* 保存できない環境 */ } },
};

/* ---------------- 認識（お手本を 切り替える） ---------------- */
function recognizeIn(set, strokes, limit) {
  S.norm = set.norm;
  if (set.cache) Object.assign(recogCache, set.cache);
  const out = recognize(strokes, limit);
  set.cache = { ...recogCache };
  return out;
}

/* ---------------- ひらがなの ゛゜小 ---------------- */
const DAKU_FROM = 'かきくけこさしすせそたちつてとはひふへほ';
const DAKU_TO = 'がぎぐげござじずぜぞだぢづでどばびぶべぼ';
const HANDAKU_FROM = 'はひふへほ', HANDAKU_TO = 'ぱぴぷぺぽ';
const SMALL_FROM = 'あいうえおつやゆよわ', SMALL_TO = 'ぁぃぅぇぉっゃゅょゎ';
function modify(c, kind) {
  const [from, to] = kind === 'daku' ? [DAKU_FROM, DAKU_TO] : kind === 'handaku' ? [HANDAKU_FROM, HANDAKU_TO] : [SMALL_FROM, SMALL_TO];
  if (to.includes(c)) return from[to.indexOf(c)];
  const pairs = [[DAKU_TO, DAKU_FROM], [HANDAKU_TO, HANDAKU_FROM], [SMALL_TO, SMALL_FROM]];
  let base = c;
  for (const [t, f] of pairs) if (t.includes(c)) base = f[t.indexOf(c)];
  const i = from.indexOf(base);
  return i < 0 ? c : to[i];
}

/* ---------------- 問題 ---------------- */
function parse(line, type, set) {
  const [, pre, kanji, yomi, post] = line.match(/^(.*)\[(.+)\|(.+)\](.*)$/);
  return { line, type, set: set.id, pre, kanji, yomi, post, key: [...kanji].find((c) => set.kanji.includes(c)) };
}
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const YOMI_BOXES = Math.max(...DRILL_SETS.flatMap((s) => s.yomi.map((l) => l.match(/\|(.+)\]/)[1].length)));
const Q = { list: [], i: 0, results: [], cells: [], sel: 0, type: 'yomi', setId: null, retry: false };

const chosenSets = () => (Q.setId === 'all' ? DRILL_SETS : DRILL_SETS.filter((s) => s.id === Q.setId));
const questionsOf = (type) => chosenSets().flatMap((s) => s[type].map((l) => parse(l, type, s)));

function makeList(type) {
  if (type !== 'mix') return shuffle(questionsOf(type)).slice(0, 10);
  // まとめ：同じ 漢字の ことばが かさならないように、よみ9・かき9
  const yomi = shuffle(questionsOf('yomi')).slice(0, 9);
  const used = new Set(yomi.map((q) => q.kanji));
  const rest = shuffle(questionsOf('kaki'));
  const kaki = [...rest.filter((q) => !used.has(q.kanji)), ...rest.filter((q) => used.has(q.kanji))].slice(0, 9);
  return [...yomi, ...kaki];
}
const passLine = (n) => (n === 18 ? 15 : Math.ceil(n * 0.8));

function show(id) {
  for (const v of ['menuView', 'quizView', 'endView']) $('#' + v).hidden = v !== id;
  $('#toMenu').hidden = id === 'menuView';
  window.scrollTo(0, 0);
}

function renderMenu() {
  const sets = [...DRILL_SETS.map((s) => ({ id: s.id, label: s.kanji })), { id: 'all', label: 'ぜんぶから' }];
  $('#sets').innerHTML = sets.map((s) => `<button data-set="${s.id}" aria-pressed="${s.id === Q.setId}">${s.label}</button>`).join('');
  const best = store.get('drillBest', {});
  const names = { yomi: 'よみ', kaki: 'かき', mix: 'まとめ' };
  const b = Object.keys(names).filter((t) => best[`${Q.setId}:${t}`]).map((t) => `${names[t]} ${best[`${Q.setId}:${t}`]}`);
  $('#best').textContent = b.length ? `いままでの いちばん：${b.join('　')}` : '';
}

function start(type, list) {
  Q.type = type; Q.retry = !!list;
  Q.list = list || makeList(type);
  Q.i = 0; Q.results = [];
  show('quizView');
  renderQuestion();
}

/* ---------------- 1もん ---------------- */
function renderQuestion() {
  const q = Q.list[Q.i];
  const yomi = q.type === 'yomi';
  $('#progress').textContent = `${Q.i + 1} / ${Q.list.length} もん`;
  $('#task').textContent = yomi ? '線の ことばの よみを ひらがなで 書こう（左の マスから）' : '線の ことばを 漢字で 書こう';
  const s = $('#sentence');
  s.textContent = '';
  const u = document.createElement('u');
  u.textContent = yomi ? q.kanji : q.yomi;
  s.append(q.pre, u, q.post);
  // かき：字の 数だけ。よみ：長さが ヒントに ならないように いつも 同じ 数（いちばん 長い こたえに 合わせる）
  const key = Q.input === 'key';
  const n = key ? 0 : yomi ? YOMI_BOXES : [...q.kanji].length;
  const box = $('#boxes');
  box.textContent = '';
  box.hidden = key;
  $('#keyArea').hidden = !key;
  Q.cells.forEach((c) => clearTimeout(c.timer));
  Q.cells = [];
  Q.done = false;
  for (let i = 0; i < n; i++) Q.cells.push(makeCell(box, i, yomi ? null : [...q.kanji][i]));
  Q.sel = 0;
  $('#result').hidden = true;
  $('#tools').hidden = key;
  $('#check').hidden = false;
  $('#next').hidden = true;
  $('#fix').hidden = true;
  if (key) {
    const input = $('#keyInput');
    input.value = '';
    input.readOnly = false;
    $('#keyHelp').textContent = yomi ? 'ひらがなで 入れて Enter（ローマ字でも OK）' : '漢字に へんかんして、もういちど Enter';
    $('#check').disabled = true;
    input.focus({ preventScroll: true });
  } else { renderCells(); fitBoxes(); }
}

// 手書きの マスは、画面に 入る いちばん 大きい 大きさに する
function fitBoxes() {
  const box = $('#boxes');
  if ($('#quizView').hidden || box.hidden || !Q.cells.length) return;
  const n = Q.cells.length, gap = 10;
  box.style.maxWidth = '';
  const W = box.clientWidth - 8;
  const below = $('.d-bottom').offsetHeight + 40;   // こたえあわせ後の 表示の 分も のこす
  const H = window.innerHeight - (box.getBoundingClientRect().top + window.scrollY) - below;
  let best = { size: 0, cols: n };
  for (const cols of [n, Math.ceil(n / 2)]) {
    const rows = Math.ceil(n / cols);
    const size = Math.min((W - gap * (cols - 1)) / cols, (H - gap * (rows - 1)) / rows, 560);
    if (size > best.size) best = { size, cols };
  }
  // 画面が ひくい（よこ向きの スマホなど）ときは、たて スクロールを ゆるして 大きさを たもつ
  const size = Math.floor(Math.max(best.size, Math.min(140, (W - gap * (best.cols - 1)) / best.cols)));
  box.style.setProperty('--box', `${size}px`);
  box.style.maxWidth = `${best.cols * size + (best.cols - 1) * gap + 8}px`;
}

/* ---------------- 外つけキーボード ---------------- */
const toHira = (s) => s.normalize('NFKC').replace(/\s/g, '').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
function keyAnswer(type) {
  const v = toHira($('#keyInput').value);
  if (type !== 'yomi') return $('#keyInput').value.replace(/\s/g, '');
  return romaToHira(v.toLowerCase()).replace(/n$/, 'ん');
}

function setInput(mode) {
  Q.input = mode === 'key' ? 'key' : 'hand';
  LS.set('drillInput', Q.input);
  $('#inputMode').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.input === Q.input)));
}

function makeCell(box, i, expected) {
  const el = document.createElement('div');
  el.className = 'pad d-box';
  el.innerHTML = `<svg class="grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="50" y1="0" x2="50" y2="100"/><line x1="0" y1="50" x2="100" y2="50"/></svg>
    <canvas aria-label="${i + 1}文字目の マス"></canvas><span class="d-read"></span>`;
  box.append(el);
  const isKana = !expected || /[ぁ-ん]/.test(expected);
  const cell = { el, expected, set: isKana ? SETS.kana : SETS.kanji, isKana, cands: [], char: '', timer: null, dirty: false };
  cell.pad = new HandCanvas(el.querySelector('canvas'), {
    onChange: () => {
      clearTimeout(cell.timer);
      cell.dirty = true;
      if (!cell.pad.strokes.length) { read(cell); return; }
      cell.timer = setTimeout(() => read(cell), 600);
    },
  });
  el.addEventListener('pointerdown', () => {
    if (Q.done) return;
    Q.cells.forEach((c) => { if (c !== cell) read(c); });
    Q.sel = i;
    renderCells();
  }, true);
  return cell;
}

// 書いた大きさ（小さく 書いた や・ゆ・よ・つ を 小さい字に する）
function sizeOf(cell) {
  const p = cell.pad.strokes.flat();
  if (!p.length) return 0;
  const xs = p.map((a) => a[0]), ys = p.map((a) => a[1]);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}
function read(cell) {
  clearTimeout(cell.timer); cell.timer = null;
  if (!cell.dirty || Q.done) return;
  cell.dirty = false;
  cell.cands = cell.pad.strokes.length ? recognizeIn(cell.set, cell.pad.strokes, 6) : [];
  let c = cell.cands[0] || '';
  if (cell.isKana && c && 'やゆよつ'.includes(c) && Q.cells.indexOf(cell) > 0) {
    const biggest = Math.max(0, ...Q.cells.filter((x) => x !== cell && x.pad.strokes.length).map(sizeOf));
    if (sizeOf(cell) < biggest * 0.6) c = modify(c, 'small');
  }
  cell.char = c;
  renderCells();
}

function renderCells() {
  const yomi = Q.list[Q.i].type === 'yomi';
  Q.cells.forEach((c, i) => {
    c.el.classList.toggle('active', !Q.done && i === Q.sel);
    // かきの テストは、こたえあわせまで よみとった 字を 見せない（こたえの ヒントに しない）
    c.el.querySelector('.d-read').textContent = yomi || Q.done ? c.char : '';
  });
  const c = Q.cells[Q.sel];
  $('#cands').innerHTML = yomi ? c.cands.map((k) => `<button data-k="${k}" class="${k === c.char ? 'first' : ''}">${k}</button>`).join('') : '';
  $('#mods').querySelectorAll('button').forEach((b) => {
    b.hidden = !yomi && b.dataset.mod !== 'clear';
    b.disabled = b.dataset.mod === 'clear' ? !c.pad.strokes.length : !c.char;
  });
  $('#check').disabled = !Q.cells.some((x) => x.pad.strokes.length);
}

/* ---------------- こたえあわせ ---------------- */
// 漢字は、いちばん近い字か、画数が あっていて 3番目までに 入れば ○
function cellOk(c) {
  if (c.isKana) return c.char === c.expected || (!/[ぁぃぅぇぉっゃゅょ]/.test(c.expected) && c.cands[0] === c.expected);
  const i = c.cands.indexOf(c.expected);
  return i === 0 || (i > 0 && i < 3 && c.pad.strokes.length === c.set.norm[c.expected].length);
}

function check() {
  if (Q.done) return;
  const key = Q.input === 'key';
  if (key && !keyAnswer(Q.list[Q.i].type)) return;
  Q.cells.forEach(read);
  const q = Q.list[Q.i];
  let ok;
  if (key) { ok = keyAnswer(q.type) === (q.type === 'yomi' ? q.yomi : q.kanji); $('#keyInput').readOnly = true; }
  else if (q.type === 'yomi') ok = Q.cells.map((c) => c.char).join('') === q.yomi;
  else {
    Q.cells.forEach((c) => {
      // 送りがなは、お手本が 3番目までに あれば その字と みなす
      if (c.isKana && c.cands.slice(0, 3).includes(c.expected)) c.char = c.expected;
      if (!c.isKana && cellOk(c)) c.char = c.expected;
      c.el.classList.add(cellOk(c) ? 'ok' : 'ng');
    });
    ok = Q.cells.every(cellOk);
  }
  Q.done = true;
  Q.cells.forEach((c) => { c.pad.disabled = true; });
  Q.results[Q.i] = ok;
  if (!key) renderCells();
  $('#tools').hidden = true;
  $('#check').hidden = true;
  $('#next').hidden = false;
  showResult();
  if (key) $('#next').focus({ preventScroll: true });
}

function showResult() {
  const q = Q.list[Q.i], ok = Q.results[Q.i];
  const r = $('#result');
  r.hidden = false;
  r.innerHTML = `<div class="mark">${ok ? '⭕️' : '✖️'}</div><div>こたえ：<b></b></div>`;
  r.querySelector('b').textContent = q.type === 'yomi' ? q.yomi : q.kanji;
  // 読みとりの まちがいは、おうちの人や 本人が 直せる
  $('#fix').hidden = false;
  $('#fix').textContent = ok ? '✖️ に なおす' : '⭕️ に なおす';
  $('#next').textContent = Q.i + 1 < Q.list.length ? 'つぎへ →' : 'けっかを 見る';
}

// テストで まちがえた 字は、じしょの「にがて」にも 入れる
function toReview(k) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const due = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  store.set('review', [{ k, step: 0, due }, ...store.get('review', []).filter((x) => x.k !== k)]);
}

function finish() {
  const n = Q.list.length, got = Q.results.filter(Boolean).length;
  const missed = Q.list.filter((_, i) => !Q.results[i]);
  [...new Set(missed.map((q) => q.key))].forEach(toReview);
  show('endView');
  $('#score').textContent = `${n}もん中 ${got}もん`;
  $('#pass').textContent = got >= passLine(n) ? '💮 合かく！ よく できました' : `合かくまで あと ${passLine(n) - got}もん`;
  if (Q.retry) $('#pass').textContent = missed.length ? 'もういちど やってみよう' : '💮 ぜんぶ できた！';
  $('#miss').textContent = '';
  for (const q of missed) {
    const li = document.createElement('li');
    li.textContent = `${q.pre}${q.kanji}（${q.yomi}）${q.post}`;
    $('#miss').append(li);
  }
  $('#retry').hidden = !missed.length;
  $('#retry').onclick = () => start(Q.type, shuffle(missed));
  if (!Q.retry) {
    const best = store.get('drillBest', {});
    const key = `${Q.setId}:${Q.type}`;
    if (!best[key] || parseInt(best[key], 10) < got) store.set('drillBest', { ...best, [key]: `${got}/${n}` });
  }
}

/* ---------------- はじめ ---------------- */
async function main() {
  const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };
  try {
    const [kanji, kana] = await Promise.all([get('../data/strokes.json'), get('../data/kana-strokes.json')]);
    const toSet = (o) => ({ norm: Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'ゐ' && k !== 'ゑ').map(([k, v]) => [k, normalize(v)])), cache: null });
    SETS.kanji = toSet(kanji); SETS.kana = toSet(kana);
  } catch (err) {
    console.error(err);
    $('#loading').textContent = 'データを よみこめませんでした。もういちど ひらいてね。';
    return;
  }
  document.body.classList.toggle('lefty', LS.get('leftHanded') === '1');
  Q.setId = store.get('drillSet', DRILL_SETS[0].id);
  setInput(LS.get('drillInput'));
  $('#loading').hidden = true;
  renderMenu();
  show('menuView');

  $('#sets').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Q.setId = b.dataset.set; store.set('drillSet', Q.setId); renderMenu();
  };
  document.querySelector('.d-types').onclick = (e) => { const b = e.target.closest('button'); if (b) start(b.dataset.type); };
  $('#cands').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Q.cells[Q.sel].char = b.dataset.k; renderCells();
  };
  $('#mods').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const c = Q.cells[Q.sel];
    if (b.dataset.mod === 'clear') { c.pad.clear(false); return; }
    read(c);
    c.char = modify(c.char, b.dataset.mod); renderCells();
  };
  $('#check').onclick = check;
  $('#keyInput').oninput = () => { $('#check').disabled = !$('#keyInput').value.trim(); };
  $('#keyInput').onkeydown = (e) => {
    // 漢字へんかんの かくていの Enter では こたえあわせ しない
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.repeat) return;
    e.preventDefault();
    check();
  };
  $('#inputMode').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.input === Q.input) return;
    setInput(b.dataset.input);
    // こたえあわせの あとは、つぎの もんだいから 切り替わる
    if (!$('#quizView').hidden && !Q.done) renderQuestion();
  };
  window.addEventListener('resize', fitBoxes);
  $('#fix').onclick = () => { Q.results[Q.i] = !Q.results[Q.i]; showResult(); };
  $('#next').onclick = () => { if (++Q.i < Q.list.length) renderQuestion(); else finish(); };
  $('#toMenu').onclick = $('#back').onclick = () => { renderMenu(); show('menuView'); };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => {});
}
main();

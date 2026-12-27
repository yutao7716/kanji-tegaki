/* テストたいさく：学校の テストと 同じ 形の よみ・かき・まとめ 問題
 * よみは ローマ字の タイピング（typing.js）、かきは 手書き（または キーボード） */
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

/* ---------------- 問題 ---------------- */
function parse(line, type, set) {
  const [, pre, kanji, yomi, post] = line.match(/^(.*)\[(.+)\|(.+)\](.*)$/);
  return { line, type, set: set.id, pre, kanji, yomi, post, key: [...kanji].find((c) => set.kanji.includes(c)) };
}
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const Q = { list: [], i: 0, results: [], cells: [], sel: 0, type: 'yomi', setId: null, retry: false, input: 'hand', done: false,
  romaji: '', tries: 0, guide: null };

const gradeSets = () => DRILL_SETS.filter((s) => s.grade === Q.grade);
const chosenSets = () => (Q.setId === `all${Q.grade}` ? gradeSets() : DRILL_SETS.filter((s) => s.id === Q.setId));
const questionsOf = (type, sets = chosenSets()) => sets.flatMap((s) => s[type].map((l) => parse(l, type, s)));

function makeList(type) {
  if (type === 'yomi') {
    if (Q.src === 'miss') return shuffle(yomiPool()).slice(0, Q.count);
    if (Q.src === 'okuri') {          // 同じ 字の ことばは つづけて 出す
      const list = [];
      for (const g of shuffle(okuriGroups(chosenSets()))) {
        if (list.length >= Q.count) break;
        list.push(...shuffle(g));
      }
      return list;
    }
    return pickUnseen(yomiGroups(), Q.count);
  }
  if (type !== 'mix') return shuffle(questionsOf(type)).slice(0, 10);
  // まとめ：よみ9・かき9。組を 1つ えらんだ ときは、となりの 組も あわせて、同じ 漢字が かさならない ように する
  let sets = chosenSets();
  if (sets.length === 1) {
    const all = gradeSets(), i = all.indexOf(sets[0]);
    sets = [sets[0], all[i + 1] || all[i - 1]];
  }
  const yomi = shuffle(questionsOf('yomi', sets)).slice(0, 9);
  const used = new Set(yomi.map((q) => q.key));
  const rest = shuffle(questionsOf('kaki', sets));
  const kaki = [...rest.filter((q) => !used.has(q.key)), ...rest.filter((q) => used.has(q.key))].slice(0, 9);
  return [...yomi, ...kaki];
}
// よみの 問題：ぶんしょう（DRILL_SETS）と、音よみ・訓よみの ことば（DRILL_WORDS）
function wordsOf(sets) {
  const chars = new Set(sets.flatMap((s) => [...s.kanji]));
  return (DRILL_WORDS[Q.grade] || []).filter(([c]) => chars.has(c)).map(([c, word, yomi, tag]) => {
    const alts = yomi.split('|');
    return { type: 'yomi', pre: '', kanji: word, yomi: alts[0], alts, post: '', key: c, tag };
  });
}
// 文の 中の ことば（もう一方の 音・訓で 出す 文。sentences.js）
function sentencesOf(sets) {
  const chars = new Set(sets.flatMap((s) => [...s.kanji]));
  return (DRILL_SENTENCES[Q.grade] || []).filter(([c]) => chars.has(c)).map(([c, line, yomi, tag]) => {
    const [, pre, kanji, post] = line.match(/^(.*)\[(.+)\](.*)$/);
    const alts = yomi.split('|');
    return { type: 'yomi', pre, kanji, yomi: alts[0], alts, post, key: c, tag };
  });
}
// 送りがな：同じ 字で 送りがなの ちがう ことばが 2つ 以上 ある もの（生きる・生まれる…）
function okuriGroups(sets) {
  const groups = new Map();
  for (const q of wordsOf(sets)) {
    if (q.tag !== '訓' || q.kanji[0] !== q.key || !/^[ぁ-ん]+$/.test(q.kanji.slice(1))) continue;
    if (!groups.has(q.key)) groups.set(q.key, []);
    groups.get(q.key).push(q);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}
// まちがい直し：よみで まちがえた 問題を 学年ごとに とっておく。1回目で 正しく 打てたら 消える
const missList = () => store.get('drillMiss', []);
const missOf = (grade) => missList().filter((m) => m.grade === grade).map((m) => m.q);
function recordMiss(q, ok, first) {
  const rest = missList().filter((m) => !(m.grade === Q.grade && idOf(m.q) === idOf(q)));
  if (!ok) store.set('drillMiss', [{ grade: Q.grade, q }, ...rest].slice(0, 300));
  else if (first) store.set('drillMiss', rest);
}
// 出題の もと。文の 問題を 先に、ことばだけの 問題は そのあと
function yomiGroups() {
  const sets = chosenSets();
  if (Q.src === 'miss') return [missOf(Q.grade)];
  if (Q.src === 'okuri') return [okuriGroups(sets).flat()];
  const sentences = [...questionsOf('yomi', sets), ...sentencesOf(sets)];
  if (Q.src === 'text') return [sentences];
  const shown = new Set(sentences.map((q) => q.kanji));
  const words = wordsOf(sets).filter((q) => !shown.has(q.kanji));
  if (Q.src === 'all') return [sentences, words];
  const tag = Q.src === 'on' ? '音' : '訓';
  return [sentencesOf(sets).filter((q) => q.tag === tag), words.filter((q) => q.tag === tag)];
}
const yomiPool = () => yomiGroups().flat();
// まだ 出していない 問題を 先に 出す（くりかえすと ぜんぶ 出る）
const idOf = (q) => `${q.pre}[${q.kanji}]${q.post}`;
function pickUnseen(groups, n) {
  const pool = groups.flat();
  const seen = new Set(store.get('drillSeen', []));
  const list = groups.flatMap((g) => shuffle(g.filter((q) => !seen.has(idOf(q))))).slice(0, n);
  if (list.length < n) {
    pool.forEach((q) => seen.delete(idOf(q)));   // ひとまわり したら はじめから
    const have = new Set(list.map(idOf));
    list.push(...shuffle(pool.filter((q) => !have.has(idOf(q)))).slice(0, n - list.length));
  }
  list.forEach((q) => seen.add(idOf(q)));
  store.set('drillSeen', [...seen]);
  return shuffle(list);
}
const bestKey = () => `${Q.setId}:${Q.type}${Q.type === 'yomi' ? `:${Q.src}:${Q.count}` : ''}`;

const passLine = (n) => (n === 18 ? 15 : Math.ceil(n * 0.8));

function show(id) {
  for (const v of ['menuView', 'quizView', 'endView']) $('#' + v).hidden = v !== id;
  $('#toMenu').hidden = id === 'menuView';
  window.scrollTo(0, 0);
}

const MODE_INFO = {
  yomi: 'ローマ字《じ》で打《う》つテスト。8割《わり》で合格《ごうかく》。2回《かい》間違《まちが》えると指《ゆび》の案内《あんない》が出《で》るよ',
  kaki: '漢字《かんじ》を書《か》くテスト。10問《もん》・合格《ごうかく》8問《もん》',
  mix: '読《よ》み9問《もん》（ローマ字《じ》）と書《か》き9問《もん》。合格《ごうかく》15問《もん》',
};
function renderMenu() {
  $('#grades').innerHTML = [1, 2, 3, 4, 5, 6].map((g) => `<button data-grade="${g}" aria-pressed="${g === Q.grade}">${g}年《ねん》</button>`).join('');
  const sets = [...gradeSets().map((s) => ({ id: s.id, label: s.kanji })), { id: `all${Q.grade}`, label: `${Q.grade}年《ねん》全部《ぜんぶ》から` }];
  // 学年を かえた ときは、その 学年の はじめの 組
  if (!sets.some((s) => s.id === Q.setId)) Q.setId = sets[0].id;
  $('#sets').innerHTML = sets.map((s) => `<button data-set="${s.id}" aria-pressed="${s.id === Q.setId}">${s.label}</button>`).join('');
  $('#modes').querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.type === Q.type)));
  $('#modeInfo').textContent = MODE_INFO[Q.type];
  $('#yomiOpts').hidden = Q.type !== 'yomi';
  $('#srcs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.src === Q.src)));
  $('#counts').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.count === Q.count)));
  const best = Q.src === 'miss' && Q.type === 'yomi' ? null : store.get('drillBest', {})[bestKey()];
  const info = [];
  const count = Q.type === 'yomi' ? yomiPool().length : 1;
  if (Q.type === 'yomi') {
    info.push(Q.src === 'miss' ? (count ? `${Q.grade}年《ねん》の間違《まちが》えた問題《もんだい》：${count}問《もん》` : `${Q.grade}年《ねん》の間違《まちが》えた問題《もんだい》はまだないよ`)
      : count ? `この範囲《はんい》の読《よ》み問題《もんだい》：${count}問《もん》` : 'この組《くみ》にはないよ。「全部《ぜんぶ》から」を選《えら》んでね');
  }
  $('#startBtn').disabled = !count;
  if (best) info.push(`今《いま》までの一番《いちばん》：${best}`);
  const fast = Q.type === 'yomi' && Q.src !== 'miss' && store.get('drillSpeed', {})[bestKey()];
  if (fast) info.push(`ベスト ${fast.rank}ランク・${fast.time.toFixed(1)}秒《びょう》・${fast.acc}%`);
  $('#best').textContent = info.join('　');
}

function start(type, list) {
  Q.type = type; Q.retry = !!list;
  Q.list = list || makeList(type);
  Q.i = 0; Q.results = [];
  statReset();
  show('quizView');
  renderQuestion();
}

/* ---------------- 1もん ---------------- */
const isYomi = () => Q.list[Q.i].type === 'yomi';

function renderQuestion() {
  const q = Q.list[Q.i];
  const yomi = q.type === 'yomi';
  $('#progress').textContent = `${Q.i + 1} / ${Q.list.length} 問《もん》`;
  const okuri = yomi && Q.src === 'okuri' && Q.type === 'yomi';
  $('#task').textContent = okuri ? `送《おく》りがなをよく見《み》て「${q.key}」の読《よ》みを打《う》とう`
    : yomi ? `線《せん》の言葉《ことば》${q.tag ? `（${q.tag === '音' ? '音《おん》' : '訓《くん》'}読《よ》み）` : ''}の読《よ》みをローマ字《じ》で打《う》とう` : '線《せん》の言葉《ことば》を漢字《かんじ》で書《か》こう';
  const s = $('#sentence');
  s.textContent = '';
  const u = document.createElement('u');
  u.textContent = yomi ? q.kanji : q.yomi;
  s.append(q.pre, u, q.post);
  const key = !yomi && Q.input === 'key';
  Stat.hi = 0;
  statResume();
  Q.cells.forEach((c) => clearTimeout(c.timer));
  Q.cells = []; Q.sel = 0; Q.done = false; Q.romaji = ''; Q.tries = 0; Q.guide = null;
  const box = $('#boxes');
  box.textContent = '';
  box.hidden = yomi || key;
  $('#inputMode').hidden = yomi;
  $('#keyArea').hidden = !key;
  $('#romaArea').hidden = !yomi;
  $('#mods').hidden = yomi || key;
  $('#result').hidden = true;
  $('#chart').hidden = true;
  $('#check').hidden = false;
  $('#next').hidden = true;
  $('#fix').hidden = true;
  if (yomi) {
    $('#romaHelp').hidden = false;
    renderTyping();
  } else if (key) {
    const input = $('#keyInput');
    input.value = '';
    input.readOnly = false;
    $('#check').disabled = true;
    input.focus({ preventScroll: true });
  } else {
    [...q.kanji].forEach((ch, i) => Q.cells.push(makeCell(box, i, ch)));
    renderCells();
    fitBoxes();
  }
}

// 手書きの マスは、画面に 入る いちばん 大きい 大きさに する
function fitBoxes() {
  const box = $('#boxes');
  if ($('#quizView').hidden || box.hidden || !Q.cells.length) return;
  const n = Q.cells.length, gap = 10;
  box.style.maxWidth = '';
  const view = $('#quizView');
  view.style.justifyContent = 'flex-start';   // マスの 大きさは 上づめの 位置で はかる
  const W = box.clientWidth - 8;
  const below = $('.d-bottom').offsetHeight + (window.innerWidth < 600 ? 80 : 40);   // せまい 画面は こたえと ボタンが 2段   // こたえあわせ後の 表示の 分も のこす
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
  view.style.justifyContent = '';
}

/* ---------------- かき：外つけキーボード ---------------- */
const keyAnswer = () => $('#keyInput').value.replace(/\s/g, '');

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

function read(cell) {
  clearTimeout(cell.timer); cell.timer = null;
  if (!cell.dirty || Q.done) return;
  cell.dirty = false;
  cell.cands = cell.pad.strokes.length ? recognizeIn(cell.set, cell.pad.strokes, 6) : [];
  cell.char = cell.cands[0] || '';
  renderCells();
}

function renderCells() {
  Q.cells.forEach((c, i) => {
    c.el.classList.toggle('active', !Q.done && i === Q.sel);
    // こたえあわせまで よみとった 字を 見せない（こたえの ヒントに しない）
    c.el.querySelector('.d-read').textContent = Q.done ? c.char : '';
  });
  $('#erase').disabled = !Q.cells[Q.sel].pad.strokes.length;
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
  if (isYomi()) { checkTyping(); return; }
  const key = Q.input === 'key';
  if (key && !keyAnswer()) return;
  Q.cells.forEach(read);
  if (!key && !Q.cells.some((c) => c.pad.strokes.length)) return;
  const q = Q.list[Q.i];
  let ok;
  if (key) { ok = keyAnswer() === q.kanji; $('#keyInput').readOnly = true; }
  else {
    Q.cells.forEach((c) => {
      // 送りがなは、お手本が 3番目までに あれば その字と みなす
      if (c.isKana && c.cands.slice(0, 3).includes(c.expected)) c.char = c.expected;
      if (!c.isKana && cellOk(c)) c.char = c.expected;
      c.el.classList.add(cellOk(c) ? 'ok' : 'ng');
    });
    ok = Q.cells.every(cellOk);
  }
  finishQuestion(ok);
  if (!key) renderCells();
}

function finishQuestion(ok) {
  Q.done = true;
  Q.doneAt = Date.now();
  statPause();
  Q.cells.forEach((c) => { c.pad.disabled = true; });
  Q.results[Q.i] = ok;
  if (isYomi()) recordMiss(Q.list[Q.i], ok, !Q.tries);
  $('#mods').hidden = true;
  $('#check').hidden = true;
  $('#next').hidden = false;
  showResult();
  if (document.activeElement) document.activeElement.blur();
}

function showResult() {
  const q = Q.list[Q.i], ok = Q.results[Q.i];
  const r = $('#result');
  r.hidden = false;
  r.innerHTML = `<div class="mark">${ok ? '⭕️' : '✖️'}</div><div>答《こた》え：<b></b></div>`;
  r.querySelector('b').textContent = q.type === 'yomi' ? q.yomi : q.kanji;
  // 読みとりの まちがいは、おうちの人や 本人が 直せる
  $('#fix').hidden = q.type === 'yomi';   // ローマ字は 判定が はっきり しているので 直せない
  $('#fix').textContent = ok ? '✖️ に直《なお》す' : '⭕️ に直《なお》す';
  $('#next').textContent = Q.i + 1 < Q.list.length ? '次《つぎ》へ →' : '結果《けっか》を見《み》る';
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
  statResult(bestKey(), !Q.retry && Q.src !== 'miss');
  $('#score').textContent = `${n}問中《もんちゅう》 ${got}問《もん》`;
  $('#pass').textContent = got >= passLine(n) ? '💮 合格《ごうかく》！ よくできました' : `合格《ごうかく》まであと ${passLine(n) - got}問《もん》`;
  if (Q.retry) $('#pass').textContent = missed.length ? 'もう一度《いちど》やってみよう' : '💮 全部《ぜんぶ》できた！';
  $('#miss').textContent = '';
  for (const q of missed) {
    const li = document.createElement('li');
    li.textContent = `${q.pre}${q.kanji}（${q.yomi}）${q.post}`;
    $('#miss').append(li);
  }
  $('#retry').hidden = !missed.length;
  $('#retry').onclick = () => start(Q.type, shuffle(missed));
  if (!Q.retry && !(Q.type === 'yomi' && Q.src === 'miss')) {
    const best = store.get('drillBest', {});
    const key = bestKey();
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
    $('#loading').textContent = 'データを読《よ》み込《こ》めませんでした。もう一度《いちど》開《ひら》いてね。';
    return;
  }
  document.body.classList.toggle('lefty', LS.get('leftHanded') === '1');
  // はじめは、つかう人の 学年（中学生は 6年、きまって いなければ 2年）
  Q.grade = Math.min(6, +LS.get('drillGrade') || Profiles.current.grade || 2);
  Q.setId = store.get('drillSet', '');
  Q.src = ['all', 'on', 'kun', 'text', 'okuri', 'miss'].includes(LS.get('drillSrc')) ? LS.get('drillSrc') : 'text';
  Q.count = [10, 20, 30].includes(+LS.get('drillCount')) ? +LS.get('drillCount') : 10;
  setInput(LS.get('drillInput'));
  Q.type = MODE_INFO[LS.get('drillMode')] ? LS.get('drillMode') : 'yomi';
  $('#loading').hidden = true;
  renderMenu();
  show('menuView');

  $('#grades').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Q.grade = +b.dataset.grade; LS.set('drillGrade', String(Q.grade)); renderMenu();
  };
  $('#srcs').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Q.src = b.dataset.src; LS.set('drillSrc', Q.src); renderMenu();
  };
  $('#counts').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Q.count = +b.dataset.count; LS.set('drillCount', String(Q.count)); renderMenu();
  };
  $('#sets').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Q.setId = b.dataset.set; store.set('drillSet', Q.setId); renderMenu();
  };
  $('#modes').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    Q.type = b.dataset.type; LS.set('drillMode', Q.type); renderMenu();
  };
  $('#startBtn').onclick = () => { $('#startBtn').blur(); start(Q.type); };
  $('#erase').onclick = () => Q.cells[Q.sel].pad.clear(false);
  $('#check').onclick = check;
  $('#keyInput').oninput = () => { $('#check').disabled = !keyAnswer(); };
  $('#keyInput').onkeydown = (e) => {
    // 漢字へんかんの かくていの Enter では こたえあわせ しない
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.repeat) return;
    e.preventDefault();
    e.stopPropagation();
    check();
  };
  $('#inputMode').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    b.blur();
    if (b.dataset.input === Q.input) return;
    setInput(b.dataset.input);
    // こたえあわせの あとは、つぎの もんだいから 切り替わる
    if (!Q.done) renderQuestion();
  };
  setupTyping();
  window.addEventListener('resize', fitBoxes);
  $('#fix').onclick = () => { Q.results[Q.i] = !Q.results[Q.i]; showResult(); };
  $('#next').onclick = (e) => {
    if (e.detail && Date.now() - Q.doneAt < NEXT_WAIT) return;   // 2回 つづけて おした とき
    if (++Q.i < Q.list.length) renderQuestion(); else finish();
  };
  $('#toMenu').onclick = $('#back').onclick = () => { statPause(); renderMenu(); show('menuView'); };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js').catch(() => {});
}
main();

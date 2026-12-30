/* かんじ よみ じしょ（Web版）
 * ひらがなで よみを 入れると、その よみの 漢字・ことばを さがす（すべてブラウザの中で動く・通信しない）
 * デザイン・漢字カード・書き順・練習は「かんじ てがき じしょ」と共通
 */
'use strict';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const S = {
  furi: null, dict: {}, ordered: [], raw: {}, norm: {}, info: {}, antonyms: {}, idiomMap: {},
  selected: null, query: '', view: 'kanji', word: null, readings: {}, words: [], dictWords: [],
};

/* ---------------- 保存（りれき・おきにいり） ---------------- */
const Store = {
  get(key) { try { return JSON.parse(LS.get(key) || '[]'); } catch { return []; } },
  set(key, v) { try { LS.set(key, JSON.stringify(v)); } catch { /* 保存できない環境 */ } },
  record(k) { const h = this.get('history').filter((x) => x !== k); h.unshift(k); this.set('history', h.slice(0, 100)); },
  isFav(k) { return this.get('favorites').includes(k); },
  toggleFav(k) {
    let f = this.get('favorites');
    f = f.includes(k) ? f.filter((x) => x !== k) : [k, ...f];
    this.set('favorites', f);
  },
};

/* ---------------- 設定（かんたん／ふつう） ---------------- */
const Settings = {
  get standard() { try { return LS.get('standardExplanation') === '1'; } catch { return false; } },
  set standard(v) { try { LS.set('standardExplanation', v ? '1' : '0'); } catch { /* 保存できない環境 */ } },
};
Object.defineProperty(Settings, 'maxGrade', {
  get() { try { return +(LS.get('yomiMaxGrade') || 7); } catch { return 7; } },
  set(v) { try { LS.set('yomiMaxGrade', String(v)); } catch { /* 保存できない環境 */ } },
});
Object.defineProperty(Settings, 'inputMode', {
  get() { try { return LS.get('yomiInputMode') || 'keys'; } catch { return 'keys'; } },
  set(v) { try { LS.set('yomiInputMode', v); } catch { /* 保存できない環境 */ } },
});
Object.defineProperty(Settings, 'testGrade', {
  get() { try { return +(LS.get('testGrade') || Profiles.current.grade || 1); } catch { return 1; } },
  set(v) { try { LS.set('testGrade', String(v)); } catch { /* 保存できない環境 */ } },
});
const meaningOf = (x) => (Settings.standard ? (x.meaningStd || x.meaning) : x.meaning);

/* ---------------- 学年 ---------------- */
const GRADES = [1, 2, 3, 4, 5, 6, 7];
const gradeLabel = (g) => (g >= 7 ? '中学《ちゅうがく》・高校《こうこう》' : `${g}年生《ねんせい》`);
const gradeShort = (g) => (g >= 7 ? '中・高' : `${g}年`);

/* 手書きの 認識（recognize）と マス（HandCanvas）は handwriting.js */

/* ---------------- SVG（お手本の線） ---------------- */
function pathD(pts) {
  if (!pts.length) return '';
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q${pts[i][0]} ${pts[i][1]} ${mx} ${my}`;
  }
  const l = pts[pts.length - 1];
  return d + ` L${l[0]} ${l[1]}`;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
function animateStroke(path, duration) {
  const len = path.getTotalLength();
  path.style.strokeDasharray = `${len}`;
  path.style.strokeDashoffset = `${len}`;
  return path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration, fill: 'forwards', easing: 'linear' }).finished;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- 読み上げ ---------------- */
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = 0.85;
  speechSynthesis.speak(u);
}
function speechText(e) {
  const parts = [];
  if (e.onyomi.length) parts.push('おんよみは、' + e.onyomi.join('、'));
  if (e.kunyomi.length) parts.push('くんよみは、' + e.kunyomi.map((k) => k.replace(/[()]/g, '')).join('、'));
  parts.push('いみは、' + meaningOf(e));
  return parts.join('。');
}

/* ---------------- ひらがな入力 ---------------- */
// 五十音の列（たて1列 = 1つの行）。'' はあきマス
const KANA_COLS = [
  ['あ', 'い', 'う', 'え', 'お'], ['か', 'き', 'く', 'け', 'こ'], ['さ', 'し', 'す', 'せ', 'そ'],
  ['た', 'ち', 'つ', 'て', 'と'], ['な', 'に', 'ぬ', 'ね', 'の'], ['は', 'ひ', 'ふ', 'へ', 'ほ'],
  ['ま', 'み', 'む', 'め', 'も'], ['や', '', 'ゆ', '', 'よ'], ['ら', 'り', 'る', 'れ', 'ろ'],
  ['わ', 'を', 'ん', 'ー', ''],
];
const MOD_KEYS = [['゛', 'daku', '゛てん'], ['゜', 'handaku', '゜まる'], ['小', 'small', 'ちいさく']];

const DAKU_BASE = 'かきくけこさしすせそたちつてとはひふへほ';
const HA_ROW = 'はひふへほ';
const SMALL_BASE = 'あいうえおつやゆよわ';
const SMALL_ALT = 'ぁぃぅぇぉっゃゅょゎ';

// 最後の1文字に ゛ ゜ 小 をつける（もう一度おすと もどる）
function modifyLast(str, kind) {
  if (!str) return str;
  const c = str.slice(-1);
  const head = str.slice(0, -1);
  const code = c.charCodeAt(0);
  const plain = (x) => String.fromCharCode(x);
  // いまの文字の「もと」の文字を求める
  let base = c, state = 'none';
  if (DAKU_BASE.includes(plain(code - 1)) && !DAKU_BASE.includes(c)) { base = plain(code - 1); state = 'daku'; }
  if (HA_ROW.includes(plain(code - 2)) && !DAKU_BASE.includes(c) && state === 'none') { base = plain(code - 2); state = 'handaku'; }
  if (c === 'ゔ') { base = 'う'; state = 'daku'; }
  if (SMALL_ALT.includes(c)) { base = SMALL_BASE[SMALL_ALT.indexOf(c)]; state = 'small'; }
  let out = c;
  if (kind === 'daku') {
    if (state === 'daku') out = base;
    else if (DAKU_BASE.includes(base)) out = plain(base.charCodeAt(0) + 1);
    else if (base === 'う') out = 'ゔ';
  } else if (kind === 'handaku') {
    if (state === 'handaku') out = base;
    else if (HA_ROW.includes(base)) out = plain(base.charCodeAt(0) + 2);
  } else if (kind === 'small') {
    if (state === 'small') out = base;
    else if (SMALL_BASE.includes(base) && state === 'none') out = SMALL_ALT[SMALL_BASE.indexOf(base)];
  }
  return head + out;
}

function renderKeyboard() {
  const cols = KANA_COLS.map((col) => col.map((k) => (k
    ? `<button class="key" data-key="${k}">${k}</button>`
    : '<span class="key blank"></span>')).join(''));
  const mods = MOD_KEYS.map(([label, kind, aria]) => `<button class="key mod" data-mod="${kind}" aria-label="${aria}">${label}</button>`).join('')
    + '<button class="key mod del" data-mod="del" aria-label="1もじ けす">⌫</button><span class="key blank"></span>';
  $('#keyboard').innerHTML = cols.join('') + mods;
}

/* ---------------- 読みの さくいん ---------------- */
const isKanjiIn = (s) => [...s].some((c) => S.dict[c]);
const kanjiOf = kanjiIn;

function buildIndex() {
  S.readings = {};   // 漢字 → [{key, stem, kind, label}]
  for (const e of S.ordered) {
    const list = [];
    e.onyomi.forEach((r) => list.push({ key: toHira(r), stem: toHira(r), kind: 'on', label: r }));
    e.kunyomi.forEach((r) => list.push({ key: r.replace(/[()]/g, ''), stem: r.replace(/\(.*\)/, ''), kind: 'kun', label: r }));
    S.readings[e.kanji] = list;
  }
  // ことば（つかいかた・にた ことば・四字じゅくご・ことわざ）
  const seen = new Set();
  S.words = [];
  const add = (w) => {
    const id = w.text + '|' + w.reading;
    if (seen.has(id) || !isKanjiIn(w.text)) return;
    seen.add(id);
    S.words.push(w);
  };
  for (const w of S.special) add({ text: w.text, reading: w.reading, special: true });
  for (const e of S.ordered) {
    for (const x of [...e.examples, ...e.synonyms]) {
      const m = x.match(/^(.+)（(.+)）$/);
      if (m) add({ text: m[1], reading: m[2].replace(/[・ ]/g, ''), grade: e.grade });
    }
  }
  for (const i of Object.values(S.idiomMap).flat()) add({ text: i.text, reading: i.reading.replace(/[・ ]/g, ''), idiom: i });
  // 辞書の ことば（data/words.json が とどいてから）
  for (const [text, reading] of S.dictWords) add({ text, reading });
  // ことばの学年 ＝ ふくまれる漢字の いちばん上の学年
  S.words.forEach((w) => { w.grade = Math.max(...kanjiOf(w.text).map((k) => S.dict[k].grade)); });
}

// ことばは 多いので、画面を 出してから 読みこむ
async function loadWords(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    S.dictWords = await r.json();
    buildIndex();
    if (S.query) onQueryChange();
  } catch (err) { console.error(err); }   // なくても これまでの ことばは しらべられる
}

function searchKanji(q) {
  const exact = [], prefix = [];
  // 漢字で 入れたとき（ペンの 手書き入力や、変換した あと）は、その漢字を そのまま 見せる
  if (isKanjiIn(q)) return { exact: kanjiOf(q).map((k) => ({ k, r: S.readings[k].find((r) => r.kind === 'kun') || S.readings[k][0] })), prefix };
  for (const e of S.ordered) {
    if (e.grade > Settings.maxGrade) continue;
    const rs = S.readings[e.kanji];
    const hit = rs.filter((r) => r.key === q || r.stem === q);
    if (hit.length) { exact.push({ k: e.kanji, r: hit[0] }); continue; }
    const pre = rs.find((r) => r.key.startsWith(q));
    if (pre) prefix.push({ k: e.kanji, r: pre });
  }
  return { exact, prefix };
}

function searchWords(q) {
  if (isKanjiIn(q)) {
    const has = S.words.filter((w) => w.text.includes(q));
    return { exact: has.filter((w) => w.text === q), prefix: has.filter((w) => w.text !== q).sort((a, b) => a.text.length - b.text.length) };
  }
  const ws = S.words.filter((w) => w.grade <= Settings.maxGrade);
  const exact = ws.filter((w) => w.reading === q);
  const prefix = ws.filter((w) => w.reading !== q && w.reading.startsWith(q))
    .sort((a, b) => a.reading.length - b.reading.length || a.grade - b.grade);
  return { exact, prefix };
}

/* ---------------- メイン画面 ---------------- */
function searchInflected(q) {
  const out = [];
  for (const e of S.ordered) {
    if (e.grade > Settings.maxGrade) continue;
    for (const r of S.readings[e.kanji]) {
      if (r.kind !== 'kun' || r.key === r.stem) continue;
      if (inflectsTo(q, r.key)) { out.push({ k: e.kanji, r }); break; }
    }
  }
  return out;
}
// 「うんどうかい」→「うんどう」。まえから いちばん長く 合う よみ（3もじ いじょう）
function longestPrefix(q) {
  for (let n = q.length - 1; n >= 3; n--) {
    const p = q.slice(0, n);
    if (searchWords(p).exact.length || searchKanji(p).exact.length) return p;
  }
  return null;
}
function inflectedHtml(infl) {
  if (!infl.length) return '';
  return `<div class="group-title">元《もと》の形《かたち》はこれかな？</div><div class="cgrid">${infl.map(({ k, r }) => `<button class="cand kcand${k === S.selected ? ' selected' : ''}" data-k="${esc(k)}">
    <span class="ck">${esc(k)}</span><span class="cr kun">${esc(r.label.replace(/\(/, '（').replace(/\)/, '）'))}</span></button>`).join('')}</div>`;
}
function notFoundHtml(q) {
  const p = longestPrefix(q);
  return `<div class="card empty-card">「${esc(q)}」は みつからなかったよ。
    ${p ? `<p>「${esc(p)}」ならあるよ。</p><button class="chip sample" data-sample="${esc(p)}">${esc(p)}</button>` : '<p>読《よ》みを短《みじか》くすると見《み》つかるかも。</p>'}
    ${Settings.maxGrade < 7 ? '<p><button class="chip sample" data-allgrades>全部《ぜんぶ》の学年《がくねん》で探《さが》す</button></p>' : ''}</div>`;
}

const START_MSG = '読《よ》みをひらがなで入《い》れてね';
const SAMPLES = ['やま', 'はな', 'がっこう', 'うみ', 'そら', 'こう'];

function setQuery(v) {
  const shown = toKanaInput(v), q = toQuery(v);
  if ($('#kanaInput').value !== shown) $('#kanaInput').value = shown;
  S.query = q;
  onQueryChange();
}

function onQueryChange() {
  const q = S.query;
  // かんじが 0こで ことばが あるときは「ことば」を 見せる
  if (q) {
    const kr = searchKanji(q), wr = searchWords(q);
    const infl = kr.exact.length || wr.exact.length ? [] : searchInflected(q);
    const nK = kr.exact.length + kr.prefix.length + infl.length, nW = wr.exact.length + wr.prefix.length;
    if (!nK && nW) S.view = 'word';
    else if (nK && !nW) S.view = 'kanji';
    else S.view = wr.exact.length && (!kr.exact.length || (isKanjiIn(q) && [...q].length > 1)) ? 'word' : 'kanji';   // まえに見ていた タブに ひっぱられない
  } else S.view = 'kanji';
  $('#clearBtn').disabled = !q;
  $('#undoBtn').disabled = !q;
  renderResults();
}

function renderResults() {
  const q = S.query;
  const box = $('#results');
  $('#resultHead').hidden = !q;
  if (!q) {
    $('#resultTitle').textContent = '';
    box.innerHTML = `<div class="card welcome">
      <p>キーボードか手書《てが》きで<b>読《よ》み</b>を入《い》れると、その読《よ》みの漢字《かんじ》が出《で》てくるよ。</p>
      <p class="sub">試《ため》しに押《お》してみよう</p>
      <div class="chips">${SAMPLES.map((s) => `<button class="chip sample" data-sample="${s}">${s}</button>`).join('')}</div>
    </div>`;
    $('#message').textContent = START_MSG;
    return;
  }
  const kr = searchKanji(q);
  const wr = searchWords(q);
  const infl = kr.exact.length || wr.exact.length ? [] : searchInflected(q);
  const nK = kr.exact.length + kr.prefix.length + infl.length;
  const nW = wr.exact.length + wr.prefix.length;
  document.querySelectorAll('#resultTabs .tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.view === S.view);
    t.querySelector('.n').textContent = t.dataset.view === 'kanji' ? nK : nW;
  });

  if (!nK && !nW) {
    $('#resultTitle').textContent = `「${q}」`;
    box.innerHTML = notFoundHtml(q);
    $('#message').textContent = '読《よ》みを確《たし》かめてね';
    return;
  }
  if (S.view === 'kanji') {
    $('#resultTitle').textContent = isKanjiIn(q) ? `「${q}」の漢字《かんじ》` : kr.exact.length ? `「${q}」と読《よ》む漢字《かんじ》` : infl.length ? `「${q}」の漢字《かんじ》` : `「${q}」で始《はじ》まる読《よ》み`;
    const item = ({ k, r }) => `<button class="cand kcand${k === S.selected && !S.word ? ' selected' : ''}" data-k="${esc(k)}">
      <span class="ck">${esc(k)}</span><span class="cr ${r.kind}">${esc(r.kind === 'on' ? r.label : r.label.replace(/\(/, '（').replace(/\)/, '）'))}</span></button>`;
    let html = inflectedHtml(infl);
    if (kr.exact.length) html += `<div class="group-title">ぴったり（${kr.exact.length}字《じ》）</div><div class="cgrid">${kr.exact.map(item).join('')}</div>`;
    if (kr.prefix.length) {
      const shown = kr.prefix.slice(0, 120);
      html += `<div class="group-title">「${q}」で始《はじ》まる（${kr.prefix.length}字《じ》）</div><div class="cgrid">${shown.map(item).join('')}</div>`;
      if (kr.prefix.length > shown.length) html += `<p class="sub">他《ほか》にもあるよ。もっと入《い》れると絞《しぼ》れるよ</p>`;
    }
    box.innerHTML = html || `<div class="card empty-card">「${esc(q)}」と読《よ》む漢字《かんじ》は見《み》つからなかったよ。${Settings.maxGrade < 7 ? '<br>「全部《ぜんぶ》」にすると見《み》つかるかも。' : ''}</div>`;
    $('#message').textContent = nK ? '調《しら》べたい漢字《かんじ》を押《お》してね' : '読《よ》みを確《たし》かめてね';
  } else {
    $('#resultTitle').textContent = isKanjiIn(q) ? `「${q}」の言葉《ことば》` : wr.exact.length ? `「${q}」と読《よ》む言葉《ことば》` : `「${q}」で始《はじ》まる言葉《ことば》`;
    const item = (w) => `<button class="word${S.word && S.word.text === w.text && S.word.reading === w.reading ? ' selected' : ''}" data-w="${esc(w.text)}|${esc(w.reading)}">
      <span class="wt">${esc(w.text)}</span><span class="wr">${esc(w.reading)}</span>${w.idiom ? `<span class="wk">${w.idiom.kind === 'yoji' ? '四字《よじ》' : 'ことわざ'}</span>` : w.special ? '<span class="wk">特別《とくべつ》</span>' : ''}</button>`;
    let html = '';
    if (wr.exact.length) html += `<div class="group-title">ぴったり</div><div class="wgrid">${wr.exact.map(item).join('')}</div>`;
    if (wr.prefix.length) {
      const shown = wr.prefix.slice(0, 80);
      html += `<div class="group-title">${isKanjiIn(q) ? `「${q}」を使《つか》う言葉《ことば》` : `「${q}」で始《はじ》まる`}</div><div class="wgrid">${shown.map(item).join('')}</div>`;
    }
    box.innerHTML = html || `<div class="card empty-card">「${esc(q)}」の言葉《ことば》は見《み》つからなかったよ。<br>「漢字《かんじ》」の方《ほう》も見《み》てみてね。</div>`;
    $('#message').textContent = nW ? '言葉《ことば》を押《お》すと漢字《かんじ》がわかるよ' : '読《よ》みを確《たし》かめてね';
  }
}

function select(k, { keepWord = false } = {}) {
  S.selected = k;
  if (!keepWord) S.word = null;
  Store.record(k);
  renderWordPanel();
  renderCard();
  if (S.query) renderResults();
  // せまい画面では カードまで スクロール
  if (window.matchMedia('(max-width: 600px), (max-aspect-ratio: 1/1)').matches) {
    $('#wordPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function selectWord(id) {
  const [text, reading] = id.split('|');
  const w = S.words.find((x) => x.text === text && x.reading === reading);
  if (!w) return;
  S.word = w;
  select(kanjiOf(w.text)[0], { keepWord: true });
}

function renderWordPanel() {
  const w = S.word;
  const box = $('#wordPanel');
  if (!w) { box.innerHTML = ''; return; }
  const ks = kanjiOf(w.text);
  box.innerHTML = `<div class="card word-card">
    <div class="word-head">
      <div><div class="word-text">${esc(w.text)}</div><div class="word-reading">${esc(w.reading)}</div></div>
      <button class="pill blue" data-wspeak>🔊 読《よ》み上《あ》げ</button>
    </div>
    ${w.idiom ? `<p class="idiom-meaning">${meaningHtml(w.idiom)}</p>` : ''}
    ${w.special ? '<p class="sub">漢字《かんじ》1字《じ》ずつの読《よ》みではなく、言葉全体《ことばぜんたい》でこう読《よ》むよ。</p>' : ''}
    <div class="word-kanji"><span class="label bg-orange">使《つか》っている漢字《かんじ》</span>
      <div class="chips">${ks.map((k) => `<button class="cand${k === S.selected ? ' selected' : ''}" data-k="${esc(k)}">${esc(k)}</button>`).join('')}</div>
    </div>
  </div>`;
}

// カードの よみチップ：入れた よみと 同じものに 色をつける
function readingChips(items) {
  if (!items.length) return '<span class="none">なし</span>';
  const q = S.query;
  return `<div class="chips">${items.map((x) => {
    const full = toHira(x.replace(/[()]/g, '')), stem = toHira(x.replace(/\(.*\)/, ''));
    const hit = q && (full === q || stem === q || full.startsWith(q));
    return `<span class="chip${hit ? ' hit' : ''}">${esc(x)}</span>`;
  }).join('')}</div>`;
}

/* ---------------- ひらがなの 手書き ---------------- */
// 小さい字（ゃ・っ など）は 形が同じなので「小」ボタンで 入れる
const KANA_SKIP = new Set(['ゐ', 'ゑ']);
let kanaPad, kanaTimer;
const HW_START = 'マスにひらがなを1文字《もじ》書《か》いてね';

function onKanaChange(strokes) {
  const back = !strokes.length && !!kanaPad.cleared;
  $('#hwUndo').disabled = !strokes.length && !back;
  $('#hwUndo').textContent = back ? '↩︎ 元《もと》に戻《もど》す' : '↩︎ 1画《かく》戻《もど》す';
  $('#hwClear').disabled = !strokes.length;
  clearTimeout(kanaTimer);
  if (!strokes.length) { renderKanaCands([]); return; }
  kanaTimer = setTimeout(runKanaRecognition, 700);
}
function runKanaRecognition() {
  clearTimeout(kanaTimer);
  if (!kanaPad.strokes.length) return;
  renderKanaCands(recognize(kanaPad.strokes, 6));
}
function renderKanaCands(list) {
  $('#hwCands').innerHTML = list.length
    ? list.map((k, i) => `<button class="cand kana${i === 0 ? ' first' : ''}" data-kana="${k}">${k}</button>`).join('')
    : `<p class="hw-hint">${HW_START}</p>`;
  $('#hwTitle').hidden = !list.length;
}
function addKana(k) {
  if ([...S.query].length >= 12) return;
  setQuery(S.query + k);
  kanaPad.clear(false);
}
function setInputMode(mode) {
  Settings.inputMode = mode;
  document.querySelectorAll('#modeTabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
  $('#keyboard').hidden = mode !== 'keys';
  $('#handwrite').hidden = mode !== 'hand';
  if (mode === 'hand') requestAnimationFrame(() => kanaPad.resize());
}

function row(title, color, inner) {
  return `<div class="row"><span class="label bg-${color}">${title}</span><div>${inner}</div></div>`;
}
function chips(items, empty = 'なし') {
  if (!items.length) return `<span class="none">${empty}</span>`;
  return `<div class="chips">${items.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>`;
}

function renderCard() {
  const k = S.selected;
  const e = S.dict[k];
  const box = $('#card');
  if (!k) { box.innerHTML = ''; return; }
  if (!e) { box.innerHTML = `<div class="card empty-card">この漢字《かんじ》は、まだ辞書《じしょ》にのっていないよ。</div>`; return; }
  const info = S.info[k];
  const fav = Store.isFav(k);
  const sameText = !e.meaningStd || e.meaningStd === e.meaning;   // 中学・高校の字は せつめいが 1つだけ
  const anto = S.antonyms[k] || [];
  const idioms = S.idiomMap[k] || [];
  const yoji = idioms.filter((i) => i.kind === 'yoji').slice(0, 3);
  const koto = idioms.filter((i) => i.kind !== 'yoji').slice(0, 2);
  const idiomChips = (list) => `<div class="chips">${list.map((i) => `<button class="chip" data-idiom="${esc(i.text)}">${esc(i.text)} ⓘ</button>`).join('')}</div>`;

  box.innerHTML = `
  <article class="card">
    <div class="card-head">
      <div class="kanji-box">${esc(k)}</div>
      <div class="head-right">
        <div class="meaning-head">
          <div class="meaning"><span class="label bg-orange">意味《いみ》</span><span${Settings.standard || sameText ? '' : ' class="wakachi"'}>${meaningHtml(e)}</span></div>
          ${sameText ? '' : `<div class="tabs mini" role="group" aria-label="せつめいの むずかしさ">
            <button class="tab${Settings.standard ? '' : ' active'}" data-level="easy">簡単《かんたん》</button>
            <button class="tab${Settings.standard ? ' active' : ''}" data-level="std">普通《ふつう》</button>
          </div>`}
        </div>
        <div class="badges">
          <span class="badge" style="background:rgba(246,196,69,.55)">${gradeLabel(e.grade)}</span>
          ${info ? `<span class="badge" style="background:rgba(47,124,246,.12)">${info.strokes}画《かく》</span>
          <span class="badge" style="background:rgba(52,168,83,.14)">部首《ぶしゅ》 ${esc(info.radical)}${info.radicalName ? `（${esc(info.radicalName)}）` : ''}</span>` : ''}
        </div>
      </div>
    </div>
    ${row('音読《おんよ》み', 'blue', readingChips(e.onyomi))}
    ${row('訓読《くんよ》み', 'green', readingChips(e.kunyomi))}
    <div class="actions">
      <button class="action blue" data-act="speak"><span class="ico">🔊</span>読《よ》み上《あ》げ</button>
      <button class="action orange" data-act="order"><span class="ico">▶️</span>書《か》き順《じゅん》</button>
      <button class="action green" data-act="practice"><span class="ico">✏️</span>練習《れんしゅう》</button>
      <button class="action yellow" data-act="fav" aria-pressed="${fav}"><span class="ico">${fav ? '★' : '☆'}</span>お気《き》に入《い》り</button>
    </div>
    <hr>
    ${specialChips(k).length ? row('特別《とくべつ》', 'teal', chips(specialChips(k))) : ''}
    ${e.examples.length ? row('使《つか》い方《かた》', 'purple', chips(e.examples)) : ''}
    ${e.synonyms.length ? row('似《に》た言葉《ことば》', 'pink', chips(e.synonyms)) : ''}
    ${anto.length ? row('反対《はんたい》', 'red', `<div class="chips">${anto.map((a) => `<button class="chip anto" data-k="${esc(a)}">${esc(a)}</button>`).join('')}</div>`) : ''}
    ${yoji.length ? row('四字熟語《よじじゅくご》', 'teal', idiomChips(yoji)) : ''}
    ${koto.length ? row('ことわざ', 'indigo', idiomChips(koto)) : ''}
    <button class="report-link" data-act="report">✉️ 間違《まちが》いを知《し》らせる</button>
  </article>`;
}

function onCardClick(ev) {
  const btn = ev.target.closest('button');
  if (!btn) return;
  const k = S.selected;
  if (btn.dataset.k) { select(btn.dataset.k); return; }
  if (btn.dataset.level) { Settings.standard = btn.dataset.level === 'std'; renderCard(); return; }
  if (btn.dataset.idiom) { openIdiom(btn.dataset.idiom); return; }
  switch (btn.dataset.act) {
    case 'speak': speak(speechText(S.dict[k])); break;
    case 'order': withStrokes(() => openOrder(k)); break;
    case 'practice': withStrokes(() => openPractice(k, 'trace')); break;
    case 'report': openReport(k); break;
    case 'fav': Store.toggleFav(k); renderCard(); break;
  }
}

/* ---------------- ダイアログ共通 ---------------- */
function openDialog(id) { const d = $(id); if (!d.open) d.showModal(); return d; }
document.addEventListener('click', (ev) => {
  const close = ev.target.closest('[data-close]');   // ふりがな（ルビ）の 上を 押しても とじる
  if (close) close.closest('dialog').close();
});

/* ---------------- 四字熟語・ことわざ ---------------- */
let currentIdiom = null;
function openIdiom(text) {
  const all = Object.values(S.idiomMap).flat();
  const i = all.find((x) => x.text === text);
  if (!i) return;
  currentIdiom = i;
  $('#idiomText').textContent = i.text;
  $('#idiomReading').textContent = i.reading;
  $('#idiomMeaning').innerHTML = meaningHtml(i);
  openDialog('#dlgIdiom');
}

/* ---------------- さがす ---------------- */
let searchGrade = 1;
const toHira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
function renderSearch() {
  if (Browse.render()) return;
  $('#gradeTabs').hidden = false;
  const list = S.ordered.filter((e) => e.grade === searchGrade);
  $('#searchInfo').textContent = `${gradeLabel(searchGrade)}で習《なら》う漢字《かんじ》（${list.length}字《じ》）`;
  $('#gradeTabs').innerHTML = GRADES.map((g) => `<button class="tab${g === searchGrade ? ' active' : ''}" data-g="${g}">${gradeShort(g)}</button>`).join('');
  fillGrid('#searchGrid', list.map((e) => e.kanji), '見《み》つからなかったよ');
}
function fillGrid(sel, list, emptyText) {
  $(sel).innerHTML = list.length
    ? list.map((k) => `<button data-k="${esc(k)}">${esc(k)}</button>`).join('')
    : `<p class="nothing">${emptyText}</p>`;
}

/* ---------------- りれき ---------------- */
let historyTab = 'history';
function renderHistory() {
  document.querySelectorAll('#historyTabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === historyTab));
  const list = Store.get(historyTab);
  fillGrid('#historyGrid', list, historyTab === 'history' ? 'まだ調《しら》べた漢字《かんじ》はないよ' : 'カードの ☆ を押《お》すと、ここに集《あつ》まるよ');
  $('#clearHistory').hidden = !(historyTab === 'history' && list.length);
}

/* ---------------- 書き順アニメーション ---------------- */
let orderRun = 0, orderProgress = 0;
function buildOrderSvg(k) {
  const svg = $('#orderSvg');
  svg.innerHTML = '';
  const strokes = S.raw[k] || [];
  const style = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': '0.055' };
  const grid = svgEl('g', { stroke: 'rgba(220,80,80,.32)', 'stroke-width': '0.004', 'stroke-dasharray': '0.02 0.016' });
  grid.append(svgEl('line', { x1: 0.5, y1: 0, x2: 0.5, y2: 1 }), svgEl('line', { x1: 0, y1: 0.5, x2: 1, y2: 0.5 }));
  svg.append(grid);
  strokes.forEach((s) => svg.append(svgEl('path', { d: pathD(s), stroke: 'rgba(0,0,0,.12)', ...style })));
  const ink = strokes.map((s) => {
    const p = svgEl('path', { d: pathD(s), stroke: '#111', ...style });
    p.style.visibility = 'hidden';
    svg.append(p);
    return p;
  });
  const nums = strokes.map((s, i) => {
    const g = svgEl('g', { visibility: 'hidden' });
    g.append(svgEl('circle', { cx: s[0][0], cy: s[0][1], r: 0.036, fill: '#f08a24' }));
    const t = svgEl('text', { x: s[0][0], y: s[0][1] + 0.016, 'text-anchor': 'middle', 'font-size': 0.045, 'font-weight': 700, fill: '#fff' });
    t.textContent = i + 1;
    g.append(t);
    svg.append(g);
    return g;
  });
  return { ink, nums };
}
let orderParts = null, orderKanji = null;
function openOrder(k) {
  orderKanji = k;
  $('#orderTitle').textContent = `「${k}」の書《か》き順《じゅん》`;
  $('#orderCount').textContent = `${(S.raw[k] || []).length}画《かく》`;
  openDialog('#dlgOrder');
  playOrder();
}
async function drawOrderStroke(i, run) {
  const p = orderParts.ink[i];
  p.style.visibility = 'visible';
  p.setAttribute('stroke', '#e5484d');
  orderParts.nums[i].setAttribute('visibility', 'visible');
  const dur = $('#orderSlow').checked ? 1200 : 600;
  await animateStroke(p, dur);
  if (run === orderRun) p.setAttribute('stroke', '#111');
}
async function playOrder() {
  const run = ++orderRun;
  orderParts = buildOrderSvg(orderKanji);
  orderProgress = 0;
  await sleep(300);
  for (let i = 0; i < orderParts.ink.length; i++) {
    if (run !== orderRun || !$('#dlgOrder').open) return;
    await drawOrderStroke(i, run);
    orderProgress = i + 1;
    await sleep(250);
  }
}
async function stepOrder() {
  const run = ++orderRun;
  if (!orderParts || orderProgress >= orderParts.ink.length) {
    orderParts = buildOrderSvg(orderKanji);
    orderProgress = 0;
  }
  const i = orderProgress;
  orderProgress++;
  await drawOrderStroke(i, run);
}

/* ---------------- 練習・テスト ---------------- */
const P = { kanji: null, mode: 'trace', done: 0, mistakes: 0, strokeMistakes: 0, hinted: false, gaveUp: false, pad: null, onNext: null, hintPath: null, pairs: [] };

function openPractice(k, mode, opts = {}) {
  P.kanji = k; P.mode = mode; P.onNext = opts.onNext || null;
  $('#practiceTabs').hidden = !!P.onNext;
  $('#practicePrompt').hidden = !opts.prompt;
  $('#practicePrompt').textContent = opts.prompt || '';
  $('#practiceNext').hidden = !P.onNext;
  openDialog('#dlgPractice');
  restartPractice();
}
function practiceStrokes() { return S.raw[P.kanji] || []; }
function restartPractice() {
  P.done = 0; P.mistakes = 0; P.strokeMistakes = 0; P.hinted = false; P.gaveUp = false; P.pairs = [];
  $('#practiceHint').disabled = false; $('#practiceRestart').disabled = false;
  setFeedback('', true);
  $('#practiceTitle').textContent = P.onNext ? `${T.review ? '苦手《にがて》な字《じ》の復習《ふくしゅう》' : '書《か》き取《と》りテスト'}（${T.index + 1} / ${T.questions.length}）` : (P.mode === 'trace' ? 'なぞって練習《れんしゅう》' : '見《み》ないで書《か》いてみよう');
  document.querySelectorAll('#practiceTabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === P.mode));
  $('#practiceDone').hidden = true;
  $('#practiceNext').textContent = 'わからない →';
  P.pad.disabled = false;
  P.pad.strokes = [];
  requestAnimationFrame(() => P.pad.resize());
  renderGuide();
}
function setFeedback(text, good) {
  const f = $('#practiceFeedback');
  f.textContent = text || ' ';
  f.className = 'feedback ' + (good ? 'good' : 'bad');
}
function renderGuide() {
  const svg = $('#practiceGuide');
  svg.innerHTML = '';
  const strokes = practiceStrokes();
  const style = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': '0.06' };
  if (P.mode === 'trace') {
    strokes.forEach((s, i) => svg.append(svgEl('path', { d: pathD(s), stroke: `rgba(0,0,0,${i < P.done ? 0.06 : 0.18})`, ...style })));
    if (P.done < strokes.length) {
      const s = strokes[P.done];
      svg.append(svgEl('circle', { cx: s[0][0], cy: s[0][1], r: 0.035, fill: '#34a853' }));
      const t = svgEl('text', { x: s[0][0], y: s[0][1] + 0.015, 'text-anchor': 'middle', 'font-size': 0.04, 'font-weight': 700, fill: '#fff' });
      t.textContent = P.done + 1;
      svg.append(t);
    }
  }
  P.hintPath = svgEl('path', { d: '', stroke: 'rgba(229,72,77,.7)', ...style });
  svg.append(P.hintPath);
  $('#practiceCount').textContent = `${Math.min(P.done, strokes.length)} / ${strokes.length} 画《かく》`;
}
function showHint() {
  const strokes = practiceStrokes();
  if (P.done >= strokes.length || !P.hintPath) return;
  P.hintPath.setAttribute('d', pathD(strokes[P.done]));
  animateStroke(P.hintPath, 800);
}
function judge(points) {
  const strokes = practiceStrokes();
  if (P.done >= strokes.length) return false;
  const user = resample(points);
  let len = 0;
  for (let i = 1; i < user.length; i++) len += dist2(user[i], user[i - 1]);
  if (len < 0.03) return false;
  const target = strokes[P.done];
  const result = judgeStroke(user, strokes, P.done, { trace: P.mode === 'trace', pairs: P.pairs });
  if (result === 'ok') {
    P.pairs.push([user, target]);
    P.done++; P.strokeMistakes = 0;
    const msgs = ['いいね！', 'その調子《ちょうし》！', '上手《じょうず》！'];
    setFeedback(P.done >= strokes.length ? 'できた！' : msgs[Math.floor(Math.random() * msgs.length)], true);
    renderGuide();
    if (P.done >= strokes.length) finishPractice();
    return true;
  }
  P.mistakes++; P.strokeMistakes++;
  if (result === 'reverse') setFeedback('書《か》く向《む》きが逆《ぎゃく》だよ', false);
  else if (result === 'order') setFeedback('書《か》き順《じゅん》が違《ちが》うよ', false);
  else setFeedback('もう一度《いちど》書《か》いてみよう', false);
  if (P.mode === 'trace' || P.strokeMistakes >= 2) showHint();
  return false;
}
function finishPractice() {
  P.pad.disabled = true;
  const o = $('#practiceDone');
  const perfect = P.mistakes === 0 && !P.hinted;
  o.innerHTML = `<div class="mark">${perfect ? '💮' : '⭕️'}</div><div>${perfect ? 'かんぺき！' : P.mistakes ? `できたね！（間違《まちが》い ${P.mistakes}回《かい》）` : 'ヒントを見《み》てできたね！'}</div>`;
  $('#practiceHint').disabled = true;
  o.hidden = false;
  Records.add(P.kanji, P.mode, !P.hinted && P.mistakes < 2);
  $('#practiceNext').textContent = '次《つぎ》へ →';
}

// テストで「わからない」→ こたえと かきじゅんを 見せてから つぎへ
async function showAnswer() {
  const k = P.kanji, strokes = practiceStrokes();
  P.gaveUp = true; P.pad.disabled = true; P.pad.clear();
  $('#practiceHint').disabled = true; $('#practiceRestart').disabled = true;
  $('#practiceNext').textContent = '次《つぎ》へ →';
  setFeedback('答《こた》えは「' + k + '」だよ。書《か》き順《じゅん》を見《み》ておこう', true);
  const svg = $('#practiceGuide');
  svg.innerHTML = '';
  const style = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': '0.06' };
  strokes.forEach((s) => svg.append(svgEl('path', { d: pathD(s), stroke: 'rgba(0,0,0,.12)', ...style })));
  for (const s of strokes) {
    if (!P.gaveUp || P.kanji !== k || !$('#dlgPractice').open) return;
    const p = svgEl('path', { d: pathD(s), stroke: '#111', ...style });
    svg.append(p);
    await animateStroke(p, 350);
  }
}

/* ---------------- 書き取りテスト ---------------- */
const T = { grade: Settings.testGrade, questions: [], index: 0, results: [], asked: new Set() };
function renderTestSetup() {
  $('#testBody').innerHTML = `
    <p class="sub">どの学年《がくねん》の漢字《かんじ》にする？</p>
    <div class="tabs" id="testGrades">${GRADES.map((g) => `<button class="tab${g === T.grade ? ' active' : ''}" data-g="${g}">${gradeShort(g)}</button>`).join('')}</div>
    <div class="btn-row" style="margin-top:24px"><button class="big blue" id="testStart">5問《もん》スタート！</button></div>`;
}
function testPrompt(e) {
  if (e.examples.length) return `「${e.examples[0].split(e.kanji).join('□')}」の □ に入《はい》る漢字《かんじ》を書《か》こう`;
  return `「${(e.kunyomi[0] || e.onyomi[0] || '').replace(/[()]/g, '')}」と読《よ》む漢字《かんじ》を書《か》こう`;
}
function startTest(reviewList) {
  T.review = !!reviewList;
  let pool = reviewList && [...reviewList];
  if (!pool) {
    const all = S.ordered.filter((e) => e.grade === T.grade && S.raw[e.kanji]);
    pool = all.filter((e) => !T.asked.has(e.kanji));   // 出したばかりの 字は つづけて 出さない
    if (pool.length < 5) { all.forEach((e) => T.asked.delete(e.kanji)); pool = all; }
  }
  T.questions = [];
  while (T.questions.length < 5 && pool.length) T.questions.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  T.questions.forEach((e) => T.asked.add(e.kanji));
  T.index = 0; T.results = [];
  $('#dlgTest').close();
  nextQuestion();
}
function nextQuestion() {
  if (T.index >= T.questions.length) { showTestResult(); return; }
  const e = T.questions[T.index];
  openPractice(e.kanji, 'test', {
    prompt: testPrompt(e),
    onNext: () => {
      // 1かいの 書きまちがいは うっかりも あるので、にがてには 入れない
      const review = Review.record(e.kanji, !P.gaveUp && !P.hinted && P.mistakes < 2);
      T.results.push([e.kanji, P.gaveUp ? -1 : (P.mistakes || (P.hinted ? 1 : 0)), review]); T.index++; nextQuestion(); },
  });
}
function showTestResult() {
  $('#dlgPractice').close();
  const perfect = T.results.filter((r) => r[1] === 0).length;
  $('#testBody').innerHTML = `
    <p class="prompt">${T.results.length}問中《もんちゅう》 ${perfect}問《もん》かんぺき！</p>
    <div class="test-results">${T.results.map(([k, m, rv]) => `<button data-retry="${esc(k)}" aria-label="${esc(k)}を れんしゅうする"><span class="k">${esc(k)}</span>${m === 0 ? '💮' : m > 0 ? '⭕️' : '🔺'}${rv ? `<span class="rv-note">${{ add: '🔁 にがてへ', next: 'つづき あり', done: '🎓 そつぎょう' }[rv]}</span>` : ''}</button>`).join('')}</div>
    <p class="sub center">💮 かんぺき　⭕️ できた　🔺 わからなかった<br>漢字《かんじ》を押《お》すと、なぞって練習《れんしゅう》できるよ${T.results.some((r) => r[2] === 'add') ? '<br>🔁 の 字は あした「苦手《にがて》な字《じ》の復習《ふくしゅう》」に 出てくるよ' : ''}</p>
    <div class="btn-row">${T.review
    ? `${Review.due().length ? '<button class="big orange" id="reviewMore">続《つづ》きをやる</button>' : ''}<button class="big blue" id="reviewList">苦手《にがて》な字《じ》を見《み》る</button>`
    : '<button class="big orange" id="testAgain">次《つぎ》の5問《もん》</button><button class="big blue" id="testSetup">他《ほか》の学年《がくねん》</button>'}</div>`;
  openDialog('#dlgTest');
}

/* ---------------- 起動 ---------------- */
function renderGradeFilter() {
  const opts = [1, 2, 3, 4, 5, 6, 7];
  $('#gradeFilter').innerHTML = opts.map((g) => `<button class="tab${g === Settings.maxGrade ? ' active' : ''}" data-mg="${g}">${g >= 7 ? '全部《ぜんぶ》' : `${g}年《ねん》`}</button>`).join('');
}

async function main() {
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
  const [kanji, extras, kana, special] = await Promise.all([get('../data/kanji.json'), get('../data/extras.json'), get('../data/kana-strokes.json'), get('../data/special.json')]);
  kanji.forEach((e) => { S.dict[e.kanji] = e; });
  S.ordered = kanji.map((e, i) => [e, i]).sort((a, b) => a[0].grade - b[0].grade || a[1] - b[1]).map((x) => x[0]);
  buildSpecial(special);
  S.info = extras.info || {};
  S.antonyms = extras.antonyms || {};
  for (const i of extras.idioms || []) {
    for (const ch of new Set([...i.text])) (S.idiomMap[ch] = S.idiomMap[ch] || []).push(i);
  }
  for (const [k, st] of Object.entries(kana)) if (!KANA_SKIP.has(k)) S.norm[k] = normalize(st);
  buildIndex();

  setupCommon();
  setupMore();
  setupHelpers();

  $('#loading').hidden = true;
  $('#app').hidden = false;

  P.pad = new HandCanvas($('#practiceCanvas'), { onStrokeEnd: judge });

  // ひらがな入力
  renderKeyboard();
  kanaPad = new HandCanvas($('#kanaCanvas'), { onChange: onKanaChange });
  renderKanaCands([]);
  $('#hwCands').onclick = (ev) => { const b = ev.target.closest('button'); if (b) addKana(b.dataset.kana); };
  $('#hwClear').onclick = () => kanaPad.clear();
  $('#hwUndo').onclick = () => kanaPad.undo();
  $('#hwMods').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    setQuery(b.dataset.mod === 'del' ? [...S.query].slice(0, -1).join('') : modifyLast(S.query, b.dataset.mod));
  };
  $('#modeTabs').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.mode === 'multi') openMulti(); else setInputMode(b.dataset.mode);
  };
  setupMulti();
  setInputMode(Settings.inputMode);
  renderGradeFilter();
  const input = $('#kanaInput');
  $('#keyboard').addEventListener('pointerdown', (ev) => { if (ev.target.closest('.key')) ev.preventDefault(); }); // 画面キーボードを出さない
  $('#keyboard').onclick = (ev) => {
    const b = ev.target.closest('button.key');
    if (!b) return;
    let v = S.query;
    if (b.dataset.key) v += b.dataset.key;
    else if (b.dataset.mod === 'del') v = [...v].slice(0, -1).join('');
    else v = modifyLast(v, b.dataset.mod);
    if (v.length > 12) return;
    setQuery(v);
  };
  // iPad の キーボードや Apple Pencil の手書き入力（スクリブル）でも入れられる
  let composing = false;
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; setQuery(input.value); });
  input.addEventListener('input', () => { if (!composing) setQuery(input.value); });
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') input.blur(); });

  $('#clearBtn').onclick = () => { setQuery(''); };
  $('#undoBtn').onclick = () => setQuery([...S.query].slice(0, -1).join(''));
  $('#searchBtn').onclick = () => { renderResults(); $('#resultArea').scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  $('#resultTabs').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { S.view = b.dataset.view; renderResults(); } };
  $('#gradeFilter').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    Settings.maxGrade = +b.dataset.mg;
    renderGradeFilter();
    renderResults();
  };
  $('#results').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if ('allgrades' in b.dataset) { Settings.maxGrade = 7; renderGradeFilter(); onQueryChange(); }
    else if (b.dataset.sample) setQuery(b.dataset.sample);
    else if (b.dataset.w) selectWord(b.dataset.w);
    else if (b.dataset.k) select(b.dataset.k);
  };
  $('#wordPanel').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.k) select(b.dataset.k, { keepWord: true });
    if ('wspeak' in b.dataset && S.word) speak(S.word.reading + (S.word.idiom ? '。' + meaningOf(S.word.idiom) : ''));
  };
  $('#card').onclick = onCardClick;

  // メニュー
  const menu = $('#menu');
  $('#menuBtn').onclick = (ev) => { ev.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    menu.hidden = true;
    if (b.dataset.open === 'search') { renderSearch(); openDialog('#dlgSearch'); }
    if (b.dataset.open === 'history') { historyTab = 'history'; renderHistory(); openDialog('#dlgHistory'); }
    if (b.dataset.open === 'test') { renderTestSetup(); openDialog('#dlgTest'); }
    if (b.dataset.open === 'about') openDialog('#dlgAbout');
  };

  // がくねんべつ いちらん
  Browse.setup(renderSearch);
  $('#gradeTabs').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { searchGrade = +b.dataset.g; renderSearch(); } };
  $('#searchGrid').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { $('#dlgSearch').close(); select(b.dataset.k); } };

  // りれき
  $('#historyTabs').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { historyTab = b.dataset.tab; renderHistory(); } };
  $('#historyGrid').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { $('#dlgHistory').close(); select(b.dataset.k); } };
  $('#clearHistory').onclick = () => { if (confirm('履歴を全部消しますか？')) { Store.set('history', []); renderHistory(); } };

  // 書き順
  $('#orderReplay').onclick = playOrder;
  $('#orderStep').onclick = stepOrder;
  $('#dlgOrder').addEventListener('close', () => { orderRun++; });

  // 練習
  $('#practiceTabs').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { P.mode = b.dataset.mode; restartPractice(); } };
  $('#practiceRestart').onclick = restartPractice;
  $('#practiceHint').onclick = () => { P.hinted = true; showHint(); };
  $('#practiceNext').onclick = () => {
    if (!P.onNext) return;
    if (P.done < practiceStrokes().length && !P.gaveUp) showAnswer(); else P.onNext();
  };
  $('#dlgPractice').addEventListener('close', () => {
    const quit = P.onNext && T.index < T.questions.length;   // テストの とちゅうで とじた
    P.onNext = null;
    if (quit) { T.questions = []; if (T.results.length) showTestResult(); }
  });

  // テスト
  $('#testBody').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.g) { T.grade = Settings.testGrade = +b.dataset.g; renderTestSetup(); }
    if (b.dataset.retry) openPractice(b.dataset.retry, 'trace');
    if (b.id === 'testStart' || b.id === 'testAgain') withStrokes(startTest);
    if (b.id === 'reviewMore') { $('#dlgTest').close(); Review.start(); }
    if (b.id === 'reviewList') { $('#dlgTest').close(); Review.render(); openDialog('#dlgReview'); }
    if (b.id === 'testSetup') renderTestSetup();
  };

  $('#idiomSpeak').onclick = () => currentIdiom && speak(currentIdiom.reading + '。' + meaningOf(currentIdiom));

  setQuery('');

  // 書き順は 5MBと 大きいので、画面を 出してから 読みこむ
  Strokes.onReady = () => {
    // オフライン用の ほぞんは、じぶんの 読みこみと ぶつからないよう さいごに はじめる
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  };
  loadStrokes('../data/strokes.json');
  loadFurigana('../data/furigana.json');
  loadWords('../data/words.json');
}

main().catch(showLoadError);

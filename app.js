/* かんじ てがき じしょ（Web版）
 * 手書き認識：書いた線を KanjiVG の書き順データと比べる（すべてブラウザの中で動く・通信しない）
 */
'use strict';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const S = {
  furi: null, dict: {}, ordered: [], raw: {}, norm: {}, info: {}, antonyms: {}, idiomMap: {},
  selected: null, candidates: [],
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

/* ---------------- メイン画面 ---------------- */
let mainPad, recogTimer;
const START_MSG = 'マスの中《なか》に漢字《かんじ》を1文字《もじ》書《か》いてね';

function onMainChange(strokes) {
  const back = !strokes.length && !!mainPad.cleared;   // 「けす」を まちがえて おしたとき
  $('#undoBtn').disabled = !strokes.length && !back;
  $('#undoBtn').textContent = back ? '↩︎ 元《もと》に戻《もど》す' : '↩︎ 1画《かく》戻《もど》す';
  $('#searchBtn').disabled = !strokes.length;
  clearTimeout(recogTimer);
  if (!strokes.length) {
    S.candidates = [];
    renderCandidates();
    $('#message').textContent = START_MSG;
    return;
  }
  recogTimer = setTimeout(runRecognition, 800);
}

function runRecognition() {
  clearTimeout(recogTimer);
  const strokes = mainPad.strokes;
  if (!strokes.length) return;
  if (!Object.keys(S.norm).length) { $('#message').textContent = '手書《てが》きの準備中《じゅんびちゅう》… そのまま待《ま》ってね'; return; }
  S.candidates = recognize(strokes);
  renderCandidates();
  if (S.candidates.length) {
    select(S.candidates[0], { auto: true });
    $('#message').textContent = '違《ちが》うときは「これかな？」から選《えら》んでね';
  }
}

function renderCandidates() {
  $('#candidatesBox').hidden = !S.candidates.length;
  $('#candidates').innerHTML = S.candidates
    .map((k) => `<button class="cand${k === S.selected ? ' selected' : ''}" data-k="${esc(k)}">${esc(k)}</button>`).join('');
}

// じどうで出た けっかは「かり」。書いている とちゅうの 字を りれきに 入れないよう、
// えらぶ・カードを使う・マスを けす などの ときに はじめて きろくする
let pendingRecord = null;
function commitRecord() { if (pendingRecord) { Store.record(pendingRecord); pendingRecord = null; } }

function select(k, { auto = false } = {}) {
  S.selected = k;
  if (auto) pendingRecord = k; else { pendingRecord = null; Store.record(k); }
  renderCandidates();
  renderCard();
}

// たてに ならぶ 画面では カードまで うごかす
function scrollToCard() {
  if (window.matchMedia('(max-width: 600px), (max-aspect-ratio: 1/1)').matches) $('#candidatesBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function row(title, color, inner) {
  return `<div class="row"><span class="label bg-${color}">${title}</span><div>${inner}</div></div>`;
}
function chips(items, empty = 'なし') {
  if (!items.length) return `<span class="none">${empty}</span>`;
  return `<div class="chips">${items.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div>`;
}

// まだ 何も 調べていない ときの 案内
const WELCOME = `<div class="card welcome">
  <p><b>調《しら》べ方《かた》</b></p>
  <p>① マスに漢字《かんじ》を1文字《もじ》書《か》く<br>② 読《よ》み・意味《いみ》・書《か》き順《じゅん》が出《で》るよ<br>③ 違《ちが》う字《じ》なら「これかな？」から選《えら》ぶ</p>
</div>`;

function renderCard() {
  const k = S.selected;
  const e = S.dict[k];
  const box = $('#card');
  if (!k) { box.innerHTML = WELCOME; return; }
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
    ${row('音読《おんよ》み', 'blue', chips(e.onyomi))}
    ${row('訓読《くんよ》み', 'green', chips(e.kunyomi))}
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
  commitRecord();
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
  const typed = $('#readingInput').value.trim();
  const q = toQuery(typed);
  let list;
  if (!typed && Browse.render()) return;
  if (typed) {
    Browse.hide(true);
    const ks = kanjiIn(q);
    const kunOf = (e) => e.kunyomi.map((r) => r.replace(/[()]/g, ''));
    let info = `「${typed}」と読《よ》む漢字《かんじ》`;
    if (ks.length) { list = ks.map((k) => S.dict[k]); info = `「${typed}」の漢字《かんじ》`; }   // 漢字で 入れたとき
    else if (!q) list = [];
    else if (Browse.byName(q).length) {   // 「さんずい」
      const rs = Browse.byName(q);
      list = rs.flatMap((g) => g.list);
      info = `部首《ぶしゅ》「${q}」の漢字《かんじ》`;
    } else {
      list = S.ordered.filter((e) => [...e.onyomi, ...kunOf(e)].some((r) => toHira(r).startsWith(q))
        || (S.specialMap[e.kanji] || []).some((w) => w.reading === q));
    }
    if (q && !list.length) {   // 「たべます」→ 食べる
      list = S.ordered.filter((e) => e.kunyomi.some((r) => r.includes('(') && inflectsTo(q, r.replace(/[()]/g, ''))));
      if (list.length) info = `「${typed}」の元《もと》の形《かたち》はこれかな？`;
    }
    $('#searchInfo').textContent = `${info}（${list.length}字《じ》）`;
    $('#gradeTabs').hidden = true;
  } else {
    list = S.ordered.filter((e) => e.grade === searchGrade);
    $('#searchInfo').textContent = `${gradeLabel(searchGrade)}で習《なら》う漢字《かんじ》（${list.length}字《じ》）`;
    $('#gradeTabs').hidden = false;
  }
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
async function main() {
  const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
  const [kanji, extras, special] = await Promise.all([get('data/kanji.json'), get('data/extras.json'), get('data/special.json')]);
  kanji.forEach((e) => { S.dict[e.kanji] = e; });
  S.ordered = kanji.map((e, i) => [e, i]).sort((a, b) => a[0].grade - b[0].grade || a[1] - b[1]).map((x) => x[0]);
  buildSpecial(special);
  S.info = extras.info || {};
  S.antonyms = extras.antonyms || {};
  for (const i of extras.idioms || []) {
    for (const ch of new Set([...i.text])) (S.idiomMap[ch] = S.idiomMap[ch] || []).push(i);
  }

  setupCommon();
  setupMore();
  setupHelpers();

  $('#loading').hidden = true;
  $('#app').hidden = false;
  if (!S.selected) renderCard();

  mainPad = new HandCanvas($('#mainCanvas'), { onChange: onMainChange });
  P.pad = new HandCanvas($('#practiceCanvas'), { onStrokeEnd: judge });

  $('#clearBtn').onclick = () => { commitRecord(); mainPad.clear(); };
  window.addEventListener('pagehide', commitRecord);
  window.beforeProfileSwitch = commitRecord;   // 書いた字は 前の人の りれきへ
  $('#undoBtn').onclick = () => mainPad.undo();
  $('#searchBtn').onclick = () => { runRecognition(); commitRecord(); scrollToCard(); };
  $('#candidates').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { select(b.dataset.k); scrollToCard(); } };
  $('#card').onclick = onCardClick;

  // メニュー
  const menu = $('#menu');
  $('#menuBtn').onclick = (ev) => { ev.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', () => { menu.hidden = true; });
  menu.onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    menu.hidden = true;
    if (b.dataset.open === 'search') { $('#readingInput').value = ''; renderSearch(); openDialog('#dlgSearch'); }
    if (b.dataset.open === 'history') { commitRecord(); historyTab = 'history'; renderHistory(); openDialog('#dlgHistory'); }
    if (b.dataset.open === 'test') { renderTestSetup(); openDialog('#dlgTest'); }
    if (b.dataset.open === 'about') openDialog('#dlgAbout');
  };

  // さがす
  Browse.setup(renderSearch);
  $('#readingInput').oninput = renderSearch;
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

  // 書き順は 5MBと 大きいので、画面を 出してから 読みこむ
  Strokes.onReady = () => {
    for (const [k, s] of Object.entries(S.raw)) S.norm[k] = normalize(s);
    if (mainPad.strokes.length) runRecognition();
    // オフライン用の ほぞんは、じぶんの 読みこみと ぶつからないよう さいごに はじめる
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  };
  loadStrokes('data/strokes.json');
  loadFurigana('data/furigana.json');
}

main().catch(showLoadError);

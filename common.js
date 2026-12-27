/* てがき版・よみ版 共通：とくべつな よみ／にがてな 字の ふくしゅう／まちがい ほうこく
 * app.js の $・esc・S・Store・T・openDialog・openPractice などを 使う
 */
'use strict';
const APP_VERSION = '2026-12-27';
const REPO_URL = 'https://github.com/yutao7716/kanji-tegaki';

/* ---------------- とくべつな よみ（明日＝あす など） ---------------- */
function buildSpecial(list) {
  const gradeOf = (w) => Math.max(...[...w.text].filter((c) => S.dict[c]).map((c) => S.dict[c].grade));
  S.special = list.map((w) => ({ ...w, grade: gradeOf(w) }));
  S.specialMap = {};
  for (const w of [...S.special].sort((a, b) => a.grade - b.grade)) {
    for (const ch of new Set([...w.text])) if (S.dict[ch]) (S.specialMap[ch] = S.specialMap[ch] || []).push(w);
  }
}
const specialChips = (k) => (S.specialMap[k] || []).slice(0, 8).map((w) => `${w.text}（${w.reading}）`);

/* ---------------- にがてな 字の ふくしゅう ----------------
 * テストで できなかった字を入れ、1日ご → 3日ご → 7日ごに 出す。3かい つづけて できたら そつぎょう
 */
const Review = {
  STEPS: [1, 3, 7],
  day(plus = 0) {
    const d = new Date();
    d.setDate(d.getDate() + plus);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },
  all() { return Store.get('review').filter((r) => S.dict[r.k]); },
  due() { const t = this.day(); return this.all().filter((r) => r.due <= t); },
  // テスト 1もんの けっかを 入れる。もどり値：add=入れた / next=つぎの日へ / done=そつぎょう / ''=かんけいなし
  record(k, ok) {
    let list = Store.get('review');
    const r = list.find((x) => x.k === k);
    let res = '';
    if (!ok) {
      list = [{ k, step: 0, due: this.day(this.STEPS[0]) }, ...list.filter((x) => x.k !== k)];
      res = 'add';
    } else if (r && r.due <= this.day()) {
      r.step += 1;
      if (r.step >= this.STEPS.length) { list = list.filter((x) => x.k !== k); res = 'done'; } else { r.due = this.day(this.STEPS[r.step]); res = 'next'; }
    }
    Store.set('review', list);
    this.badge();
    return res;
  },
  badge() {
    const n = this.due().length;
    const b = $('#reviewBadge');
    b.hidden = !n; b.textContent = n;
    $('#menuDot').hidden = !n;
  },
  dueLabel(due) {
    if (due <= this.day()) return '今日《きょう》';
    if (due === this.day(1)) return '明日《あした》';
    const n = Math.round((new Date(due + 'T00:00:00') - new Date(this.day() + 'T00:00:00')) / 86400000);
    return `${n}日後《にちご》`;
  },
  render() {
    const due = this.due(), later = this.all().filter((r) => r.due > this.day()).sort((a, b) => (a.due < b.due ? -1 : 1));
    const tile = (r) => `<button class="rv" data-k="${esc(r.k)}" aria-label="${esc(r.k)}を れんしゅうする"><span class="k">${esc(r.k)}</span><span class="rd">${this.dueLabel(r.due)}</span><span class="rs" aria-label="${r.step}かい できた">${'●'.repeat(r.step)}${'○'.repeat(this.STEPS.length - r.step)}</span></button>`;
    if (!due.length && !later.length) {
      $('#reviewBody').innerHTML = '<p class="nothing-text">苦手《にがて》な字《じ》はないよ。<br>書《か》き取《と》りテストでできなかった字《じ》が、ここに集《あつ》まるよ。</p>';
      return;
    }
    $('#reviewBody').innerHTML = `
      ${due.length ? `<p class="prompt">今日《きょう》は${due.length}字《じ》やってみよう</p><div class="btn-row"><button class="big blue" id="reviewStart">${Math.min(5, due.length)}問《もん》スタート！</button></div>`
    : '<p class="prompt">今日《きょう》の分《ぶん》は終《お》わったよ！</p>'}
      ${due.length ? `<h3 class="rv-title">今日《きょう》やる字《じ》</h3><div class="rgrid">${due.map(tile).join('')}</div>` : ''}
      ${later.length ? `<h3 class="rv-title">次《つぎ》に出《で》てくる字《じ》</h3><div class="rgrid">${later.map(tile).join('')}</div>` : ''}
      <p class="sub">字《じ》を押《お》すと、なぞって練習《れんしゅう》できるよ。日《ひ》をあけて3回《かい》できたら卒業《そつぎょう》！</p>`;
  },
  start() {
    const qs = this.due().slice(0, 5).map((r) => S.dict[r.k]);
    if (qs.length) startTest(qs);
  },
};

/* ---------------- まちがい ほうこく ---------------- */
const REPORT_KINDS = [['yomi', '読《よ》み'], ['imi', '意味《いみ》・説明《せつめい》'], ['kotoba', '使《つか》い方《かた》・言葉《ことば》'], ['jun', '書《か》き順《じゅん》'], ['recog', '書《か》いた字《じ》と違《ちが》う字《じ》が出《で》る'], ['other', 'その他《た》']];
const R = { kanji: null, kind: '', answer: 0 };
const padStrokes = () => (typeof mainPad !== 'undefined' && mainPad ? mainPad.strokes : []);

function openReport(k) {
  R.kanji = k; R.kind = '';
  const a = 12 + Math.floor(Math.random() * 7), b = 6 + Math.floor(Math.random() * 4);
  R.answer = a * b;
  $('#reportTarget').textContent = `「${k}」のカード`;
  $('#reportKinds').innerHTML = REPORT_KINDS.filter(([id]) => id !== 'recog' || padStrokes().length)
    .map(([id, name]) => `<button class="kind" data-kind="${id}" aria-pressed="false">${name}</button>`).join('');
  $('#reportMemo').value = '';
  $('#gateQ').textContent = `${a} × ${b} ＝`;
  $('#gateA').value = '';
  $('#reportSend').hidden = true;
  $('#gate').hidden = true;
  $('#reportDone').textContent = '';
  openDialog('#dlgReport');
}
function reportText() {
  const e = S.dict[R.kanji];
  const kind = (REPORT_KINDS.find(([id]) => id === R.kind) || ['', ''])[1];
  const lines = ['【かんじ じしょ まちがい ほうこく】', `漢字：${R.kanji}${e ? `（${gradeShort(e.grade)}）` : ''}`, `種類：${kind}`, `内容：${$('#reportMemo').value.trim() || '（なし）'}`,
    `版：${typeof mainPad !== 'undefined' ? 'てがき版' : 'よみ版'} ${APP_VERSION}`];
  if (R.kind === 'recog') {
    lines.push(`候補：${S.candidates.join('')}`);
    // 線の形（1本 8点・0〜99）。認識を なおす ための データ
    lines.push('線：' + padStrokes().map((s) => { const p = resample(s); return [0, 2, 4, 6, 9, 11, 13, 15].map((i) => p[i].map((v) => String(Math.max(0, Math.min(99, Math.round(v * 99)))).padStart(2, '0')).join('')).join(''); }).join('/'));
  }
  return lines.join('\n');
}
function updateReport() {
  document.querySelectorAll('#reportKinds .kind').forEach((b) => { const on = b.dataset.kind === R.kind; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
  $('#reportMemo').placeholder = R.kind === 'recog' ? 'ほんとうは なんの 字を 書いたのかな？' : 'どこが どう ちがうかな？（書かなくても いいよ）';
  $('#gate').hidden = !R.kind;
  if (R.kind) $('#reportPreview').textContent = reportText();
}
async function copyReport() {
  const text = reportText();
  try { await navigator.clipboard.writeText(text); $('#reportDone').textContent = 'コピーしました。メールなどに貼《は》り付《つ》けて送《おく》ってください。'; } catch {
    const r = document.createRange(); r.selectNodeContents($('#reportPreview'));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    $('#reportDone').textContent = '上《うえ》の文《ぶん》を選《えら》んだので、コピーしてください。';
  }
}

/* ---------------- 画面の 部品と 起動 ---------------- */
function setupCommon() {
  document.body.insertAdjacentHTML('beforeend', `
<dialog id="dlgReview" class="sheet">
  <div class="sheet-head"><h2>苦手《にがて》な字《じ》の復習《ふくしゅう》</h2><button class="close" data-close>閉《と》じる</button></div>
  <div id="reviewBody"></div>
</dialog>
<dialog id="dlgReport" class="sheet">
  <div class="sheet-head"><h2>間違《まちが》いを知《し》らせる</h2><button class="close" data-close>閉《と》じる</button></div>
  <p class="sub" id="reportTarget"></p>
  <p class="rp-q">どこがおかしい？</p>
  <div class="kinds" id="reportKinds"></div>
  <textarea id="reportMemo" rows="3" maxlength="300" aria-label="ないよう"></textarea>
  <div id="gate" hidden>
    <div class="gate-box">
      <p><b>おうちの人へ</b>　ここから先は 保護者の方が操作してください。計算の答えを入れると、送る方法が出ます。</p>
      <label class="gate-q"><span id="gateQ"></span><input id="gateA" type="text" inputmode="numeric" autocomplete="off" maxlength="4" aria-label="計算の答え"></label>
    </div>
    <div id="reportSend" hidden>
      <p class="sub">次の文だけが送られます。名前や学校名など、個人がわかることは書かないでください。</p>
      <pre id="reportPreview"></pre>
      <div class="btn-row wrap">
        <button class="big blue" id="reportShare">メール・LINEなどで送る</button>
        <button class="big green" id="reportCopy">文をコピー</button>
      </div>
      <button class="pill blue" id="reportGithub">GitHubに書きこむ（アカウントが必要・だれでも読めます）</button>
    </div>
    <p class="sub center" id="reportDone" role="status"></p>
  </div>
</dialog>`);
  $('#menu [data-open="test"]').insertAdjacentHTML('afterend', '<button data-open="review">🔁 苦手《にがて》な字《じ》の復習《ふくしゅう》 <span class="n-badge" id="reviewBadge" hidden></span></button>');
  $('#menuBtn').insertAdjacentHTML('beforeend', '<span class="menu-dot" id="menuDot" hidden></span>');
  $('#menu').addEventListener('click', (ev) => { if (ev.target.closest('[data-open="review"]')) { Review.render(); openDialog('#dlgReview'); } });
  $('#reviewBody').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'reviewStart') withStrokes(() => { $('#dlgReview').close(); Review.start(); }); else if (b.dataset.k) withStrokes(() => openPractice(b.dataset.k, 'trace'));
  };
  $('#reportKinds').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { R.kind = b.dataset.kind; updateReport(); } };
  $('#reportMemo').oninput = updateReport;
  $('#gateA').oninput = () => {
    const v = $('#gateA').value.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim();
    const ok = v === String(R.answer);
    $('#reportSend').hidden = !ok;
    if (ok) { $('#reportPreview').textContent = reportText(); $('#gateA').blur(); }
  };
  $('#reportShare').hidden = !navigator.share;
  $('#reportShare').onclick = () => navigator.share({ title: 'かんじ じしょ まちがい ほうこく', text: reportText() }).then(() => { $('#reportDone').textContent = 'ありがとうございました。'; }).catch(() => {});
  $('#reportCopy').onclick = copyReport;
  $('#reportGithub').onclick = () => {
    const url = `${REPO_URL}/issues/new?title=${encodeURIComponent(`まちがい報告：「${R.kanji}」`)}&body=${encodeURIComponent(reportText())}`;
    window.open(url, '_blank', 'noopener');
  };
  // 日が かわってから もどってきたとき
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Review.badge(); });
  Review.badge();
}

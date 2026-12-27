/* てがき版・よみ版 共通：つかう人の 画面／ふりがな／部首と 画数／保護者向けの きろく／れんしゅうプリント
 * app.js の $・esc・S・Store・Settings・openDialog と、common.js の Review、helpers.js の withStrokes を つかう */
'use strict';

/* ---------------- ふりがな（「ふつう」の せつめい） ----------------
 * S.furi は「{漢字|よみ}」で 書いた文。ならっていない 漢字だけに ふる。 */
function rubyHtml(marked, known) {
  return marked.split(/(\{[^}]*\})/).map((part) => {
    const m = part.match(/^\{([^|]+)\|([^}]+)\}$/);
    if (!m) return esc(part);
    const hard = [...m[1]].some((c) => c !== '々' && (S.dict[c] ? S.dict[c].grade : 8) > known);
    return hard ? `<ruby>${esc(m[1])}<rt>${esc(m[2])}</rt></ruby>` : esc(m[1]);
  }).join('');
}
// x：漢字の じょうほう か、四字熟語・ことわざ
function meaningHtml(x) {
  const key = x.kanji || x.text;
  const marked = Settings.standard && S.furi && S.furi[key];
  if (!marked) return esc(meaningOf(x));
  // つかう人の 学年が わかれば その学年、わからなければ その字の 学年
  const own = Profiles.current.grade;
  const known = own || x.grade || Math.max(1, ...[...key].filter((c) => S.dict[c]).map((c) => S.dict[c].grade));
  return rubyHtml(marked, known);
}
async function loadFurigana(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    S.furi = await r.json();
    if (S.selected && Settings.standard) renderCard();
  } catch (err) { console.error(err); }   // ふりがなが なくても つかえる
}

/* ---------------- 部首と 画数 ---------------- */
// 部首そのものの 画数（一覧を ならべる じゅんばんに つかう）
const RADICAL_STROKES = (() => {
  const groups = ['一丨丶丿乙亅', '二亠人亻儿入八冂冖冫几凵刀刂力勹匕匚匸十卜卩厂厶又⻌辶', '口囗土士夂夕大女子宀寸小⺌尢尸屮山巛川工己巾干幺广廴廾弋弓彑彡彳忄扌氵⺨艹⻏⻖',
    '心⺗戈戸手支攵文斗斤方旡无日曰月木欠止歹殳毋比毛氏气水氺火灬爪⺤父爻爿片牙牛牜犬王礻耂辶', '玄玉瓜瓦甘生用田疋疒癶白皮皿目矛矢石示禸禾穴立罒衤⺍牙', '竹米糸缶网羊⺷羽老而耒耳聿肉臣自至臼𦥑舌舛舟艮色虍虫血行衣西覀瓜',
    '見角言谷豆豕豸貝赤走足身車辛辰邑酉釆里臣麦', '金長門阜隶隹雨青非斉食⻞飠', '面革韋韭音頁風飛食首香', '馬骨高髟鬥鬯鬲鬼竜', '魚鳥鹵鹿麻黄黒亀', '黍黑黹歯', '黽鼎鼓鼠', '鼻齊', '齒', '龍龜'];
  const t = {};
  groups.forEach((g, i) => [...g].forEach((c) => { if (!t[c]) t[c] = i + 1; }));
  Object.assign(t, { 辶: 3, '⻌': 3, 爿: 4, 臣: 7, 麦: 7, 黄: 11, 黒: 11, 歯: 12, 亀: 11, 竜: 10, 斉: 8, 食: 9, 飠: 8, '⻞': 8, 王: 4, 牙: 4, 瓜: 6, 舛: 6 });
  return t;
})();

const Browse = {
  mode: 'grade', radical: null, strokes: 0, groups: null,
  build() {
    if (this.groups) return;
    const by = new Map();
    for (const e of S.ordered) {
      const info = S.info[e.kanji];
      if (!info) continue;
      const name = info.radicalName || info.radical;
      if (!by.has(name)) by.set(name, { name, char: info.radical, list: [] });
      by.get(name).list.push(e);
    }
    this.groups = [...by.values()].map((g) => ({ ...g, size: RADICAL_STROKES[g.char] || 99 }))
      .sort((a, b) => a.size - b.size || b.list.length - a.list.length);
  },
  // 「さんずい」のように 部首の 名前を 入れたとき
  byName(q) {
    this.build();
    return q.length >= 2 ? this.groups.filter((g) => g.name.split('・').includes(q)) : [];
  },
  setup(rerender) {
    $('#gradeTabs').insertAdjacentHTML('beforebegin', `<div class="tabs" id="browseTabs" role="group" aria-label="さがしかた">
      <button class="tab active" data-browse="grade">学年《がくねん》</button><button class="tab" data-browse="radical">部首《ぶしゅ》</button><button class="tab" data-browse="strokes">画数《かくすう》</button></div>`);
    $('#gradeTabs').insertAdjacentHTML('afterend', '<div id="pickBox"></div>');
    $('#browseTabs').onclick = (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      this.mode = b.dataset.browse; this.radical = null; this.strokes = 0;
      rerender();
    };
    $('#pickBox').onclick = (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      if ('rad' in b.dataset) this.radical = b.dataset.rad || null;
      if ('n' in b.dataset) this.strokes = +b.dataset.n;
      rerender();
    };
  },
  hide(hidden) { $('#browseTabs').hidden = hidden; if (hidden) $('#pickBox').innerHTML = ''; },
  // 「がくねん」の ときは false（もとの 画面に まかせる）
  render() {
    this.hide(false);
    document.querySelectorAll('#browseTabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.browse === this.mode));
    const strokesOf = (e) => (S.info[e.kanji] || {}).strokes || 0;
    if (this.mode === 'grade') { $('#pickBox').innerHTML = ''; return false; }
    this.build();
    $('#gradeTabs').hidden = true;
    let list = [], info = '';
    if (this.mode === 'radical') {
      const g = this.groups.find((x) => x.name === this.radical);
      if (g) {
        $('#pickBox').innerHTML = '<button class="pill blue" data-rad="">← 部首《ぶしゅ》を選《えら》び直《なお》す</button>';
        list = [...g.list].sort((a, b) => strokesOf(a) - strokesOf(b) || a.grade - b.grade);
        info = `部首《ぶしゅ》「${g.char} ${g.name}」の漢字《かんじ》（${list.length}字《じ》・画数《かくすう》の少《すく》ない順《じゅん》）`;
      } else {
        const sizes = [...new Set(this.groups.map((x) => x.size))];
        $('#pickBox').innerHTML = sizes.map((n) => `<h3 class="rv-title">${n < 99 ? `${n}画《かく》の部首《ぶしゅ》` : 'その他《た》'}</h3><div class="radgrid">${this.groups.filter((x) => x.size === n)
          .map((x) => `<button data-rad="${esc(x.name)}"><span class="rc">${esc(x.char)}</span><span class="rn">${esc(x.name.split('・')[0])}</span></button>`).join('')}</div>`).join('');
        info = '漢字《かんじ》の中《なか》の目印《めじるし》（部首《ぶしゅ》）を選《えら》んでね';
      }
    } else {
      const counts = [...new Set(S.ordered.map(strokesOf))].filter(Boolean).sort((a, b) => a - b);
      $('#pickBox').innerHTML = `<div class="ngrid">${counts.map((n) => `<button class="tab${n === this.strokes ? ' active' : ''}" data-n="${n}">${n}</button>`).join('')}</div>`;
      if (this.strokes) list = S.ordered.filter((e) => strokesOf(e) === this.strokes);
      info = this.strokes ? `${this.strokes}画《かく》の漢字《かんじ》（${list.length}字《じ》・学年《がくねん》の順《じゅん》）` : '何画《なんかく》の字《じ》かな？';
    }
    $('#searchInfo').textContent = info;
    $('#searchGrid').innerHTML = list.map((e) => `<button data-k="${esc(e.kanji)}">${esc(e.kanji)}</button>`).join('');
    return true;
  },
};

/* ---------------- れんしゅうの きろく ---------------- */
const Records = {
  // mode: 'trace'（なぞる） / 'test'（見ないで）。good: ヒントなし・まちがい 1かい 以下
  add(k, mode, good) {
    const stats = LS.json('stats', {});
    const s = stats[k] || { n: 0, w: 0 };
    s.n += 1;
    if (mode === 'test' && good) s.w = 1;
    stats[k] = s;
    LS.set('stats', JSON.stringify(stats));
    const days = LS.json('days', {});
    days[Review.day()] = (days[Review.day()] || 0) + 1;
    for (const d of Object.keys(days)) if (d < Review.day(-60)) delete days[d];
    LS.set('days', JSON.stringify(days));
  },
  who: null,
  render() {
    const list = Profiles.list();
    const p = list.find((x) => x.id === this.who) || Profiles.current;
    const stats = LS.json('stats', {}, p.id), days = LS.json('days', {}, p.id);
    const kanji = Object.keys(stats).filter((k) => S.dict[k]);
    const written = kanji.filter((k) => stats[k].w);
    const week = [6, 5, 4, 3, 2, 1, 0].map((i) => ({ d: Review.day(-i), n: days[Review.day(-i)] || 0 }));
    const max = Math.max(1, ...week.map((x) => x.n));
    const rows = GRADES.map((g) => {
      const total = S.ordered.filter((e) => e.grade === g).length;
      const a = kanji.filter((k) => S.dict[k].grade === g).length, b = written.filter((k) => S.dict[k].grade === g).length;
      return `<tr><th scope="row">${gradeShort(g)}</th><td class="bar"><span class="a" style="width:${(a / total) * 100}%"></span><span class="b" style="width:${(b / total) * 100}%"></span></td><td>${a}</td><td>${b}</td><td>${total}</td></tr>`;
    }).join('');
    const num = (label, n) => `<div class="stat"><b>${n}</b><span>${label}</span></div>`;
    $('#recordsBody').innerHTML = `
      ${list.length > 1 ? `<div class="tabs" id="recordsWho">${list.map((x) => `<button class="tab${x.id === p.id ? ' active' : ''}" data-who="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : ''}
      <div class="stats">${num('練習した字', kanji.length)}${num('見ないで書けた字', written.length)}${num('にがてな字', LS.json('review', [], p.id).length)}${num('この7日の練習回数', week.reduce((s, x) => s + x.n, 0))}</div>
      <div class="week" role="img" aria-label="この7日の練習回数：${week.map((x) => `${+x.d.slice(8)}日 ${x.n}回`).join('、')}">${week.map((x) => `<div><i style="height:${(x.n / max) * 60}px"></i><em>${x.n}</em><span>${+x.d.slice(5, 7)}/${+x.d.slice(8)}</span></div>`).join('')}</div>
      <table class="gtable"><thead><tr><th scope="col">学年</th><th scope="col">進みぐあい</th><th scope="col">練習</th><th scope="col">書けた</th><th scope="col">全部</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="sub">「書けた」は、見ないで書く練習やテストで、ヒントを使わず、まちがい1回以内で書けた字です。この機能を追加してからの記録で、この機械のこのブラウザだけに保存されます。</p>`;
  },
};

/* ---------------- れんしゅう プリント（A4） ---------------- */
const Print = {
  MAX: 10, PER_PAGE: 5,
  chars() { return kanjiIn($('#printChars').value).filter((c) => S.raw[c]).slice(0, this.MAX); },
  box(strokes, { ink = '#222', numbers = false, upto = strokes.length, size = 22, grid = true, last = false } = {}) {
    const lines = strokes.slice(0, upto).map((s, i) => `<path d="${pathD(s)}" stroke="${last && i === upto - 1 ? '#d33' : ink}"/>`).join('');
    const nums = numbers ? strokes.map((s, i) => `<text x="${Math.max(0.035, s[0][0] - 0.035)}" y="${Math.max(0.085, s[0][1])}">${i + 1}</text>`).join('') : '';
    return `<svg class="pbox" viewBox="0 0 1 1" style="width:${size}mm;height:${size}mm">${grid ? '<path class="pg" d="M.5 0V1M0 .5H1"/>' : ''}<g class="pl">${lines}</g><g class="pn">${nums}</g></svg>`;
  },
  row(k) {
    const e = S.dict[k], st = S.raw[k];
    const yomi = [e.onyomi.join('・'), e.kunyomi.join('・')].filter(Boolean).join('　');
    const steps = st.map((_, i) => this.box(st, { upto: i + 1, size: 6.6, grid: false, last: true })).join('');
    return `<div class="prow"><p class="pyomi"><b>${esc(yomi)}</b><span>${st.length}かく</span></p><div class="psteps">${steps}</div>
      <div class="pboxes">${this.box(st, { numbers: true })}${this.box(st, { ink: '#bbb' }).repeat(2)}${this.box([]).repeat(5)}</div></div>`;
  },
  html() {
    const cs = this.chars();
    const pages = [];
    for (let i = 0; i < cs.length; i += this.PER_PAGE) pages.push(cs.slice(i, i + this.PER_PAGE));
    return pages.map((page) => `<section class="ppage"><header><h1>漢字《かんじ》練習《れんしゅう》</h1><span>　　月　　日</span><span>名前《なまえ》（　　　　　　　　　）</span></header>${page.map((k) => this.row(k)).join('')}
      <footer>書き順データ：KanjiVG（© Ulrich Apel, CC BY-SA 3.0）をもとに作成</footer></section>`).join('');
  },
  preview() {
    const n = this.chars().length;
    $('#printGo').disabled = !n;
    $('#printInfo').textContent = n ? `${n}字《じ》（A4 ${Math.ceil(n / this.PER_PAGE)}まい）` : '漢字《かんじ》を入《い》れるか、上《うえ》のボタンで選《えら》んでね';
    $('#printPreview').innerHTML = this.html();
  },
  pick(source) {
    const list = source === 'review' ? Review.all().map((r) => r.k) : source === 'now' ? [S.selected].filter(Boolean) : Store.get(source);
    $('#printChars').value = list.filter((c) => S.dict[c]).slice(0, this.MAX).join('');
    this.preview();
  },
  open() {
    openDialog('#dlgPrint');
    const first = ['review', 'favorites', 'now', 'history'].find((s) => (s === 'review' ? Review.all().length : s === 'now' ? S.selected : Store.get(s).length));
    this.pick(first || 'now');
  },
  go() {
    $('#printArea').innerHTML = this.html();
    window.print();
  },
};

/* ---------------- 画面の 部品と 起動 ---------------- */
let editingProfile = null;   // null：一覧だけ／0：あたらしい人／id：なおす人
const gradeName = (g) => (g ? (g >= 7 ? '中学《ちゅうがく》・高校《こうこう》' : `${g}年生《ねんせい》`) : '学年《がくねん》は決《き》めない');
function renderProfiles() {
  const list = Profiles.list();
  const p = list.find((x) => x.id === editingProfile) || { name: '', grade: 0 };
  $('#profileBody').innerHTML = `
    <p class="sub">履歴《りれき》・お気《き》に入《い》り・苦手《にがて》な字《じ》・記録《きろく》は、人《ひと》ごとに別々《べつべつ》になるよ。</p>
    <div class="plist">${list.map((x) => `<div class="pitem"><button class="who${x.id === Profiles.id ? ' active' : ''}" data-use="${x.id}" aria-pressed="${x.id === Profiles.id}"><b>${esc(x.name)}</b><span>${gradeName(x.grade)}</span></button><button class="pill blue" data-edit="${x.id}">直《なお》す</button></div>`).join('')}</div>
    ${editingProfile === null ? (list.length < PROFILE_MAX ? '<button class="big green" data-edit="0">＋ 人《ひと》を増《ふ》やす</button>' : '') : `
    <form class="pform" id="profileForm">
      <label>名前《なまえ》（呼《よ》び名《な》）<input id="profileName" maxlength="8" autocomplete="off" value="${esc(p.name)}" required></label>
      <label>学年<select id="profileGrade">${[0, ...GRADES].map((g) => `<option value="${g}"${g === p.grade ? ' selected' : ''}>${gradeName(g)}</option>`).join('')}</select></label>
      <div class="btn-row"><button class="big blue" type="submit">決定《けってい》</button><button class="big orange" type="button" data-cancel>やめる</button></div>
      ${editingProfile && list.length > 1 ? '<button class="link-danger" type="button" data-remove>この人《ひと》と記録《きろく》を消《け》す</button>' : ''}
    </form>`}`;
}
function updateProfileChip() {
  const many = Profiles.list().length > 1;
  $('#whoChip').hidden = !many;
  $('#whoChip').textContent = Profiles.current.name;
}

function setupMore() {
  document.body.insertAdjacentHTML('beforeend', `
<dialog id="dlgProfile" class="sheet small">
  <div class="sheet-head"><h2>使《つか》う人《ひと》</h2><button class="close" data-close>閉《と》じる</button></div>
  <div id="profileBody"></div>
</dialog>
<dialog id="dlgRecords" class="sheet">
  <div class="sheet-head"><h2>練習《れんしゅう》の記録《きろく》</h2><button class="close" data-close>閉《と》じる</button></div>
  <div id="recordsBody"></div>
</dialog>
<dialog id="dlgPrint" class="sheet">
  <div class="sheet-head"><h2>練習《れんしゅう》プリント</h2><button class="close" data-close>閉《と》じる</button></div>
  <div class="chips" id="printSources">
    <button class="chip" data-src="review">苦手《にがて》な字《じ》</button><button class="chip" data-src="favorites">お気《き》に入《い》り</button>
    <button class="chip" data-src="history">履歴《りれき》</button><button class="chip" data-src="now">今《いま》見《み》ている字《じ》</button>
  </div>
  <input id="printChars" class="search-input" aria-label="プリントに する 漢字" placeholder="漢字を入れてもいいよ（10字まで）" autocomplete="off">
  <p class="sub" id="printInfo" role="status"></p>
  <button class="big blue" id="printGo">🖨 印刷《いんさつ》する</button>
  <div class="preview-wrap"><div id="printPreview"></div></div>
</dialog>
<div id="printArea"></div>`);
  const about = $('#menu [data-open="about"]');
  about.insertAdjacentHTML('beforebegin', '<button data-open="print">🖨 練習《れんしゅう》プリント</button><button data-open="records">📊 おうちの人《ひと》へ（記録《きろく》）</button><button data-open="profile">👤 使《つか》う人《ひと》を変《か》える</button>');
  $('.titlebar h1').insertAdjacentHTML('afterend', '<button class="who-chip" id="whoChip" data-open="profile" aria-label="つかう 人を かえる" hidden></button>');
  updateProfileChip();

  const openProfiles = () => { editingProfile = null; renderProfiles(); openDialog('#dlgProfile'); };
  $('#whoChip').onclick = openProfiles;
  $('#menu').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.open === 'profile') openProfiles();
    if (b.dataset.open === 'records') { Records.who = Profiles.id; Records.render(); openDialog('#dlgRecords'); }
    if (b.dataset.open === 'print') withStrokes(() => Print.open());
  });

  // 切り替えたら 読みなおして、画面を まっさらに する
  const reload = () => { if (window.beforeProfileSwitch) window.beforeProfileSwitch(); location.reload(); };
  $('#profileBody').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.use) {
      if (+b.dataset.use === Profiles.id) { $('#dlgProfile').close(); return; }
      if (window.beforeProfileSwitch) window.beforeProfileSwitch();
      Profiles.use(+b.dataset.use); location.reload();
    } else if (b.dataset.edit !== undefined) { editingProfile = +b.dataset.edit; renderProfiles(); $('#profileName').focus(); }
    else if ('cancel' in b.dataset) { editingProfile = null; renderProfiles(); }
    else if ('remove' in b.dataset) {
      const p = Profiles.list().find((x) => x.id === editingProfile);
      if (!confirm(`「${p.name}」と、その 人の りれき・きろくを けします。もとに もどせません。よいですか？`)) return;
      const me = p.id === Profiles.id;
      Profiles.remove(p.id);
      if (me) { location.reload(); return; }
      editingProfile = null; renderProfiles(); updateProfileChip();
    }
  };
  $('#profileBody').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = $('#profileName').value.trim().slice(0, 8), grade = +$('#profileGrade').value;
    if (!name) return;
    if (editingProfile) {
      Profiles.update(editingProfile, name, grade);
      if (editingProfile === Profiles.id) { reload(); return; }
    } else Profiles.add(name, grade);
    editingProfile = null; renderProfiles(); updateProfileChip();
  });

  $('#recordsBody').onclick = (ev) => { const b = ev.target.closest('[data-who]'); if (b) { Records.who = +b.dataset.who; Records.render(); } };
  $('#printSources').onclick = (ev) => { const b = ev.target.closest('button'); if (b) Print.pick(b.dataset.src); };
  $('#printChars').oninput = () => Print.preview();
  $('#printGo').onclick = () => Print.go();
}

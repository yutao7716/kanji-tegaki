/* よみもんだい：ローマ字の タイピング（英単語アプリの タイピングと 同じ 形の 指の 案内）
 * ふつうは 自由に 打って Enter。2かい まちがえたら、こたえと 次に 打つ キーを 見せて なぞり打ち。 */
'use strict';

const NEXT_WAIT = 700;
const KB_ROWS = [
  [['q', 'lp'], ['w', 'lr'], ['e', 'lm'], ['r', 'li'], ['t', 'li'], ['y', 'ri'], ['u', 'ri'], ['i', 'rm'], ['o', 'rr'], ['p', 'rp']],
  [['a', 'lp', 1], ['s', 'lr', 1], ['d', 'lm', 1], ['f', 'li', 1], ['g', 'li'], ['h', 'ri'], ['j', 'ri', 1], ['k', 'rm', 1], ['l', 'rr', 1]],
  [['z', 'lp'], ['x', 'lr'], ['c', 'lm'], ['v', 'li'], ['b', 'li'], ['n', 'ri'], ['m', 'ri']],
];
const FINGER_NAME = { lp: '左手《ひだりて》 小指《こゆび》', lr: '左手《ひだりて》 薬指《くすりゆび》', lm: '左手《ひだりて》 中指《なかゆび》', li: '左手《ひだりて》 人差《ひとさ》し指《ゆび》', ri: '右手《みぎて》 人差《ひとさ》し指《ゆび》', rm: '右手《みぎて》 中指《なかゆび》', rr: '右手《みぎて》 薬指《くすりゆび》', rp: '右手《みぎて》 小指《こゆび》' };
const KEY_FINGER = Object.fromEntries(KB_ROWS.flat().map(([k, f]) => [k, f]));

/* ---------------- ローマ字 → ひらがな ---------------- */
// nn は「ん」（nna は「んな」）。さいごの n も「ん」
const typedKana = (r) => romaToHira(r.replace(/nn(?![aiueoy])/g, 'ん'));
const finalKana = (r) => typedKana(r).replace(/n$/, 'ん');
// 「nn」は いつも「ん」と する 打ち方（せんえん＝sennen）も みとめる
const finalKanas = (r) => [finalKana(r), romaToHira(r.replace(/nn/g, 'ん')).replace(/n$/, 'ん')];

/* ---------------- なぞり打ちの 区切り ---------------- */
// 案内で 出す つづりを 先に する（ほかの つづりでも 打てる）
const PREFER = { し: 'shi', ち: 'chi', つ: 'tsu', ふ: 'fu', じ: 'ji', しゃ: 'sha', しゅ: 'shu', しょ: 'sho', ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', じゃ: 'ja', じゅ: 'ju', じょ: 'jo' };
function spellings(kana) {
  const all = Object.keys(ROMA).filter((k) => ROMA[k] === kana);
  return PREFER[kana] ? [PREFER[kana], ...all.filter((k) => k !== PREFER[kana])] : all;
}
function unitsOf(yomi) {
  const parts = yomi.match(/っ?.[ゃゅょ]?/g);
  return parts.map((kana, i) => {
    if (kana === 'ん') {
      const next = parts[i + 1] ? spellings(parts[i + 1].replace(/^っ/, ''))[0] : '';
      return { kana, opts: !next || /^[aiueoyn]/.test(next) ? ['nn'] : ['n', 'nn'] };
    }
    const tsu = kana.startsWith('っ');
    const opts = spellings(tsu ? kana.slice(1) : kana);
    return { kana, opts: tsu ? opts.map((o) => o[0] + o) : opts };
  });
}

/* ---------------- まちがいの ヒント（こたえは 見せない） ---------------- */
// free: ローマ字の 打ち方だけの まちがいは、回数に 数えない
function tipFor(answers, typed) {
  const big = (s) => s.replace(/っ/g, '').replace(/[ゃゅょ]/g, (c) => ({ ゃ: 'や', ゅ: 'ゆ', ょ: 'よ' }[c]));
  const long = (s) => s.replace(/([おこそとのほもよろごぞどぼぽょ])[うお]/g, '$1ー');
  const zu = (s) => s.replace(/づ/g, 'ず').replace(/ぢ/g, 'じ');
  const plain = (s) => s.normalize('NFD').replace(/[\u3099\u309a]/g, '');
  for (const y of answers) {
    if (y.includes('ん') && finalKana(unitsOf(y).map((u) => (u.kana === 'ん' ? 'n' : u.opts[0])).join('')) === typed) {
      return { free: true, text: '「ん」は「nn」と打《う》とう' };
    }
  }
  const has = (f) => answers.some((y) => f(y) === f(typed));
  if (/[a-z]/.test(typed)) return { text: 'ローマ字《じ》が途中《とちゅう》になっているよ' };
  if (has(big)) return { text: '小《ちい》さい「っ・ゃ・ゅ・ょ」を確《たし》かめよう' };
  if (has(long)) return { text: '伸《の》ばすところの「う」と「お」を確《たし》かめよう' };
  if (has(zu)) return { text: '「ず・づ」「じ・ぢ」を確《たし》かめよう' };
  if (has(plain)) return { text: '「゛」「゜」を確《たし》かめよう' };
  return { text: '' };
}

/* ---------------- ローマ字の 表 ---------------- */
const CHART_ROWS = ['あいうえお', 'かきくけこ', 'さしすせそ', 'たちつてと', 'なにぬねの', 'はひふへほ', 'まみむめも', 'や　ゆ　よ', 'らりるれろ', 'わ　　　を',
  'がぎぐげご', 'ざじずぜぞ', 'だぢづでど', 'ばびぶべぼ', 'ぱぴぷぺぽ'];
function buildChart() {
  const cell = (k) => (k === '　' ? '<span></span>' : `<span><b>${k}</b>${spellings(k)[0]}</span>`);
  $('#chartBody').innerHTML = CHART_ROWS.map((row) => `<div class="chart-row">${[...row].map(cell).join('')}</div>`).join('')
    + '<p>ん＝nn　小《ちい》さい「っ」＝次《つぎ》の字《じ》を2回《かい》（きって kitte）<br>きゃ kya・しゃ sha・ちゃ cha・じゃ ja</p>';
}

/* ---------------- 画面 ---------------- */
function renderTyping() {
  const g = Q.guide;
  const typed = $('#typed');
  const keys = $('#keys');
  typed.textContent = '';
  keys.textContent = '';
  let next = null;
  if (g) {
    const u = g.units[g.i];
    g.units.forEach((x, i) => {
      const s = document.createElement('span');
      s.textContent = x.kana;
      s.className = i < g.i ? 'done' : i === g.i ? 'cur' : '';
      typed.append(s);
    });
    const spell = u ? u.opts.find((o) => o.startsWith(g.buf)) : '';
    next = u ? spell[g.buf.length] : null;
    const rest = g.units.slice(g.i + 1).map((x) => x.opts[0]).join('');
    keys.innerHTML = `<b>${g.done}${g.buf}</b>${next ? `<i>${next}</i>` : ''}${u ? spell.slice(g.buf.length + 1) : ''}${rest}`;
  } else typed.textContent = Q.done ? finalKana(Q.romaji) : typedKana(Q.romaji);   // 打った ローマ字は ひらがなで 見せる
  // 指で 打てる 画面（iPad など）は いつも キーを 出す。それ以外は 案内の ときだけ
  const kb = $('#kb');
  kb.hidden = Q.done || (!g && !navigator.maxTouchPoints);   // こたえた あとは しまって、「つぎへ」を 画面に 入れる
  $('#chartBtn').hidden = Q.done;
  kb.classList.toggle('guide', !!g);
  kb.querySelectorAll('.k').forEach((k) => k.classList.toggle('next', !!next && k.dataset.k === next));
  $('#finger').innerHTML = next ? `<span class="wrong">間違《まちが》っているよ！</span><b>${FINGER_NAME[KEY_FINGER[next]]}</b> で「${next.toUpperCase()}」` : '';
  $('#check').hidden = !!g || Q.done;
  $('#check').disabled = !Q.romaji;
}

function shake() {
  const t = $('#typed');
  t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake');
  setTimeout(() => t.classList.remove('shake'), 300);
}

function typeKey(k) {
  if (Q.done) return;
  const g = Q.guide;
  if (k === 'Backspace') {
    if (!g) { Q.romaji = Q.romaji.slice(0, -1); renderTyping(); }
    return;
  }
  if (!g) {
    if (Q.romaji.length < 40) { Q.romaji += k; statFree(Q.list[Q.i], Q.romaji); }
    // まちがいの お知らせは、つぎを 打ちはじめたら けす
    $('#result').hidden = true;
    renderTyping();
    return;
  }
  statKey();
  const u = g.units[g.i];
  const buf = g.buf + k;
  if (u.opts.some((o) => o.startsWith(buf))) g.buf = buf;
  else if (u.opts.includes(g.buf) && g.units[g.i + 1] && g.units[g.i + 1].opts.some((o) => o.startsWith(k))) { g.done += g.buf; g.i++; g.buf = k; }   // n だけで「ん」
  else { Stat.miss++; shake(); return; }
  Stat.keys++;
  const now = g.units[g.i];
  if (now.opts.includes(g.buf) && !now.opts.some((o) => o !== g.buf && o.startsWith(g.buf))) { g.done += g.buf; g.buf = ''; g.i++; }
  if (g.i >= g.units.length) { finishQuestion(false); }
  renderTyping();
}

function checkTyping() {
  if (Q.guide || !Q.romaji) return;
  const q = Q.list[Q.i];
  const typed = finalKanas(Q.romaji).find((t) => (q.alts || [q.yomi]).includes(t));
  if (typed) {
    finishQuestion(true);
    $('#romaHelp').hidden = true;
    renderTyping();
    return;
  }
  const shown = finalKana(Q.romaji), raw = Q.romaji;
  const tip = tipFor(q.alts || [q.yomi], shown);
  const r = $('#result');
  if (tip.free) {   // 打った ものは のこして、直して もらう
    r.hidden = false;
    r.textContent = tip.text;
    shake();
    return;
  }
  // 打ちたりない まま こたえた ときも、ミス 1回
  if ((q.alts || [q.yomi]).some((y) => onTheWay(unitsOf(y), raw))) Stat.miss++;
  Stat.hi = 0;
  Q.tries++;
  Q.romaji = '';
  if (Q.tries >= 2) {
    Q.guide = { units: unitsOf(q.yomi), i: 0, buf: '', done: '' };
    r.hidden = true;
    $('#romaHelp').textContent = '答《こた》えを見《み》ながら打《う》ってみよう';
  } else {
    r.hidden = false;
    r.textContent = /[a-z]/.test(shown) ? `✖️ ${tip.text}` : `✖️「${shown}」ではないよ。${tip.text || 'もう一度《いちど》打《う》ってみよう'}`;
  }
  renderTyping();
  shake();
}

function setupTyping() {
  const kb = $('#kb');
  KB_ROWS.forEach((row, i) => {
    const r = document.createElement('div');
    r.className = 'row';
    for (const [k, f, home] of row) {
      const b = document.createElement('button');
      b.className = `k ${f}${home ? ' home' : ''}`;
      b.dataset.k = k;
      b.textContent = k.toUpperCase();
      r.append(b);
    }
    if (i === 2) r.insertAdjacentHTML('beforeend', '<button class="k wide" data-k="Backspace" aria-label="1もじ けす">⌫</button>');
    kb.append(r);
  });
  buildChart();
  $('#chartBtn').onclick = () => { $('#chartBtn').blur(); $('#chart').hidden = false; };
  $('#chart').onclick = () => { $('#chart').hidden = true; };
  kb.onclick = (e) => { const b = e.target.closest('.k'); if (b) { b.blur(); typeKey(b.dataset.k); } };

  document.addEventListener('keydown', (e) => {
    if ($('#quizView').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!$('#chart').hidden) { $('#chart').hidden = true; if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); return; } }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat || e.isComposing || e.keyCode === 229) return;
      // こたえを 見る まえに つぎへ いかないように、すぐの 2回目は 受けない
      if (Q.done) { if (Date.now() - Q.doneAt >= NEXT_WAIT) $('#next').click(); } else check();
      return;
    }
    if (!isYomi() || Q.done) return;
    if (e.key === 'Backspace') { e.preventDefault(); typeKey('Backspace'); return; }
    // 日本語入力の ままでも、押した キーの 場所（code）から 読みとる
    const code = /^Key([A-Z])$/.exec(e.code || '');
    const k = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : code ? code[1].toLowerCase() : '';
    if (!k || e.repeat) return;
    e.preventDefault();
    typeKey(k);
  });
}

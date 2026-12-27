/* てがき版・よみ版 共通：ことばの入力、利き手、データの読みこみ、読み上げソフト対応 */
'use strict';

/* ---------------- 入力された もじを ひらがなに そろえる ---------------- */
const ROMA = (() => {
  const t = {};
  const add = (c, kana) => [...'aiueo'].forEach((v, i) => { if (kana[i] && kana[i] !== '-') t[c + v] = kana[i]; });
  const rows = {
    '': 'あいうえお', k: 'かきくけこ', s: 'さしすせそ', t: 'たちつてと', n: 'なにぬねの', h: 'はひふへほ', m: 'まみむめも',
    y: 'や-ゆ-よ', r: 'らりるれろ', w: 'わ---を', g: 'がぎぐげご', z: 'ざじずぜぞ', d: 'だぢづでど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ',
  };
  for (const [c, r] of Object.entries(rows)) add(c, [...r]);
  const small = (c, base, vs = { a: 'ゃ', u: 'ゅ', o: 'ょ' }) => { for (const [v, k] of Object.entries(vs)) t[c + v] = base + k; };
  for (const [c, b] of Object.entries({ ky: 'き', sy: 'し', sh: 'し', ty: 'ち', ch: 'ち', ny: 'に', hy: 'ひ', my: 'み', ry: 'り', gy: 'ぎ', zy: 'じ', jy: 'じ', j: 'じ', by: 'び', py: 'ぴ' })) small(c, b);
  return Object.assign(t, { shi: 'し', chi: 'ち', tsu: 'つ', fu: 'ふ', ji: 'じ' });
})();
function romaToHira(s) {
  let out = '';
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (!/[a-z]/.test(c)) { if (!(c === "'" && out.endsWith('ん'))) out += c; i++; continue; }
    if (c === 'n' && s[i + 1] && !/[aiueoy]/.test(s[i + 1])) { out += 'ん'; i++; continue; }
    if (c === s[i + 1] && !/[aiueon]/.test(c)) { out += 'っ'; i++; continue; }
    let hit = 0;
    for (let n = 3; n >= 1; n--) if (ROMA[s.slice(i, i + n)] && s.slice(i, i + n).length === n) { out += ROMA[s.slice(i, i + n)]; hit = n; break; }
    if (hit) i += hit; else { out += c; i++; }
  }
  return out;
}
// 入力らんに 見せる文字（ローマ字の 入力とちゅうは そのまま のこす）
function toKanaInput(s) {
  const n = s.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/\s/g, '');
  return romaToHira(n).replace(/[^ぁ-ゖーa-z々]/g, (c) => (S.dict[c] ? c : ''));
}
// しらべるときの文字（とちゅうの ローマ字は のぞく。さいごの n は「ん」）
const toQuery = (s) => toKanaInput(s).replace(/んn$/, 'ん').replace(/n$/, 'ん').replace(/[a-z]/g, '');
const kanjiIn = (s) => [...new Set([...s].filter((c) => S.dict[c]))];

/* ---------------- 「たべます」「はしった」→ 食べる・走る ---------------- */
const ENDINGS = {
  う: 'わいえおっ', く: 'かきけこい', ぐ: 'がぎげごい', す: 'さしせそ', つ: 'ちてとたっ', ぬ: 'なにねのん',
  ぶ: 'ばびべぼん', む: 'まみめもん', る: 'らりれろっまなたてよさ', い: 'くかけさそな',
};
// 「よ（む）」のように 1もじの ごかんは、まちがいが ふえないよう かたちを しぼる
const ONBIN = { う: 'っ[たて]', つ: 'っ[たて]', る: 'っ[たて]', く: 'い[たて]', ぐ: 'い[だで]', む: 'ん[だで]', ぶ: 'ん[だで]', ぬ: 'ん[だで]', す: 'し[たて]' };
const I_ROW = { う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り' };
function inflectsTo(q, key) {
  const base = key.slice(0, -1), last = key.slice(-1), rest = q.slice(base.length);
  if (!ENDINGS[last] || !rest || !q.startsWith(base)) return false;
  if (key === 'いく' && /^っ[たて]/.test(rest)) return true;   // 行く → 行った
  if (base.length >= 2) return ENDINGS[last].includes(rest[0]);
  return base.length === 1 && !!ONBIN[last] && new RegExp(`^(${ONBIN[last]}|${I_ROW[last]}(ます|ました|ません)$)`).test(rest);
}

/* ---------------- 練習の はんてい ---------------- */
const centroid = (s) => [s.reduce((a, p) => a + p[0], 0) / s.length, s.reduce((a, p) => a + p[1], 0) / s.length];
const moveTo = (s, [k, x, y]) => s.map((p) => [p[0] * k + x, p[1] * k + y]);   // k倍して (x, y) ずらす
const about = (k) => [k, 0.5 - 0.5 * k, 0.5 - 0.5 * k];                          // まんなかを 中心に k倍

// 見ないで 書くときは、字ぜんたいが 小さくても、まんなかから ずれていても よい。
// ここまでに 書けた線 pairs = [[書いた線, お手本の線], …] から、大きさと ずれを もとめる
function fitMove(pairs) {
  const u = pairs.flatMap((p) => p[0]), t = pairs.flatMap((p) => p[1]);
  const cu = centroid(u), ct = centroid(t);
  let ut = 0, uu = 0;
  for (let i = 0; i < u.length; i++) {
    const x = u[i][0] - cu[0], y = u[i][1] - cu[1];
    ut += x * (t[i][0] - ct[0]) + y * (t[i][1] - ct[1]);
    uu += x * x + y * y;
  }
  const k = Math.min(2.2, Math.max(0.75, (ut + 0.05) / (uu + 0.05)));   // 線が 少ないうちは 1倍に よせる
  return [k, ct[0] - cu[0] * k, ct[1] - cu[1] * k];
}
// はじめの 線は 大きさが わからないので、ありそうな 大きさを ためす
const FIRST_MOVES = [about(1.35), about(1.8)];

/* ---------------- お知らせ（画面の下に 少しだけ出す） ---------------- */
let toastTimer;
function toast(text, action) {
  let t = document.querySelector('#toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast'; t.setAttribute('role', 'status');
  }
  // 開いている ダイアログの 上にも 見えるように する
  (document.querySelector('dialog[open]') || document.body).append(t);
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => { t.hidden = true; action.run(); };
    t.append(b);
  } else toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}

/* ---------------- 書き順データ（大きいので あとから 読みこむ） ---------------- */
const Strokes = { ready: false, waiting: null, onReady: null };
async function loadStrokes(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    S.raw = await r.json();
    Strokes.onReady && Strokes.onReady();
    Strokes.ready = true;
    const t = document.querySelector('#toast');
    if (t) t.hidden = true;
    const w = Strokes.waiting; Strokes.waiting = null;
    w && w();
  } catch (err) {
    console.error(err);
    toast('書《か》き順《じゅん》のデータを読《よ》み込《こ》めませんでした。', { label: 'もう一度《いちど》', run: () => loadStrokes(url) });
  }
}
// 書き順データが いる そうさ。まだなら、そろってから 1回だけ うごかす
function withStrokes(run) {
  if (Strokes.ready) { run(); return; }
  Strokes.waiting = run;
  toast('準備中《じゅんびちゅう》… 少《すこ》し待《ま》ってね');
}
function showLoadError(err) {
  console.error(err);
  const l = document.querySelector('#loading');
  l.innerHTML = '<div><p>データを読《よ》み込《こ》めませんでした。</p><button class="big blue">もう一度《いちど》</button></div>';
  l.querySelector('button').onclick = () => location.reload();
}

/* ---------------- 利き手・メニュー・読み上げソフト ---------------- */
const Hand = {
  get left() { try { return LS.get('leftHanded') === '1'; } catch { return false; } },
  set left(v) { try { LS.set('leftHanded', v ? '1' : '0'); } catch { /* 保存できない環境 */ } },
  apply(on = this.left) {
    document.body.classList.toggle('lefty', on);
    const b = document.querySelector('#handBtn');
    b.textContent = on ? '🤚 右利《みぎき》きにする' : '🤚 左利《ひだりき》きにする';
  },
};
function setupHelpers() {
  Hand.apply();
  document.querySelector('#handBtn').onclick = () => { const on = !document.body.classList.contains('lefty'); Hand.left = on; Hand.apply(on); };

  const menu = document.querySelector('#menu'), btn = document.querySelector('#menuBtn');
  const sync = () => btn.setAttribute('aria-expanded', String(!menu.hidden));
  new MutationObserver(sync).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  sync();
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !menu.hidden) { menu.hidden = true; btn.focus(); } });

  // えらばれている タブ・候補を、読み上げソフトにも つたえる
  const mark = (el) => el.setAttribute('aria-pressed', String(el.classList.contains('active') || el.classList.contains('selected')));
  const scan = (root) => { if (root.matches?.('.tab,.cand,.word')) mark(root); root.querySelectorAll?.('.tab,.cand,.word').forEach(mark); };
  scan(document.body);
  new MutationObserver((ms) => ms.forEach((m) => (m.type === 'attributes' ? scan(m.target) : m.addedNodes.forEach(scan))))
    .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

/* 書いた線を、いま書くべき線（done 番目）と くらべる → 'ok' | 'reverse' | 'order' | 'far'
 * 「近ければ よい」だけだと、短い線は 逆むきや 1つ先の線でも 通ってしまう。
 * そこで、逆むき・ほかの線の ほうが はっきり 近いときは、まちがいと みなす。 */
function judgeStroke(user, strokes, done, { trace = false, pairs = [] } = {}) {
  const th = trace ? 0.15 : 0.2;
  const target = strokes[done];
  // むきは、場所の ずれに ひっぱられないよう、まんなかを そろえて くらべる
  const [cu, ct] = [centroid(user), centroid(target)];
  const aligned = moveTo(user, [1, ct[0] - cu[0], ct[1] - cu[1]]);
  const backward = strokeDist(aligned.slice().reverse(), target) < strokeDist(aligned, target) * 0.6;
  const one = (u, near) => {
    const d = strokeDist(u, target);
    let other = Infinity;
    for (let j = done + 1; j < strokes.length; j++) other = Math.min(other, strokeDist(u, strokes[j]), strokeDist(u.slice().reverse(), strokes[j]));
    if (backward) return Math.min(d, strokeDist(u.slice().reverse(), target)) < near && other >= 0.05 ? 'reverse' : other < near ? 'order' : 'far';
    if (other < near && (d >= near || (d > 0.05 && other < d * 0.5))) return 'order';
    return d < near ? 'ok' : 'far';
  };
  if (trace) return one(user, th);
  // 書けた線が ふえたら、その 大きさ・ずれに あわせて くらべる
  if (pairs.length >= 3) return one(moveTo(user, fitMove(pairs)), th);
  const first = one(user, th);
  if (first === 'ok') return 'ok';
  const moves = pairs.length ? [fitMove(pairs), ...FIRST_MOVES] : FIRST_MOVES;
  if (moves.some((m) => one(moveTo(user, m), 0.1) === 'ok')) return 'ok';   // しっかり 合うときだけ みとめる
  return first;
}

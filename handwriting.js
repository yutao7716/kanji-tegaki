/* 手書きの 認識と マス（てがき版・よみ版 共通）
 *
 * 認識のしくみ
 * 1) 形の特徴（場所 × 線の向き）で、全部の字から近い字を しぼる … 画数・筆順に たよらない
 * 2) しぼった字だけ、書いた線と お手本の線を くわしく比べる
 *    - 線を つなげて書いた／分けて書いた／1本わすれた 場合にも 合うようにする
 * すべてブラウザの中で動く・通信しない
 */
'use strict';

const N = 16;
const dist2 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

function normalize(strokes) {
  const all = strokes.flat();
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = Math.max(maxX - minX, maxY - minY, 0.001);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return strokes.map((s) => s.map((p) => [(p[0] - cx) / sc, (p[1] - cy) / sc]));
}

function resample(s) {
  if (s.length < 2) return Array(N).fill(s[0] || [0, 0]);
  const cum = [0];
  for (let i = 1; i < s.length; i++) cum.push(cum[i - 1] + dist2(s[i], s[i - 1]));
  const total = cum[cum.length - 1];
  if (total === 0) return Array(N).fill(s[0]);
  const out = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const t = (total * i) / (N - 1);
    while (j < s.length - 2 && cum[j + 1] < t) j++;
    const seg = cum[j + 1] - cum[j];
    const r = seg === 0 ? 0 : (t - cum[j]) / seg;
    out.push([s[j][0] + (s[j + 1][0] - s[j][0]) * r, s[j][1] + (s[j + 1][1] - s[j][1]) * r]);
  }
  return out;
}

function strokeDist(a, b) {
  const n = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += dist2(a[i], b[i]);
  return sum / n;
}

/* ---- 1) 形の特徴 ---- */
const FG = 7, FA = 4, FDIM = FG * FG * FA;
function shapeFeature(strokes) {
  const f = new Float32Array(FDIM);
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) {
      const dx = s[i][0] - s[i - 1][0], dy = s[i][1] - s[i - 1][1];
      const len = Math.hypot(dx, dy);
      if (!len) continue;
      let a = (Math.atan2(dy, dx) / Math.PI) * FA;
      if (a < 0) a += FA;
      const a0 = Math.floor(a), ar = a - a0;
      const x = Math.min(FG - 1, Math.max(0, ((s[i][0] + s[i - 1][0]) / 2 + 0.5) * (FG - 1)));
      const y = Math.min(FG - 1, Math.max(0, ((s[i][1] + s[i - 1][1]) / 2 + 0.5) * (FG - 1)));
      const x0 = Math.min(FG - 2, Math.floor(x)), y0 = Math.min(FG - 2, Math.floor(y));
      const xr = x - x0, yr = y - y0;
      for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) {
        const w = len * (u ? xr : 1 - xr) * (v ? yr : 1 - yr);
        const base = ((y0 + v) * FG + x0 + u) * FA;
        f[base + (a0 % FA)] += w * (1 - ar);
        f[base + ((a0 + 1) % FA)] += w * ar;
      }
    }
  }
  let sum = 0;
  for (let i = 0; i < FDIM; i++) { sum += f[i]; f[i] = Math.sqrt(f[i]); }
  const l = Math.sqrt(sum) || 1;
  for (let i = 0; i < FDIM; i++) f[i] /= l;
  return f;
}

/* ---- 2) 線どうしの くわしい比較 ---- */
function hungarian(c) {
  const n = c.length, INF = 1e9;
  const u = new Array(n + 1).fill(0), v = new Array(n + 1).fill(0);
  const p = new Array(n + 1).fill(0), way = new Array(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(n + 1).fill(INF), used = new Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = c[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  let total = 0;
  for (let j = 1; j <= n; j++) total += c[p[j] - 1][j - 1];
  return total;
}

const SKIP = 0.4;        // 線が 1本 多い・たりない とき
const JOIN = 0.03;       // 線を つなげた・分けた とき
const MAX_JOIN = 4;

// 筆順が ちがっても よい比べ方（1本 対 1本）
function scoreFree(input, tmpl) {
  const n = input.length, m = tmpl.length, k = Math.max(n, m);
  const c = Array.from({ length: k }, () => new Array(k).fill(SKIP));
  for (let i = 0; i < n; i++) {
    const rev = input[i].slice().reverse();
    for (let j = 0; j < m; j++) {
      c[i][j] = Math.min(strokeDist(input[i], tmpl[j]), strokeDist(rev, tmpl[j]) + 0.08) + Math.min(0.1, Math.abs(i - j) * 0.02);
    }
  }
  return hungarian(c) / k;
}

// つづけて並んだ線を つないだもの：joined[i][g] = i 番目から g 本を 1本に つないだ線
function joinTable(strokes) {
  return strokes.map((_, i) => {
    const row = [null, strokes[i]];
    for (let g = 2; g <= MAX_JOIN && i + g <= strokes.length; g++) row[g] = resample(strokes.slice(i, i + g).flat());
    return row;
  });
}

// 筆順どおりで、線を つなげた・分けた・わすれた のを ゆるす比べ方
function scoreJoin(inJ, tmJ) {
  const n = inJ.length, m = tmJ.length;
  let D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(1e9));
  D[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const d = D[i][j];
      if (d >= 1e9) continue;
      if (i < n) D[i + 1][j] = Math.min(D[i + 1][j], d + SKIP);
      if (j < m) D[i][j + 1] = Math.min(D[i][j + 1], d + SKIP);
      if (i >= n || j >= m) continue;
      D[i + 1][j + 1] = Math.min(D[i + 1][j + 1], d + strokeDist(inJ[i][1], tmJ[j][1]));
      for (let g = 2; g <= MAX_JOIN; g++) {
        if (j + g <= m) D[i + 1][j + g] = Math.min(D[i + 1][j + g], d + g * strokeDist(inJ[i][1], tmJ[j][g]) + JOIN * (g - 1));
        if (i + g <= n) D[i + g][j + 1] = Math.min(D[i + g][j + 1], d + g * strokeDist(inJ[i][g], tmJ[j][1]) + JOIN * (g - 1));
      }
    }
  }
  return D[n][m] / Math.max(n, m);
}

// 画数が 同じ字は、筆順どおりに 大まかに 比べた近さでも しぼる（ゆがんだ字に 強くする）
function roughDist(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = b[i];
    sum += dist2(p[0], q[0]) + dist2(p[8], q[8]) + dist2(p[15], q[15]);
  }
  return sum / (3 * a.length);
}

const SHORTLIST = 50, SHORTLIST_SAME = 15;
const recogCache = { norm: null, keys: [], feats: null, joins: {} };
function prepareRecognizer(norm) {
  const keys = Object.keys(norm);
  recogCache.norm = norm; recogCache.keys = keys; recogCache.joins = {};
  recogCache.feats = new Float32Array(keys.length * FDIM);
  keys.forEach((k, i) => recogCache.feats.set(shapeFeature(norm[k]), i * FDIM));
}

function recognizeShape(strokes, limit) {
  if (recogCache.norm !== S.norm) prepareRecognizer(S.norm);
  const input = normalize(strokes.map(resample));
  const f = shapeFeature(input);
  const { keys, feats, joins } = recogCache;
  const near = keys.map((k, i) => {
    let dot = 0;
    for (let d = 0, o = i * FDIM; d < FDIM; d++) dot += f[d] * feats[o + d];
    return [k, 1 - dot];
  }).sort((a, b) => a[1] - b[1]);
  const same = near.slice(SHORTLIST).filter(([k]) => S.norm[k].length === input.length)
    .map((x) => [x, roughDist(input, S.norm[x[0]])]).sort((a, b) => a[1] - b[1]).slice(0, SHORTLIST_SAME).map((x) => x[0]);
  const pool = near.slice(0, SHORTLIST).concat(same);
  const inJ = joinTable(input);
  return pool.map(([k, fd]) => {
    const tm = S.norm[k];
    const tmJ = joins[k] || (joins[k] = joinTable(tm));
    const diff = Math.abs(tm.length - input.length);
    return [k, Math.min(scoreFree(input, tm), scoreJoin(inJ, tmJ)) + 0.5 * fd + 0.004 * diff];
  }).sort((a, b) => a[1] - b[1]).slice(0, limit).map((x) => x[0]);
}

/* ---- ひらがなの ゛（てんてん）と ゜（まる）の 見分け ----
 * 形の 近さだけだと、つづけて 書いた ゛を ゜と 読みがち。そこで、書いた線に
 * 「ぐるっと 回る 小さな 線」が 右上に あるか どうかで 決める。 */
const DAKU_FROM_K = 'かきくけこさしすせそたちつてとはひふへほ';
const DAKU_TO_K = 'がぎぐげござじずぜぞだぢづでどばびぶべぼ';
const HANDAKU_TO_K = 'ぱぴぷぺぽ';
function boxOf(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0) };
}
// 小さくて、右上に ある 線か
function isMarkPlace(stroke, all) {
  const b = boxOf(stroke);
  return b.size < all.size * 0.45 && b.x > all.x && b.y < all.y;
}
function isMaru(stroke, all) {
  if (!isMarkPlace(stroke, all)) return false;
  const p = resample(stroke);
  let len = 0, turn = 0, prev = null;
  for (let i = 1; i < p.length; i++) {
    const d = dist2(p[i], p[i - 1]);
    if (!d) continue;
    const a = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]);
    if (prev !== null) turn += Math.atan2(Math.sin(a - prev), Math.cos(a - prev));
    prev = a; len += d;
  }
  // 同じ むきに 大きく 回って、はじめと おわりが 近い
  return Math.abs(turn) > 3.6 && dist2(p[0], p[p.length - 1]) < len * 0.35;
}

function recognize(strokes, limit = 8) {
  if (!strokes.length) return [];
  let out = recognizeShape(strokes, Math.max(limit, 8));
  const marked = (c) => DAKU_TO_K.includes(c) || HANDAKU_TO_K.includes(c);
  if (!out.slice(0, 3).some(marked)) return out.slice(0, limit);
  const all = boxOf(strokes.flat());
  const front = (c) => { out = [c, ...out.filter((x) => x !== c)]; };
  if (strokes.some((s) => isMaru(s, all))) {
    const i = DAKU_TO_K.indexOf(out[0]) - DAKU_TO_K.indexOf('ば');
    if (out[0] && DAKU_TO_K.includes(out[0]) && i >= 0) front(HANDAKU_TO_K[i]);
  } else {
    // まるが ないので ゜の 字は うしろへ
    if (HANDAKU_TO_K.includes(out[0])) front(DAKU_TO_K[DAKU_TO_K.indexOf('ば') + HANDAKU_TO_K.indexOf(out[0])]);
    out = [...out.filter((c) => !HANDAKU_TO_K.includes(c)), ...out.filter((c) => HANDAKU_TO_K.includes(c))];
    // さいごの 2本が 右上の 小さな 線なら ゛。のこりの 線で もとの 字を たしかめる
    const body = strokes.slice(0, -2);
    if (body.length && strokes.slice(-2).every((s) => isMarkPlace(s, all))) {
      const base = recognizeShape(body, 1)[0];
      if (DAKU_FROM_K.includes(base)) front(DAKU_TO_K[DAKU_FROM_K.indexOf(base)]);
    }
  }
  return out.slice(0, limit);
}

/* ---------------- 手書きキャンバス ---------------- */
class HandCanvas {
  constructor(canvas, { onStrokeEnd, onChange } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.strokes = [];      // 0〜1 の点列
    this.current = null;
    this.cleared = null;     // 「けす」で けした 線（まちがえたとき もどせるように とっておく）
    this.pointer = null;     // いま書いている 指・ペン（ほかの指や 手のひらは むしする）
    this.onStrokeEnd = onStrokeEnd;   // (points) => true なら のこす
    this.onChange = onChange;
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => this.up(e));
    canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }
  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.redraw();
  }
  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  down(e) {
    if (this.disabled) return;
    e.preventDefault();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType === 'pen') {
      HandCanvas.lastPen = e.timeStamp;            // ペンが 来たら、先に ふれていた 手のひらの線は すてる
    } else {
      if (this.pointer !== null) return;     // 書いている とちゅうの 2本目の指・手のひら
      if (e.pointerType === 'touch' && e.timeStamp - HandCanvas.lastPen < 1500) return; // ペンを 使っている あいだの 手のひら
    }
    this.pointer = e.pointerId;
    this.cleared = null;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* とれない環境 */ }
    this.current = [this.pos(e)];
    this.redraw();
  }
  move(e) {
    if (!this.current || e.pointerId !== this.pointer) return;
    e.preventDefault();
    if (e.pointerType === 'pen') HandCanvas.lastPen = e.timeStamp;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) this.current.push(this.pos(ev));
    this.redraw();
  }
  up(e) {
    if (!this.current || e.pointerId !== this.pointer) return;
    if (e.pointerType === 'pen') HandCanvas.lastPen = e.timeStamp;
    const s = this.current;
    this.current = null;
    this.pointer = null;
    if (s.length === 1) s.push([s[0][0] + 0.001, s[0][1] + 0.001]);
    const keep = this.onStrokeEnd ? this.onStrokeEnd(s) : true;
    if (keep !== false) this.strokes.push(s);
    this.redraw();
    this.onChange && this.onChange(this.strokes);
  }
  clear(keep = true) {
    this.cleared = keep ? (this.strokes.length ? this.strokes : this.cleared) : null;
    this.strokes = []; this.current = null; this.pointer = null; this.redraw(); this.onChange && this.onChange(this.strokes); }
  undo() {
    if (!this.strokes.length && this.cleared) { this.strokes = this.cleared; this.cleared = null; } else this.strokes.pop();
    this.redraw(); this.onChange && this.onChange(this.strokes); }
  redraw() {
    const { ctx, canvas } = this;
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = Math.max(4, w * 0.035);
    const all = this.current ? [...this.strokes, this.current] : this.strokes;
    for (const s of all) {
      ctx.beginPath();
      ctx.moveTo(s[0][0] * w, s[0][1] * h);
      for (let i = 1; i < s.length - 1; i++) {
        const mx = (s[i][0] + s[i + 1][0]) / 2, my = (s[i][1] + s[i + 1][1]) / 2;
        ctx.quadraticCurveTo(s[i][0] * w, s[i][1] * h, mx * w, my * h);
      }
      const last = s[s.length - 1];
      ctx.lineTo(last[0] * w, last[1] * h);
      ctx.stroke();
    }
  }
}
HandCanvas.lastPen = -1e9;   // ペンを 使った 時刻（どの マスでも 手のひらを むしできるように 共通）

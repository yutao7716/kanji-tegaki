/* よみの タイピングの「時間と 正確さ」（英単語アプリと 同じ 考え方。打けん数で はかる）
 * 時間は さいしょの 1打から。こたえを 見ている 間と、画面を はなれた 間は 入れない */
'use strict';

// ランクの しきい値（スコア）。あとで かえる ときは ここだけ
const RANKS = [['D', 0], ['C', 15], ['B', 25], ['A', 35], ['S', 45], ['S+', 60]];
const CHEER = { 'S+': 'タイピング名人《めいじん》！ すごい速《はや》さと正《ただ》しさだね。', S: 'すばらしい！ あと少《すこ》しで S+。', A: 'よくできました！', B: 'いい調子《ちょうし》！ もう一度《いちど》で A をねらおう。',
  C: '正《ただ》しさを大切《たいせつ》に、ゆっくりで大丈夫《だいじょうぶ》。', D: 'まずはゆっくり、間違《まちが》えずに打《う》ってみよう。' };

const Stat = { ms: 0, since: null, started: false, keys: 0, miss: 0, hi: 0, timer: null };

function statReset() {
  clearInterval(Stat.timer);
  Object.assign(Stat, { ms: 0, since: null, started: false, keys: 0, miss: 0, hi: 0, timer: null });
  statShow();
}
const statTime = () => (Stat.ms + (Stat.since === null ? 0 : performance.now() - Stat.since)) / 1000;
function statShow() { $('#clock').textContent = Q.type === 'yomi' ? `時間 ${statTime().toFixed(1)}秒` : ''; }
function statPause() {
  if (Stat.since !== null) { Stat.ms += performance.now() - Stat.since; Stat.since = null; }
  clearInterval(Stat.timer);
  statShow();
}
function statResume() {
  if (!Stat.started || Stat.since !== null) return;
  Stat.since = performance.now();
  clearInterval(Stat.timer);
  Stat.timer = setInterval(statShow, 100);
}
function statKey() {
  if (Stat.started) return;
  Stat.started = true;
  statResume();
}

// 打った ローマ字が、正しい 打ち方の「とちゅうまで」に なっているか
function onTheWay(units, text, i = 0) {
  if (!text) return true;
  if (i >= units.length) return false;
  return units[i].opts.some((o) => (text.startsWith(o) ? onTheWay(units, text.slice(o.length), i + 1) : o.startsWith(text)));
}
// 自由に 打っている ときの 1打（正しいか どうかは、画面では 知らせない）
function statFree(q, romaji) {
  statKey();
  if ((q.alts || [q.yomi]).some((y) => onTheWay(unitsOf(y), romaji))) {
    if (romaji.length > Stat.hi) { Stat.keys++; Stat.hi = romaji.length; }
  } else Stat.miss++;
}

function rankOf(score) { return RANKS.reduce((r, x) => (score >= x[1] ? x : r))[0]; }

// けっか画面。save が true の ときだけ 自己ベストを のこす
function statResult(key, save) {
  const box = $('#stats');
  box.hidden = Q.type !== 'yomi' || !Stat.keys;
  if (box.hidden) return;
  const time = Math.max(statTime(), 0.1);
  const acc = Math.round((Stat.keys / (Stat.keys + Stat.miss)) * 100);
  const kpm = Math.round((Stat.keys / time) * 60);
  const score = kpm * (acc / 100) ** 3;
  const rank = rankOf(score), idx = RANKS.findIndex((r) => r[0] === rank);
  let next = '一番上《いちばんうえ》のランクです！';
  if (idx < RANKS.length - 1) {
    const [name, th] = RANKS[idx + 1];
    const needKpm = Math.ceil(th / Math.max(acc / 100, 0.01) ** 3);
    const needAcc = Math.ceil(100 * Math.cbrt(th / Math.max(kpm, 1)));
    next = `次《つぎ》の <b>${name}</b> ランクまであとスコア ${Math.max(Math.ceil(th - score), 1)}点《てん》！<br>`
      + `今《いま》の正確《せいかく》さ ${acc}% のままなら、1分《ぷん》あたり <b>${needKpm}打《だ》</b>`
      + (needAcc <= 100 && needAcc > acc ? `<br>今《いま》の速《はや》さのままなら、正確《せいかく》さ <b>${needAcc}%</b>` : '');
  }
  const all = store.get('drillSpeed', {}), best = all[key];
  let prev = '';
  if (save) {
    if (best) {
      const d = time - best.time;
      prev = `前回《ぜんかい》までのベスト：${best.time.toFixed(1)}秒《びょう》（${d < 0 ? `${(-d).toFixed(1)}秒《びょう》速《はや》くなった！` : `あと ${d.toFixed(1)}秒《びょう》`}）`;
    }
    if (!best || score > best.score) {
      store.set('drillSpeed', { ...all, [key]: { score, rank, time, acc, kpm } });
      if (best) prev += ' <span class="d-newbest">自己《じこ》ベスト更新《こうしん》</span>';
    }
  }
  box.innerHTML = `<div class="d-rank">${rank}</div><p>${CHEER[rank]}</p>
    <div class="d-ladder">${RANKS.map((r, i) => `<span class="${i < idx ? 'done' : i === idx ? 'cur' : ''}">${r[0]}</span>`).join('')}</div>
    <div class="d-stats">${[['時間《じかん》（秒《びょう》）', time.toFixed(1)], ['1分《ぷん》の打鍵数《だけんすう》', kpm], ['正確《せいかく》さ（%）', acc], ['ミス', Stat.miss]]
    .map(([l, v]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
    <p class="d-next">${next}</p>${prev ? `<p>${prev}</p>` : ''}`;
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) statPause();
  else if (!$('#quizView').hidden && !Q.done) statResume();
});

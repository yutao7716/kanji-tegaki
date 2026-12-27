/* ひらがなの「まとめて書き」：ならんだ マスに 1文字ずつ 書いて、まとめて しらべる */
'use strict';

const MULTI_MAX = 12;          // よみは 12文字まで
const SMALL_AUTO = 'やゆよつ';  // 小さく書いたら ゃゅょっ に する 字
const multi = { cells: [], sel: 0 };

// 書いた大きさ（マスに 対する 割合）
function cellSize(cell) {
  const pts = cell.pad.strokes.flat();
  if (!pts.length) return 0;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}
function cellChar(i) {
  const c = multi.cells[i];
  if (!c.base) return '';
  if (c.mod !== null) return c.mod;          // ボタンで なおした字
  // ほかの字より ずっと小さく 書いた「や・ゆ・よ・つ」は 小さい字に する
  if (i > 0 && SMALL_AUTO.includes(c.base)) {
    const biggest = Math.max(0, ...multi.cells.filter((x) => x !== c && x.base).map(cellSize));
    if (cellSize(c) < biggest * 0.6) return modifyLast(c.base, 'small');
  }
  return c.base;
}
const multiText = () => multi.cells.map((_, i) => cellChar(i)).join('');

function recognizeCell(i) {
  const c = multi.cells[i];
  clearTimeout(c.timer); c.timer = null;
  if (!c.dirty) return;
  c.dirty = false;
  c.cands = c.pad.strokes.length ? recognize(c.pad.strokes, 6) : [];
  c.base = c.cands[0] || '';
  c.mod = null;
  renderMulti();
}
const flushMulti = (except) => multi.cells.forEach((_, i) => { if (i !== except) recognizeCell(i); });

function selectCell(i) {
  multi.sel = i;
  renderMulti();
}

function renderMulti() {
  multi.cells.forEach((c, i) => {
    const ch = cellChar(i);
    c.el.classList.toggle('active', i === multi.sel);
    c.label.textContent = ch;
    c.label.hidden = !ch;
  });
  const text = multiText();
  $('#multiText').textContent = text || '左《ひだり》のマスから順《じゅん》に書《か》いてね';
  $('#multiText').classList.toggle('empty', !text);
  const c = multi.cells[multi.sel];
  $('#multiCands').innerHTML = c.cands.map((k) => `<button class="cand kana${k === c.base && c.mod === null ? ' first' : ''}" data-kana="${k}">${k}</button>`).join('');
  document.querySelectorAll('#multiMods button').forEach((b) => { b.disabled = b.dataset.mod === 'clear' ? !c.pad.strokes.length : !c.base; });
  $('#multiAll').disabled = !multi.cells.some((x) => x.pad.strokes.length);
  $('#multiGo').disabled = !text && !multi.cells.some((x) => x.dirty);
}

function clearCell(i) {
  const c = multi.cells[i];
  clearTimeout(c.timer);
  c.pad.clear(false);
}

// 画面の 形に 合わせて、マスの 数（よこ）と 大きさを きめる
function layoutMulti() {
  const box = $('#multiGridBox');
  const W = box.clientWidth - 8, H = box.clientHeight - 8, gap = 8;
  if (!W || !H) return;
  let best = { size: 0, cols: 4 };
  for (const cols of [6, 4, 3]) {
    const rows = MULTI_MAX / cols;
    const size = Math.min((W - gap * (cols - 1)) / cols, (H - gap * (rows - 1)) / rows, 220);
    if (size > best.size) best = { size, cols };
  }
  $('#multiGrid').style.gridTemplateColumns = `repeat(${best.cols}, ${Math.floor(best.size)}px)`;
  $('#multiGrid').style.gridAutoRows = `${Math.floor(best.size)}px`;
}

function openMulti() {
  $('#dlgMulti').showModal();
  layoutMulti();
  renderMulti();
}

function setupMulti() {
  document.body.insertAdjacentHTML('beforeend', `<dialog id="dlgMulti" class="multi">
    <div class="multi-head"><h2>まとめて書《か》く</h2><p id="multiText" class="multi-text" role="status"></p><button class="close" data-close>閉《と》じる</button></div>
    <div class="multi-tools">
      <div class="multi-cands" id="multiCands" aria-label="えらんだ マスの こうほ"></div>
      <div class="multi-mods" id="multiMods">
        <button class="key mod" data-mod="daku" aria-label="゛てん">゛</button>
        <button class="key mod" data-mod="handaku" aria-label="゜まる">゜</button>
        <button class="key mod" data-mod="small" aria-label="ちいさく">小</button>
        <button class="pill orange" data-mod="clear">このマスを消《け》す</button>
      </div>
    </div>
    <div class="multi-grid-box" id="multiGridBox"><div class="multi-grid" id="multiGrid"></div></div>
    <div class="btn-row">
      <button class="big orange" id="multiAll">🧽 全部《ぜんぶ》消《け》す</button>
      <button class="big blue" id="multiGo">🔍 調《しら》べる</button>
    </div>
  </dialog>`);

  for (let i = 0; i < MULTI_MAX; i++) {
    const el = document.createElement('div');
    el.className = 'pad multi-cell';
    el.innerHTML = `<svg class="grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line x1="50" y1="0" x2="50" y2="100"/><line x1="0" y1="50" x2="100" y2="50"/></svg>
      <canvas aria-label="${i + 1}文字目の マス"></canvas><span class="multi-label" hidden></span>`;
    $('#multiGrid').appendChild(el);
    const cell = { el, label: el.querySelector('.multi-label'), cands: [], base: '', mod: null, timer: null, dirty: false };
    cell.pad = new HandCanvas(el.querySelector('canvas'), {
      onChange: () => {
        clearTimeout(cell.timer);
        cell.dirty = true;
        if (!cell.pad.strokes.length) { recognizeCell(i); return; }
        cell.timer = setTimeout(() => recognizeCell(i), 700);
        $('#multiGo').disabled = false;
        $('#multiAll').disabled = false;
      },
    });
    el.addEventListener('pointerdown', (ev) => {
      // ペンで 書きはじめたら、ほかの マスに ふれている 手のひらの 線は すてる
      if (ev.pointerType === 'pen') {
        multi.cells.forEach((o) => {
          if (o !== cell && o.pad.current) { o.pad.current = null; o.pad.pointer = null; o.pad.redraw(); }
        });
      }
      flushMulti(i);
      selectCell(i);
    }, true);
    multi.cells.push(cell);
  }

  $('#multiCands').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const c = multi.cells[multi.sel];
    c.base = b.dataset.kana; c.mod = c.base;
    renderMulti();
  };
  $('#multiMods').onclick = (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.mod === 'clear') { clearCell(multi.sel); return; }
    recognizeCell(multi.sel);
    const c = multi.cells[multi.sel];
    c.mod = modifyLast(cellChar(multi.sel), b.dataset.mod);
    renderMulti();
  };
  $('#multiAll').onclick = () => { multi.cells.forEach((_, i) => clearCell(i)); selectCell(0); };
  $('#multiGo').onclick = () => {
    flushMulti();
    const text = multiText();
    if (!text) return;
    $('#dlgMulti').close();
    setQuery(text);
    $('#multiAll').onclick();
    renderResults();
    $('#resultArea').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $('#dlgMulti [data-close]').onclick = () => $('#dlgMulti').close();
  new ResizeObserver(layoutMulti).observe($('#multiGridBox'));
}

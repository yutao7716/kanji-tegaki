// 画面の 文言は「漢字《よみ》」と 書くと、ふりがな（ルビ）になる
(() => {
  const RE = /([一-龠々]+)《([^》]*)》/g;
  const plain = (s) => s.replace(RE, '$1');
  const SKIP = new Set(['OPTION', 'TEXTAREA', 'SCRIPT', 'STYLE', 'TITLE']);
  function convert(node) {
    const s = node.data, p = node.parentNode;
    if (!p || !s.includes('《')) return;
    if (SKIP.has(p.nodeName) || p.namespaceURI !== 'http://www.w3.org/1999/xhtml') { if (plain(s) !== s) node.data = plain(s); return; }
    const parts = s.split(RE);
    if (parts.length < 2) return;
    const wrap = document.createElement('rb-t');   // flex の ボタンでも 文が ばらけない ように まとめる
    for (let i = 0; i < parts.length; i += 3) {
      if (parts[i]) wrap.append(parts[i]);
      if (i + 1 < parts.length) {
        const ruby = document.createElement('ruby'), rt = document.createElement('rt');
        rt.textContent = parts[i + 2];
        ruby.append(parts[i + 1], rt);
        wrap.append(ruby);
      }
    }
    p.replaceChild(wrap, node);
  }
  function scan(root) {
    if (root.nodeType === 3) return convert(root);
    if (root.nodeType !== 1) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
    while (w.nextNode()) list.push(w.currentNode);
    list.forEach(convert);
  }
  new MutationObserver((ms) => {
    for (const m of ms) { if (m.type === 'characterData') convert(m.target); else m.addedNodes.forEach(scan); }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  scan(document.documentElement);
  window.rubyPlain = plain;
})();

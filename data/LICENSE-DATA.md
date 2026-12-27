# データのライセンス

このフォルダのデータ（`kanji.json` `strokes.json` `extras.json`）と、`ios/KanjiTegaki/` 内の同じ名前のファイルは、
**Creative Commons 表示 - 継承 3.0（CC BY-SA 3.0）** で提供します。
https://creativecommons.org/licenses/by-sa/3.0/deed.ja

## 出典

- **strokes.json（書き順データ）・extras.json の部首**
  KanjiVG — Copyright (C) Ulrich Apel — CC BY-SA 3.0
  https://kanjivg.tagaini.net/
  元の SVG から、各画を 16 点に間引いた座標に変換しています。
- **kanji.json の読み**
  KANJIDIC2（Electronic Dictionary Research and Development Group, CC BY-SA 4.0）と照合しています。
  https://www.edrdg.org/wiki/index.php/KANJIDIC_Project
- **意味・つかいかた・にた意味のことば・反対の意味の漢字・四字熟語・ことわざの説明**
  このプロジェクトで作成した子ども向けの下書きです。
- **学年**
  文部科学省「学年別漢字配当表」（2020年度から実施）にもとづいています。

`words.json`（よみ版のことば）は、JMdict（Electronic Dictionary Research and Development Group, CC BY-SA 4.0）から、
よく使う印の付いた常用漢字の語を抜き出し、子ども向けでない語を除いたものです。このファイルは **CC BY-SA 4.0** で提供します。
https://creativecommons.org/licenses/by-sa/4.0/deed.ja
https://www.edrdg.org/edrdg/licence.html

`drill/readings.js`（テストたいさくの 音読み・訓読み問題）は、`kanji.json` の読み（KANJIDIC2 と照合）と `words.json`（JMdict）から自動で作成したもので、**CC BY-SA 4.0** で提供します。

`furigana.json`（「ふつう」の説明のふりがな）は、このプロジェクトで作成したものです（CC BY-SA 3.0）。

`special.json`（特別な読み）は、常用漢字表の付表の語と、広く使われる読み5語をまとめたものです。

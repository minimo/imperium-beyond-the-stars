# IMPERIUM: BEYOND THE STARS

半リアルタイムの3D銀河戦略シミュレーション。`index.html` を開くだけで動きます(Three.jsも埋め込み済みで、通信は不要)。

- 読み込むと自動で進行します。クリックやキー入力で指揮を引き継ぎ、15秒間操作がないと自動に戻ります(「注視」している間と、選んだ艦隊が動いている間は、戻らずに追い続けます)。
- 全体の操作(時間・視点・手動と自動の切り替え・外交など)は画面上部の帯に、選んだ対象への命令はその対象の横に出ます。操作の一覧は、帯の右側の「操作方法」にあります。
- 帯の右側の「セーブ」から、5か所のスロットに保存・読み込みできます。自分で命令を出した銀河は、約1分ごとと画面を離れるときに自動でも保存されます(1か所)。次に開くと「続きから」が出ます。
- セーブはブラウザーの中(IndexedDB)に残ります。ブラウザーのデータを消すとセーブも消え、別のブラウザーや別の端末へは引き継がれません。
- `index.html#seed=123` のように指定すると、同じ銀河で始まります(このときは「続きから」を出しません)。

## 開発

```sh
npm install
npm run build          # src/ から index.html を生成
npm run test:browser -- save resume # 変更に関わる組だけを検証(Chromiumが必要、CHROME=実行ファイルで指定可)
npm run test:browser   # 全部の組を検証(時間がかかる)
node tools/sim-test.mjs det 5 200   # 同じシードで同じ結果になるか
node tools/sim-test.mjs save 21 400 # 保存して復元した銀河が、元の銀河と同じように進むか
```

変更した場所と、流すテストの目安:

| 変更した場所 | 流すテスト |
| --- | --- |
| `src/sim/` | `sim-test.mjs` の `det` と `save`、組は `auto`(会戦や艦の動きなら `frame` `perf` も) |
| `src/save.js` | `save` `resume` |
| `src/input.js` | `control` `touch` |
| `src/director.js` | `auto` `follow` |
| `src/render/camera.js`、`view.js` | `center` `follow` `frame` |
| `src/render/` のほか(形・材質・星) | `auto` `perf` |
| `src/ui/hud.js`、`style.css` | `panel` `scroll` `layout` `touch` |
| `src/ui/overlay.js` | `popup` `center` `frame` |
| `src/main.js` | `control` `end` と、触った機能の組 |

- `src/sim/` 描画に依存しないシミュレーション(固定刻み0.1秒)
- 会戦の速さは `src/sim/data.js` の `BATTLE_PACE`(1 で銀河と同じ速さ、小さいほどゆっくり)。撃ち合いが起きている星系だけに効く。変えたら `npm run build`
- `src/save.js` セーブの保存先。銀河の状態の項目を変えて古いセーブを読めなくしたら、ここの `VERSION` を上げる(古いセーブは一覧で読み込めないと表示される)
- `src/render/` 描画、`src/ui/` 画面表示、`src/director.js` 自動カメラ、`src/audio.js` 音の合成

## テスト用API

`window.__game.state()` / `window.__game.act(name, args)` / `window.__game.diagnostics()`

例: `__game.act('move', { fleet: 12, sys: 5, queue: true })`、`__game.act('speed', { value: 4 })`、`await __game.act('save', { slot: 1 })`、`await __game.act('load', { slot: 1 })`

# IMPERIUM: BEYOND THE STARS

半リアルタイムの3D銀河戦略シミュレーション。`index.html` を開くだけで動きます(Three.jsも埋め込み済みで、通信は不要)。

- 読み込むと自動で進行します。クリックやキー入力で指揮を引き継ぎ、15秒間操作がないと自動に戻ります。
- 操作方法は画面右上の「操作」にあります。
- `index.html#seed=123` のように指定すると、同じ銀河で始まります。

## 開発

```sh
npm install
npm run build          # src/ から index.html を生成
npm run test:browser   # 自動進行・操作・勝敗・タッチ・性能の検証(Chromiumが必要、CHROME=実行ファイルで指定可)
node tools/sim-test.mjs det 5 200   # 同じシードで同じ結果になるか
```

- `src/sim/` 描画に依存しないシミュレーション(固定刻み0.1秒)
- 会戦の速さは `src/sim/data.js` の `BATTLE_PACE`(1 で銀河と同じ速さ、小さいほどゆっくり)。撃ち合いが起きている星系だけに効く。変えたら `npm run build`
- `src/render/` 描画、`src/ui/` 画面表示、`src/director.js` 自動カメラ、`src/audio.js` 音の合成

## テスト用API

`window.__game.state()` / `window.__game.act(name, args)` / `window.__game.diagnostics()`

例: `__game.act('move', { fleet: 12, sys: 5, queue: true })`、`__game.act('speed', { value: 4 })`

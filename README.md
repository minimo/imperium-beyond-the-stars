# IMPERIUM: BEYOND THE STARS

半リアルタイムの3D銀河戦略シミュレーション。`index.html` を開くだけで動きます(Three.jsも埋め込み済みで、通信は不要)。

- 読み込むと自動で進行します。クリックやキー入力で指揮を引き継ぎ、15秒間操作がないと自動に戻ります(「注視」している間と、選んだ艦隊が動いている間は、戻らずに追い続けます)。
- 初めて開くとチュートリアルを勧めます。練習用の銀河で、視点・建設・時間・調査・領有・研究・会戦を、光っている所を押しながら順に試せます。帯の右側の「操作方法」からいつでも始められ、それまでの銀河はオートセーブに残ります(練習の間はオートセーブしません)。
- 全体の操作(時間・視点・手動と自動の切り替え・外交など)は画面上部の帯に、選んだ対象への命令はその対象の横に出ます。横のメニューは、命令を出し終えると閉じ、対象をもう一度クリックするとまた出ます。操作の一覧は、帯の右側の「操作方法」にあります。
- 会戦では、空母(戦闘機40・爆撃機25)、ドレッドノート(戦闘機40)、戦艦(戦闘機20)、巡洋艦(戦闘機10)が、敵が近づくと艦載機を自動で発艦させます。戦闘機は敵の艦載機と小型艦を優先して撃ち、爆撃機は大型艦を狙います。弾が尽きると帰艦し、落とされた分は時間がたつと補充されます。戦闘機はシールドを持ち、しばらく撃たれなければ戻ります(爆撃機にはありません)。
- 帯の右側の「セーブ」から、5か所のスロットに保存・読み込みできます。自分で命令を出した銀河は、約1分ごとと画面を離れるときに自動でも保存されます(1か所)。次に開くと「続きから」が出ます。
- セーブはブラウザーの中(IndexedDB)に残ります。ブラウザーのデータを消すとセーブも消え、別のブラウザーや別の端末へは引き継がれません。
- `index.html#seed=123` のように指定すると、同じ銀河で始まります(このときは「続きから」を出しません)。

## 会戦モード

`battle/index.html` を開くと、本編の会戦だけを遊べます(デモ)。戦艦を中心とする艦隊を率いて、敵の艦隊と戦います。初めは両軍が同じ構成です。

- 開始画面で、自軍と敵軍の国家(艦の形だけが変わり、性能は同じ)と規模(1vs1は1個艦隊、標準は7個艦隊、大規模は10個艦隊ずつ)を選びます。
- 「艦隊の構成を編集」で、どの規模でも、両軍の艦隊ごとに艦種と隻数を変えられます。1個艦隊は30隻まで、そのうち主力艦(戦艦・空母・ドレッドノート)は8隻までです。敵軍は、変えなければ自軍と同じ構成になります。変えた構成は、ページを閉じるまで残ります。
- 命令は艦隊単位です。艦隊を左クリックで選び、何もない所を右クリックで移動、敵を右クリックで集中攻撃。自由戦闘・維持・後退・陣形は、選んだ艦隊の横に出ます。横のメニューは、本編と同じく命令を出し終えると閉じます。
- 艦載機は本編と同じく自動で発艦します。選んだ艦隊の「出撃中」と「艦内」の機数は、右の詳細に出ます。
- 帯の「戦闘機」(V)を押すと、飛んでいる自軍の戦闘機からランダムに選んだ一機の視点になります。押すたびに別の機へ移ります。操縦席から見る「コックピット」と、少し後ろから見る「後方」を、帯の下のボタン(C)で切り替えられます。コックピットの計器は、3基の投影器の上に浮かぶ立体像です。左に自機(残弾・機体の状態と傾き)、中央に周囲のレーダー、右に目標の実際の形(距離・シールド・船体)が出ます。ドラッグで見回し、ホイールで拡大(後方では遠近)、「戻る」(Esc)で元の視点に戻ります。乗っている機が落とされるか帰艦すると、別の機へ移ります。
- 選んだ艦隊の横の「艦橋」(B)を押すと、その艦の艦橋からの視点になります(艦を直接押すとその艦、札や一覧から選ぶと旗艦)。帯の下のボタン(C)で、艦の後ろから見る「後方」に切り替えられます。どの艦種でも使え、見回し・拡大・右クリックの命令・「戻る」は、どちらの見方でも効きます。
- 戦闘機は自分で操縦できます。乗った直後は自動操縦で、クリックか操縦のキー・スティック・タップで引き継ぎます。「自動操縦」(P)で任せることもできます。戦闘機の視点にいる間は時間が1倍で進み、「戻る」(Esc)で視点を戻すと、乗る前の速さに戻ります。戦闘機の視点では、艦を押しても選択や命令は出ません。

  | | マウス | キー | ゲームパッド | タッチ |
  |---|---|---|---|---|
  | 旋回(上下は逆) | カーソルの方へ | 矢印・WASD(Q / E で傾ける) | 左スティック(十字の左右で傾ける) | なぞった方へ |
  | レーザー | 左ボタン | Z | R2 | 敵を正面に入れると自動 |
  | 誘導弾 | 右ボタン | X | R1 | 2本目の指でタップ |
  | 加速 / 減速 | | F(減速) | ○ / ×(離しても速さを保つ) | |
  | ブースト | | Shift | △ | 2本目の指で長押し |
  | 目標の切り替え | | Tab・R | L1 | |
  | 見回し | 中ボタンでドラッグ | | 右スティック | |
  | 視点 / 自動操縦 / 戻る | 帯の下のボタン | C / P / Esc | □ / なし / SELECT の長押し | 帯の下のボタン |
  | 敵の自動追尾 | | | L2 | |
  | 上下の切り替え | I キー | I | 右スティックの押し込み | |

  自動追尾は、狙っている敵を追う舵と速さを機に任せます。撃つのとブーストは自分で行います。倒すと次の敵を追い、もう一度押すかスティックを動かすと手動に戻ります。

  上下は操縦桿と同じ向きで、上へ動かすと機首が下がり、下へ動かすと上がります。切り替えると、次に開いたときも引き継ぎます。

  ゲームパッドのボタンは PlayStation の名前で書いています(Xbox では × が A、○ が B、□ が X、△ が Y、L1・L2・R1・R2 が LB・LT・RB・RT)。START で一時停止(開始画面では会戦開始)、SELECT で戦闘機に乗る・別の機へ移る、十字の上下で時間の速度を変えます。
- レーザーは撃ち続けると過熱して、冷えるまで止まります。誘導弾は、敵を正面に捉え続けて「ロックオン」と出てから撃てます。6発あり、少しずつ補充されます。ブーストはゲージが続く間だけ効き、使った分は時間がたつと戻ります。使い切ったら、押し直すまで効きません。
- 撃墜されると、操縦がきかないまま炎を引いて空走し、しばらくして爆発します。迎撃ミサイルや誘導弾を受けたときと、艦に激突したときは、その場で爆発します。
- 残存戦力が開始時の20%を切った側が敗走します。戦闘時間が10分に達したら、残存戦力の割合が低い側(同じなら自軍)が敗走します。2倍速で1回2〜3分ほどです。
- 交戦の開始、艦の轟沈、艦隊の半減や全滅などの出来事は左下に出ます。帯の「履歴」で、その会戦の分をすべて見返せます。通知や履歴の行を押すと、起きた所へ視点が移ります。小型艦の沈没は、両軍あわせて60隻以下の会戦でだけ通知し、履歴にはいつも残します。
- 内政・研究・外交・補給・増援・セーブはありません。
- `battle/index.html#seed=5&me=synod&foe=khanate&size=large` のように、シード・国家・規模を指定できます。国家は `empire` `republic` `federation` `commune` `hegemony` `synod` `combine` `khanate`、規模は `single` `normal` `large` です。

## 開発

```sh
npm install
npm run build          # src/ から index.html と battle/index.html を生成
npm run test:browser -- save resume # 変更に関わる組だけを検証(Chromiumが必要、CHROME=実行ファイルで指定可)
npm run test:browser   # 全部の組を検証(時間がかかる)
npm run test:battle -- command end  # 会戦モードの画面を検証(組は start army command log bridge fighter pilot pad airframes end touch perf、引数なしで全部)
node tools/battle-sim.mjs check     # 会戦モードの命令・敗走・決定性を描画なしで検証
node tools/battle-sim.mjs odds 10 large # 戦い方ごとの勝率と所要時間(調整用。規模は single normal large)
node tools/sim-test.mjs det 5 200   # 同じシードで同じ結果になるか
node tools/sim-test.mjs save 21 400 # 保存して復元した銀河が、元の銀河と同じように進むか
```

### 戦闘機の外装を編集する

Blender 5.1 で [fighter.blend](art/fighter/fighter.blend) を開くと、8つの国家様式と宇宙海賊の戦闘機が並びます。[斜め前](art/fighter/fighter-lineup.jpg)・[上面](art/fighter/fighter-plan.jpg)・[後方](art/fighter/fighter-aft.jpg) で同じ縮尺の機体を比較できます。外板や灯火の拡大見本は [帝国](art/fighter/fighter-front.jpg)・[通商連邦](art/fighter/fighter-modular.jpg)・[星海汗国](art/fighter/fighter-blade-aft.jpg) にあります。

- ゲームでは艦艇と同じく所属国の `style` で形を決め、`Faction.<style>` の見本色を所属国の色に置き換えます。各機の親オブジェクトは一覧の配置用です。
- 機体は全長 12 m、機首が −Y、上が +Z。配置用の親を外した機体の原点が飛行の基準です。書き出し時に位置・回転・拡縮を適用し、glTF の +Z が機首、+Y が上になります。
- 各国のコレクションに、外板や翼の `Airframe`、風防などの `Canopy`、遠景用の `Distance` があります。`Cabin` は撮影用の座席と計器です。ゲームの外から見た風防は星空を映し、操縦席に入ると専用の内装に切り替わります。
- 非表示の `Sockets` には視点の位置を表す `Eye` と、噴射位置を表す空オブジェクトがあります。噴射の大きさは各ノズルのカスタムプロパティ `power` で調整できます。
- `finish.py` の共通マテリアルは `UV0` の 1 周を 4 m として、1536 px の外板を繰り返します。新しい部品もこの密度で展開します。円筒のポッドは周長に沿って展開します。
- `panels.py` は塗膜、整備蓋、リベットを生成し、約119万三角形の原型から接線空間の法線を平面に焼きます。`FTR_BaseColor` は sRGB、`FTR_Normal` と `FTR_ORM` は Non-Color です。ORM の R は溝の遮蔽、G は粗さ、B は下地金属の露出です。各塗料に設定した金属度、粗さ、識別色に重ねます。
- `export` では `occlusion.py` が 9 機を重ねずに `UV1` へ展開し、部品間の遮蔽を 2048 px の `FTR_AO` に焼きます。ゲームでは `fighter.glb` と 4 枚の WebP を組にして使います。`src/render/fighterfinish.js` が細かな塗装のむらと、星空・恒星・閃光の反射を加えます。遠景用の機体はマップの読み出しを省きます。

手で編集した場合は保存後に `export` から実行します。`panels` は共通外板を変更したとき、`model` はスクリプトから作業用ファイルを作り直すときに使います。`model` は既存の `.blend` を上書きします。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
# $B -b --factory-startup -P art/fighter/fighter.py -- panels
# $B -b --factory-startup -P art/fighter/fighter.py -- model
$B -b --factory-startup -P art/fighter/fighter.py -- export
$B -b --factory-startup -P art/fighter/fighter.py -- render front,modular,blade-aft,rear,top,lineup,plan,aft 2100
npm run build
npm run test:battle -- airframes fighter
```

### 操縦席の作り直し

1段ずつ、上から順に実行します。GPU で合わせて数分から十数分かかります。

```sh
B=/Applications/Blender.app/Contents/MacOS/Blender
$B -b --factory-startup -P art/cockpit/cockpit.py -- model                    # 造形とUV → cockpit.blend
$B -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- look front 40    # 下見(横・縦の角度と画角も指定できる)
$B -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- export           # 形 → cockpit.glb
$B -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- labels           # パネルの文字
$B -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- surface          # 色・法線・粗さ・金属・遮蔽(surface BC のように1種類だけも可)
$B -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- light 160        # 灯りの系統ごとの明るさ(light 160 cove のように1系統だけも可)
$B -b art/cockpit/cockpit.blend -P art/cockpit/cockpit.py -- env              # 金属に映る全周の絵
npm run build
```

変更した場所と、流すテストの目安:

| 変更した場所 | 流すテスト |
| --- | --- |
| `src/sim/` | `sim-test.mjs` の `det` と `save`、組は `auto` `tutorial`(会戦や艦の動きなら `frame` `perf` も) |
| `src/save.js` | `save` `resume` |
| `src/input.js` | `control` `touch` |
| `src/tutorial.js` | `tutorial` `tutorial-touch` `tutorial-back` `save` |
| `src/director.js` | `auto` `follow` |
| `src/render/camera.js`、`view.js` | `center` `follow` `frame` |
| `src/render/` のほか(形・材質・星) | `auto` `perf` |
| `src/render/cockpit.js` `holo.js`、`src/assets/cockpit/` | `test:battle` の `fighter` |
| `src/battle/flight.js` `pilot.js` `eye.js`、`src/render/downed.js` | `test:battle` の `bridge` `fighter` `pilot` `pad` |
| `art/fighter/`、`src/render/fightergeo.js` `glb.js`、`src/assets/fighter/` | `test:battle` の `fighter` `perf` |
| `src/ui/hud.js`、`style.css` | `panel` `scroll` `layout` `touch` |
| `src/ui/overlay.js` | `popup` `center` `frame` |
| `src/main.js` | `control` `end` と、触った機能の組 |
| `src/battle/` | `battle-sim.mjs check`、`test:battle` の触った機能の組 |

会戦モードは `src/sim/combat.js` `fleet.js` `units.js`、`src/render/`、`src/input.js`、`src/ui/hud.js` `overlay.js` `style.css` を本編と共有しています。これらを変えたら `battle-sim.mjs check` と `test:battle` も流します。

- `src/sim/` 描画に依存しないシミュレーション(固定刻み0.1秒)
- 会戦の速さは `src/sim/data.js` の `BATTLE_PACE`(1 で銀河と同じ速さ、小さいほどゆっくり)。撃ち合いが起きている星系だけに効く。変えたら `npm run build`
- 艦載機の搭載数は `src/sim/data.js` の `SHIPS` の `wing`、性能は `CRAFT`、発艦・攻撃・帰艦は `src/sim/combat.js` の `launch` と `craftStep`、被弾と撃墜は `hitCraft` と `downCraft`
- `src/battle/flight.js` 操縦する戦闘機の動き・レーザー・ロックオン・誘導弾・ブースト(強さは `SPEED` `LASER` `AAM`)。`craftStep` が、自動の動きの代わりに呼ぶ。`pilot.js` はマウス・キー・ゲームパッド・タッチの入力をそれに渡す
- `src/render/downed.js` 撃墜された艦載機の空走と爆発。演出だけで、会戦の計算には関わらない
- `src/render/cockpit.js` 戦闘機の操縦席の描画、`holo.js` 計器の立体像。操縦席の形・質感・光は Blender で作って焼いた素材 `src/assets/cockpit/` を使い、恒星の光と影・閃光・映り込みだけを実行時に足す。色と強さは `cockpit.js` の `COVE` `WARM` `GAIN`
- `art/cockpit/cockpit.py` 操縦席を作る Blender(5.1)のスクリプト。`cockpit.blend` はその途中の状態で、スクリプトから作り直せる。形や材質を変えたら、下の「操縦席の作り直し」を流す
- `src/save.js` セーブの保存先。銀河の状態の項目を変えて古いセーブを読めなくしたら、ここの `VERSION` を上げる(古いセーブは一覧で読み込めないと表示される)
- `src/tutorial.js` チュートリアルの手順。練習用の銀河は `SEED` で決まる。`src/sim/` を変えて銀河の中身が変わったら、組 `tutorial` で最後まで進めるかを確かめ、進めなければシードを選び直す
- `src/battle/` 会戦モード。`army.js` 艦隊の構成(初期の構成は `SETS` と `SIZES`、編集の上限は `LIMIT`、艦の耐久の倍率は `TOUGH`)、`world.js` 配置と勝敗(敗走する割合は `ROUT`、時間切れは `TIMEUP`)、`tactics.js` 命令に従う艦隊の動き、`commander.js` 敵のAI、残りは画面。撃ち合いと艦の機動は `src/sim/` のものを使う
- `src/render/` 描画、`src/ui/` 画面表示、`src/director.js` 自動カメラ、`src/audio.js` 音の合成

## テスト用API

`window.__game.state()` / `window.__game.act(name, args)` / `window.__game.diagnostics()`

例: `__game.act('move', { fleet: 12, sys: 5, queue: true })`、`__game.act('speed', { value: 4 })`、`await __game.act('save', { slot: 1 })`、`await __game.act('load', { slot: 1 })`、`await __game.act('tutorial')`

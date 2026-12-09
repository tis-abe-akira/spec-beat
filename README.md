# SpecBeat

SpecBeat は、Web Audio API でドラムパターンをループ再生する Web アプリケーションです。ヘッダーのタブから次の 2 つのモードを切り替えられます。

- **TLA+ リニア** は、TLA+ と PlusCal (`specs/LinearDrumming.tla`) で定義した制約から TLC モデルチェッカの反例生成で 16 分音符リニアフレーズを探索し、ブラウザ上で検証とループ再生を行います。
- **リズムボックス** は、8 ビート、16 ビート、ハチロク 6/8、ジャズスウィング、ブルースシャッフルの 5 プリセットを 5 トラック同時発音で再生し、ステップをライブ編集します。TLA+ と PlusCal (`specs/RhythmBox.tla`) から TLC で反例生成した `<< {"CH", "BD"}, {}, ... >>` 形式のパターン読み込みと、物理制約およびスタイル制約のリアルタイム検証にも対応しています。

**TLA+ リニア** モードでは、TLC が出力したタプルをプレイヤーに貼り付けると各ステップをループ再生できます。同時に、すべての TLA+ 制約を満たしているかも検証できます。各リム記号は次のドラムパートに対応します。

- `"K"` はキックを鳴らします。
- `"R"` はクローズドハイハットを鳴らします。
- `"L"` はスネアを鳴らします。

## ディレクトリ構成

リポジトリの主要ファイルは次のとおりです。

| パス | 役割 |
| --- | --- |
| `specs/LinearDrumming.tla` | 16分音符リニアフレーズの PlusCal アルゴリズムと TLA+ 仕様 |
| `specs/LinearDrumming.cfg` | `specs/LinearDrumming.tla` 用の TLC モデル設定 |
| `specs/RhythmBox.tla` | 5トラック同時発音リズムパターンの PlusCal アルゴリズムと TLA+ 仕様 |
| `specs/RhythmBox.cfg` | `specs/RhythmBox.tla` 用の TLC モデル設定と `CONSTANT Style` 指定 |
| `src/hooks/useLookaheadSequencer.ts` | 両モードで共有する Web Audio Lookahead シーケンサフック |
| `src/lib/tlcParser.ts` | **TLA+ リニア** 用の TLC 出力パーサ、制約バリデータ、プリセット定義 |
| `src/lib/tlcParser.test.ts` | **TLA+ リニア** 用パーサと制約バリデータの単体テスト |
| `src/lib/drumSynth.ts` | Web Audio API による 5 パートドラム音源とステップ長・スウィング計算 |
| `src/lib/rhythmPatterns.ts` | リズムボックスのプリセット定義、トラック操作、拍分割ラベルとステップ長計算 |
| `src/lib/rhythmPatterns.test.ts` | リズムボックスプリセット、トラック操作、スウィング計算の単体テスト |
| `src/lib/rhythmTlcParser.ts` | リズムボックス用の TLC 出力パーサ、タプルフォーマッタ、物理制約とスタイル制約のバリデータ |
| `src/lib/rhythmTlcParser.test.ts` | リズムボックス用 TLC パーサ、フォーマッタ、制約バリデータの単体テスト |
| `src/components/LinearDrumPlayer.tsx` | **TLA+ リニア** モードのステップシーケンサ UI と検証・再生制御コンポーネント |
| `src/components/RhythmBoxPlayer.tsx` | **リズムボックス** モードのマルチトラック編集、TLC 入力、制約検証、再生制御コンポーネント |
| `src/App.tsx` | モード切替タブを含むアプリケーションのルートコンポーネント |
| `src/main.tsx` | React のエントリポイント |
| `src/styles.css` | アプリケーション全体のスタイルシート |
| `.vscode/settings.json` | TLC に `-simulate` オプションを渡す VS Code 設定 |
| `README.md` | 本ドキュメント |

## リズムボックスモードの使い方

ヘッダーのタブで **TLA+ リニア** と **リズムボックス** を切り替えます。**リズムボックス** では、同じステップに複数のパートを配置して同時発音できます。

### 内蔵プリセット

リズムボックスには次の 5 つのプリセットを用意しています。

| プリセット | 拍子とステップ数 | 初期テンポ | スウィング |
| --- | --- | --- | --- |
| `8ビート定番` | `4/4` 16ステップ | 112 BPM | 8分スウィング有効、初期値 0% |
| `16ビートファンク` | `4/4` 16ステップ | 98 BPM | 16分スウィング有効、初期値 15% |
| `ハチロク・バラード` | `6/8` 12ステップ | 68 BPM | 無効 |
| `ジャズスウィング` | `4/4` 3連 12ステップ | 128 BPM | 無効 |
| `ブルースシャッフル` | `4/4` 3連 12ステップ | 110 BPM | 無効 |

### ドラムトラック

リズムボックスは次の 5 トラックを Web Audio API で合成します。括弧内は `specs/RhythmBox.tla` で使うボイスコードです。

- `Ride` (`"RD"`) はライドシンバルを鳴らします。
- `Open HH` (`"OH"`) はオープンハイハットを鳴らします。
- `Closed HH` (`"CH"`) はクローズドハイハットを鳴らします。
- `Snare` (`"SN"`) はスネアを鳴らします。
- `Kick` (`"BD"`) はキックを鳴らします。

### 編集と再生制御

リズムボックスの基本操作は次のとおりです。

- 各トラックのステップセルをクリックすると、そのステップのオンとオフを切り替えます。再生中の編集も即座に反映されます。
- **プリセットに戻す** をクリックすると、選択中プリセットの初期パターンを復元します。
- **全クリア** をクリックすると、全トラックのステップを消去します。
- **再生** と **停止**、または `Space` キーでループ再生を切り替えます。
- テンポスライダーで 50 BPM から 160 BPM の範囲を調整します。
- スウィングスライダーで 0% から 100% の範囲を調整します。`8ビート定番` では 8 分音符単位、`16ビートファンク` では 16 分音符単位でスウィングが有効になり、`6/8` と 3連のプリセットでは無効です。

### TLC 入力とリアルタイム制約検証

**リズムボックス** モードでは、ステップマトリクスと TLA+ 出力を双方向に同期しながら制約を検証できます。

- ステップマトリクスと **TLC Error-Trace 入力** テキストエリアは双方向に同期します。セルを編集すると `<< {"CH", "BD"}, {}, ... >>` 形式のタプルが即座に更新されます。テキストエリアに TLC の出力ログまたはタプルを貼り付けると、ステップマトリクスに反映されます。
- **TLA+ 制約検証** パネルでは、選択中プリセットのスタイルに対する適合状況をリアルタイムにバッジ表示します。物理制約（上肢同時打撃は 2 音まで、`OH` と `CH` の同時発音禁止、`BD` 3 連打禁止）とスタイル制約（ステップ数、ダウンビート `BD`、バックビートアンカー、スタイルグルーヴ）をそれぞれ判定します。
- **整形 (Format)** をクリックすると、**TLC Error-Trace 入力** の内容を正規の `<< {...}, ... >>` 形式に整形します。

## TLA+ 仕様の制約

### TLA+ リニア (`specs/LinearDrumming.tla`)

`specs/LinearDrumming.tla` の PlusCal アルゴリズム `LinearDrumming` は、`step` が `0` から `15` まで 1 ステップずつリムを選び、`phrase` に追加します。モデルには次の制約を組み込んでいます。

- `step = 0` では `AllowedLimbs(s)` が `{"K"}` のみを許可します。1拍目の頭は必ずキックになります。
- `step \in {4, 12}` では `AllowedLimbs(s)` が `{"R", "L"}` のみを許可します。2拍目と4拍目の頭ではキックを禁止します。
- 上記以外のステップでは `AllowedLimbs(s)` が `{"K", "R", "L"}` を許可します。
- `CanPlay(seq, limb)` は直前 2 ステップと同じリムの選択を禁止します。同一リムの 3 連打は発生しません。
- `Solved` は `step = 16` かつ `Count(phrase, "K") >= 4`、`Count(phrase, "R") >= 4`、`Count(phrase, "L") >= 4` をすべて満たす状態として定義しています。

`specs/LinearDrumming.cfg` には次の設定を記述しています。

```tla
SPECIFICATION Spec
INVARIANT NotSolved
```

`NotSolved` は `~Solved` です。すべての制約を満たす 16 ステップのフレーズに到達すると `NotSolved` が偽になり、TLC は不変条件違反を報告してその到達経路を反例として出力します。

### リズムボックス (`specs/RhythmBox.tla`)

`specs/RhythmBox.tla` の PlusCal アルゴリズム `RhythmBox` は、`step` が `0` から `StepCount(Style) - 1` まで 1 ステップずつ同時発音するボイスの集合を選び、`pattern` に追加します。

- ボイス集合は `Voices == {"RD", "OH", "CH", "SN", "BD"}` です。各ステップは `SUBSET Voices` の要素として表現され、パターン全体は `<< {"CH", "BD"}, {}, ... >>` 形式のタプルになります。空集合 `{}` は休符を表します。
- `UpperVoices == {"RD", "OH", "CH", "SN"}`、`CymbalVoices == {"RD", "OH", "CH"}` を定義しています。

すべてのスタイルで次の物理制約を適用します。

- `ValidPhysical(h)` は 1 ステップあたりの上肢パート (`UpperVoices`) の同時発音数を 2 音以下に制限します (`Cardinality(h \cap UpperVoices) <= 2`)。
- `ValidPhysical(h)` は `"OH"` と `"CH"` の同時発音を禁止します (`~({"OH", "CH"} \subseteq h)`)。
- `CanPlayKick(seq, h)` は直前 2 ステップが連続して `"BD"` を含む場合に `"BD"` を禁止します。キックの 3 連打は発生しません。
- `AvoidsForcedKickDeadlock(st, s, seq, h)` は `"six_eight"` で `step = 6` に `"BD"` が必須であることから、`step = 4` に `"BD"` がある場合に `step = 5` の `"BD"` を禁止し、ステップ 4、5、6 でのデッドロックを防ぎます。

スタイル制約は `specs/RhythmBox.cfg` の `CONSTANT Style` で切り替えます。指定できる値と各スタイルの `StyleStepAllowed` および `StyleGoal` は次のとおりです。

| `Style` | ステップ数 | ステップごとの必須条件 (`StyleStepAllowed`) | 完了条件 (`StyleGoal`) |
| --- | --- | --- | --- |
| `"8beat"` | `16` | `step = 0` に `"BD"`、`step \in {4, 12}` に `"SN"`、偶数ステップにシンバル (`HasCymbal(h)`) | `CountVoice(seq, "BD") >= 3`、`CountVoice(seq, "SN") >= 2` |
| `"16beat"` | `16` | `step = 0` に `"BD"`、`step \in {4, 12}` に `"SN"`、偶数ステップにシンバル (`HasCymbal(h)`) | `CountVoice(seq, "BD") >= 3`、`CountVoice(seq, "SN") >= 3`、`CountOddActive(seq) >= 4` |
| `"six_eight"` | `12` | `step \in {0, 6}` に `"BD"`、`step \in {3, 9}` に `"SN"`、全ステップにシンバル (`HasCymbal(h)`) | `CountVoice(seq, "BD") >= 3`、`CountVoice(seq, "SN") >= 2` |
| `"swing"` | `12` | `step = 0` に `"BD"`、`step \in {3, 9}` に `"SN"` または `"CH"`、`step \in {0, 3, 5, 6, 9, 11}` にシンバル (`HasCymbal(h)`) | `CountVoice(seq, "BD") >= 2`、`CountVoice(seq, "SN") >= 2` |

`specs/RhythmBox.cfg` には次の設定を記述しています。

```tla
SPECIFICATION Spec
INVARIANT NotSolved
\* Valid Style values: "8beat", "16beat", "six_eight", "swing"
CONSTANT Style = "8beat"
```

`Solved` は `step = StepCount(Style)` かつ `StyleGoal(Style, pattern)` を満たす状態です。`NotSolved` (`~Solved`) が偽になった時点で、TLC は条件を満たす `pattern = << ... >>` を反例として出力します。

## VS Code でフレーズを生成する

### 前提条件

TLC を VS Code から実行するには、次の環境が必要です。

- VS Code 拡張機能 `alygin.vscode-tlaplus`
- Java ランタイム

`.vscode/settings.json` には `"tlaplus.tlc.modelChecker.options": ["-simulate"]` を設定しています。これにより TLC は実行ごとにランダムな探索経路をたどり、毎回異なる反例を返します。

### TLA+ リニアの手順 (`specs/LinearDrumming.tla`)

1. VS Code でこのリポジトリを開き、`specs/LinearDrumming.tla` を開きます。
2. PlusCal アルゴリズムを変更した場合は、コマンドパレットを開いて **TLA+: Translate PlusCal Algorithm** を実行します。macOS では `Cmd+Shift+P`、Windows と Linux では `Ctrl+Shift+P` でコマンドパレットを開けます。
3. モジュールの構文を確認する場合は、コマンドパレットから **TLA+: Parse Module** を実行します。
4. コマンドパレットから **TLA+: Check model with TLC** を実行します。
5. モデルチェックが終了したら、TLC の **Error-Trace** ペインを開きます。
6. 最終状態の `phrase = << "K", ... >>` の値、または **Error-Trace** の全文をコピーします。SpecBeat のパーサは入力内の最後の `<< ... >>` タプルを抽出するため、どちらの形式でも読み込めます。

### リズムボックスの手順 (`specs/RhythmBox.tla`)

1. VS Code でこのリポジトリを開き、`specs/RhythmBox.cfg` の `CONSTANT Style` を `"8beat"`、`"16beat"`、`"six_eight"`、`"swing"` のいずれかに設定して保存します。
2. `specs/RhythmBox.tla` を開きます。
3. PlusCal アルゴリズムを変更した場合は、コマンドパレットから **TLA+: Translate PlusCal Algorithm** を実行します。
4. モジュールの構文を確認する場合は、コマンドパレットから **TLA+: Parse Module** を実行します。
5. コマンドパレットから **TLA+: Check model with TLC** を実行します。`.vscode/settings.json` の `-simulate` 設定により、実行ごとに異なるパターンが生成されます。
6. モデルチェックが終了したら、TLC の **Error-Trace** ペインを開きます。
7. 最終状態の `pattern = << ... >>` の値、または **Error-Trace** の全文をコピーし、SpecBeat の **リズムボックス** タブにある **TLC Error-Trace 入力** テキストエリアに貼り付けます。

## SpecBeat をローカルで動かす

### 開発サーバを起動して再生する

1. 依存パッケージをインストールします。

   ```bash
   npm install
   ```

2. 開発サーバを起動します。

   ```bash
   npm run dev
   ```

3. ターミナルに表示された Vite の URL をブラウザで開きます。
4. ヘッダーのタブで **TLA+ リニア** または **リズムボックス** を選びます。**TLA+ リニア** ではコピーした TLC 出力を **TLC Error-Trace 入力** に貼り付けるか、内蔵プリセットを選択します。**リズムボックス** ではプリセットを選ぶか、ステップセルの編集または **TLC Error-Trace 入力** への貼り付けでパターンを読み込みます。
5. **再生** と **停止**、または `Space` キーでループ再生を切り替えます。テンポは **テンポ (BPM)** スライダーで 50 BPM から 160 BPM の範囲で調整します。

### テスト、型チェック、ビルドを実行する

次のコマンドで単体テスト、型チェック、本番ビルドを実行できます。

```bash
npm run test
npm run typecheck
npm run build
```

各スクリプトの実行内容は次のとおりです。

- `npm run test` は `vitest run` で `src/lib/tlcParser.test.ts`、`src/lib/rhythmPatterns.test.ts`、`src/lib/rhythmTlcParser.test.ts` の単体テストを実行します。
- `npm run typecheck` は `tsc --noEmit` で TypeScript の型チェックを実行します。
- `npm run build` は `tsc --noEmit && vite build` で型チェック後に本番用アセットをビルドします。

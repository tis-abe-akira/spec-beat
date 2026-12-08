# SpecBeat

SpecBeat は、TLA+ と PlusCal で定義した制約から16分音符のリニアドラムフレーズを生成し、Web Audio API でループ再生する Web アプリケーションです。

TLC モデルチェッカの反例生成を利用して条件を満たす16ステップのフレーズを探索します。出力されたタプルをブラウザ上のプレイヤーに貼り付けると、各ステップをループ再生できます。同時に、すべての TLA+ 制約を満たしているかも検証できます。

各リム記号は次のドラムパートに対応します。

- `"K"` はキックを鳴らします。
- `"R"` はクローズドハイハットを鳴らします。
- `"L"` はスネアを鳴らします。

## ディレクトリ構成

リポジトリの主要ファイルは次のとおりです。

| パス | 役割 |
| --- | --- |
| `specs/LinearDrumming.tla` | 16分音符リニアフレーズの PlusCal アルゴリズムと TLA+ 仕様 |
| `specs/LinearDrumming.cfg` | TLC 用のモデル設定 |
| `src/lib/tlcParser.ts` | TLC 出力のパーサ、制約バリデータ、プリセット定義 |
| `src/lib/tlcParser.test.ts` | パーサと制約バリデータの単体テスト |
| `src/lib/drumSynth.ts` | Web Audio API によるドラム音源とステップ長計算 |
| `src/components/LinearDrumPlayer.tsx` | ステップシーケンサ UI と再生制御コンポーネント |
| `src/App.tsx` | アプリケーションのルートコンポーネント |
| `src/main.tsx` | React のエントリポイント |
| `src/styles.css` | アプリケーション全体のスタイルシート |
| `.vscode/settings.json` | TLC に `-simulate` オプションを渡す VS Code 設定 |
| `README.md` | 本ドキュメント |

## TLA+ 仕様の制約

`specs/LinearDrumming.tla` の PlusCal アルゴリズム `LinearDrumming` は、`step` が `0` から `15` まで1ステップずつリムを選び、`phrase` に追加します。モデルには次の制約を組み込んでいます。

- `step = 0` では `AllowedLimbs(s)` が `{"K"}` のみを許可します。1拍目の頭は必ずキックになります。
- `step \in {4, 12}` では `AllowedLimbs(s)` が `{"R", "L"}` のみを許可します。2拍目と4拍目の頭ではキックを禁止します。
- 上記以外のステップでは `AllowedLimbs(s)` が `{"K", "R", "L"}` を許可します。
- `CanPlay(seq, limb)` は直前2ステップと同じリムの選択を禁止します。同一リムの3連打は発生しません。
- `Solved` は `step = 16` かつ `Count(phrase, "K") >= 4`、`Count(phrase, "R") >= 4`、`Count(phrase, "L") >= 4` をすべて満たす状態として定義しています。

`specs/LinearDrumming.cfg` には次の設定を記述しています。

```tla
SPECIFICATION Spec
INVARIANT NotSolved
```

`NotSolved` は `~Solved` です。すべての制約を満たす16ステップのフレーズに到達すると `NotSolved` が偽になり、TLC は不変条件違反を報告してその到達経路を反例として出力します。

## VS Code でフレーズを生成する

### 前提条件

TLC を VS Code から実行するには、次の環境が必要です。

- VS Code 拡張機能 `alygin.vscode-tlaplus`
- Java ランタイム

### 手順

1. VS Code でこのリポジトリを開き、`specs/LinearDrumming.tla` を開きます。
2. PlusCal アルゴリズムを変更した場合は、コマンドパレットを開いて **TLA+: Translate PlusCal Algorithm** を実行します。macOS では `Cmd+Shift+P`、Windows と Linux では `Ctrl+Shift+P` でコマンドパレットを開けます。
3. モジュールの構文を確認する場合は、コマンドパレットから **TLA+: Parse Module** を実行します。
4. コマンドパレットから **TLA+: Check model with TLC** を実行します。`.vscode/settings.json` に `"tlaplus.tlc.modelChecker.options": ["-simulate"]` を設定しているため、TLC は実行ごとにランダムな探索経路をたどり、毎回異なる反例フレーズを返します。
5. モデルチェックが終了したら、TLC の **Error-Trace** ペインを開きます。
6. 最終状態の `phrase = << "K", ... >>` の値、または **Error-Trace** の全文をコピーします。SpecBeat のパーサは入力内の最後の `<< ... >>` タプルを抽出するため、どちらの形式でも読み込めます。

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
4. コピーした TLC 出力をテキストエリアに貼り付けます。手元に TLC 出力がない場合は、内蔵のプリセットを選択してフレーズを切り替えられます。
5. **再生** と **停止**（または `Space` キー）でループ再生を切り替えます。テンポは **テンポ (BPM)** スライダーで 50 BPM から 160 BPM の範囲で調整します。

### テスト、型チェック、ビルドを実行する

次のコマンドで単体テスト、型チェック、本番ビルドを実行できます。

```bash
npm run test
npm run typecheck
npm run build
```

各スクリプトの実行内容は次のとおりです。

- `npm run test` は `vitest run` で `src/lib/tlcParser.test.ts` の単体テストを実行します。
- `npm run typecheck` は `tsc --noEmit` で TypeScript の型チェックを実行します。
- `npm run build` は `tsc --noEmit && vite build` で型チェック後に本番用アセットをビルドします。

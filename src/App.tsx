import { LinearDrumPlayer } from "./components/LinearDrumPlayer";

export function App() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <span className="brand-tag">TLA+ / PlusCal × Web Audio</span>
        </div>
        <h1 className="app-title">SpecBeat</h1>
        <p className="app-subtitle">
          TLA+ / PlusCal の状態探索で制約を満たす16ステップ・リニアドラムフレーズを検証し、Lookahead スケジューラで正確にループ再生します。
        </p>
      </header>

      <main className="app-main">
        <LinearDrumPlayer />
      </main>

      <footer className="app-footer">
        <ul className="limb-legend" role="list" aria-label="リム凡例">
          <li className="legend-item" data-limb="K">
            <span className="legend-swatch" aria-hidden="true">
              K
            </span>
            <span>K = Kick</span>
          </li>
          <li className="legend-item" data-limb="R">
            <span className="legend-swatch" aria-hidden="true">
              R
            </span>
            <span>R = Hi-Hat</span>
          </li>
          <li className="legend-item" data-limb="L">
            <span className="legend-swatch" aria-hidden="true">
              L
            </span>
            <span>L = Snare</span>
          </li>
        </ul>
      </footer>
    </div>
  );
}

export default App;

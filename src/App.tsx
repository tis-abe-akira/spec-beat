import { type KeyboardEvent, useCallback, useId, useRef, useState } from "react";
import { LinearDrumPlayer } from "./components/LinearDrumPlayer";
import { RhythmBoxPlayer } from "./components/RhythmBoxPlayer";
import { RHYTHM_TRACKS } from "./lib/rhythmPatterns";

type PlayerMode = "linear" | "rhythm";

interface ModeTabConfig {
  readonly id: PlayerMode;
  readonly label: string;
}

const MODE_TABS: readonly ModeTabConfig[] = [
  { id: "linear", label: "TLA+ リニア" },
  { id: "rhythm", label: "リズムボックス" },
];

export function App() {
  const [mode, setMode] = useState<PlayerMode>("linear");

  const linearTabId = useId();
  const rhythmTabId = useId();
  const tabIds: Readonly<Record<PlayerMode, string>> = {
    linear: linearTabId,
    rhythm: rhythmTabId,
  };

  const tabRefs = useRef<Record<PlayerMode, HTMLButtonElement | null>>({
    linear: null,
    rhythm: null,
  });

  const handleTabKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
      let nextIndex: number | null = null;

      switch (event.key) {
        case "ArrowRight":
          nextIndex = (currentIndex + 1) % MODE_TABS.length;
          break;
        case "ArrowLeft":
          nextIndex = (currentIndex - 1 + MODE_TABS.length) % MODE_TABS.length;
          break;
        case "Home":
          nextIndex = 0;
          break;
        case "End":
          nextIndex = MODE_TABS.length - 1;
          break;
        default:
          return;
      }

      const nextTab = MODE_TABS[nextIndex];
      if (nextTab === undefined) {
        return;
      }

      event.preventDefault();
      setMode(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    },
    [],
  );

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-row">
          <span className="brand-tag">TLA+ / PlusCal × Web Audio</span>
        </div>
        <h1 className="app-title">SpecBeat</h1>
        <p className="app-subtitle">
          {mode === "linear"
            ? "TLA+ / PlusCal の状態探索で制約を満たす16ステップ・リニアドラムフレーズを検証し、Lookahead スケジューラで正確にループ再生します。"
            : "8ビート・16ビート・ハチロク (6/8)・スウィングのマルチトラックパターンを TLA+ / PlusCal 制約で検証・TLC 出力から取り込み、Web Audio API で同時発音再生とライブ編集を行います。"}
        </p>

        <div
          className="mode-tablist"
          role="tablist"
          aria-label="プレイヤーモード"
        >
          {MODE_TABS.map((tab, index) => {
            const isSelected = mode === tab.id;
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  tabRefs.current[tab.id] = node;
                }}
                id={tabIds[tab.id]}
                type="button"
                role="tab"
                className="mode-tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setMode(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="app-main">
        <div
          role="tabpanel"
          aria-labelledby={linearTabId}
          hidden={mode !== "linear"}
        >
          <LinearDrumPlayer enabled={mode === "linear"} />
        </div>
        <div
          role="tabpanel"
          aria-labelledby={rhythmTabId}
          hidden={mode !== "rhythm"}
        >
          <RhythmBoxPlayer enabled={mode === "rhythm"} />
        </div>
      </main>

      <footer className="app-footer">
        {mode === "linear" ? (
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
        ) : (
          <ul
            className="limb-legend"
            role="list"
            aria-label="ドラムボイス凡例"
          >
            {RHYTHM_TRACKS.map((track) => (
              <li
                key={track.id}
                className="legend-item"
                data-voice={track.id}
              >
                <span className="legend-swatch" aria-hidden="true">
                  {track.shortCode}
                </span>
                <span>
                  {track.shortCode} = {track.label}
                </span>
              </li>
            ))}
          </ul>
        )}
      </footer>
    </div>
  );
}

export default App;

import { useCallback, useEffect, useMemo, useState } from "react";
import { advance, act, createState, solve } from "./sim/engine.ts";
import { FAULTS, PROFILE_BY_ID } from "./sim/catalog.ts";
import type { Action, Readings, State } from "./sim/types.ts";
import {
  Controls,
  FaultButtons,
  type SimSpeed,
} from "./components/Controls.tsx";
import { Synoptic } from "./components/Synoptic.tsx";
import { Instruments } from "./components/Instruments.tsx";
import { Learning } from "./components/Learning.tsx";

declare global {
  interface Window {
    readPitotState?: () => {
      state: State;
      readings: Readings;
      speed: SimSpeed;
    };
  }
}

function clock(seconds: number): string {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const secs = total - minutes * 60;
  return `${String(minutes).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

type StatusTone = "good" | "amber" | "danger";

export default function App() {
  const [state, setState] = useState<State>(() => createState());
  const [speed, setSpeed] = useState<SimSpeed>(1);
  const readings = useMemo(() => solve(state), [state]);

  const handleAction = useCallback((action: Action) => {
    setState((prev) => act(prev, action));
  }, []);

  const handleAdvance = useCallback((dt: number) => {
    setState((prev) => advance(prev, dt));
  }, []);

  useEffect(() => {
    if (speed === 0) return;
    const id = window.setInterval(() => {
      setState((prev) => advance(prev, 0.1 * speed));
    }, 100);
    return () => window.clearInterval(id);
  }, [speed]);

  // Tarayıcı test kancası: her render'da güncel değerleri yayınlar.
  window.readPitotState = () => ({ state, readings, speed });

  const activeFaults = FAULTS.filter((fault) => state.faults[fault.id]);
  let tone: StatusTone = "good";
  let statusLabel = "Sistem normal";
  if (activeFaults.length > 0) {
    tone = "danger";
    statusLabel = `${activeFaults.length} arıza aktif`;
  } else if (
    state.controls.altStatic ||
    state.controls.icing ||
    !state.controls.pitotHeat
  ) {
    tone = "amber";
    statusLabel = "Dikkat: kokpit seçimi";
  }
  const profile = PROFILE_BY_ID[state.profileId];

  return (
    <div className="lab-shell">
      <header className="lab-topbar">
        <div className="lab-brand">
          <span className="lab-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path
                d="M3 16h6l3-9 3 9h6"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="19" r="1.6" fill="currentColor" />
            </svg>
          </span>
          <span className="lab-brand-text">
            Pitot-Static Lab
            <small>ATA 34 · AIR DATA</small>
          </span>
        </div>

        <div className="lab-topbar-right">
          <span className={`system-status ${tone}`}>
            <i />
            {statusLabel}
          </span>
          <span className="lab-clock" title="Simülasyon saati">
            <small>t</small>
            {clock(readings.timeS)}
          </span>
          <div className="lab-speed" role="group" aria-label="Simülasyon hızı">
            <button
              type="button"
              className={speed === 0 ? "active" : undefined}
              aria-pressed={speed === 0}
              onClick={() => setSpeed(0)}
            >
              Duraklat
            </button>
            <button
              type="button"
              className={speed === 1 ? "active" : undefined}
              aria-pressed={speed === 1}
              onClick={() => setSpeed(1)}
            >
              ×1
            </button>
            <button
              type="button"
              className={speed === 4 ? "active" : undefined}
              aria-pressed={speed === 4}
              onClick={() => setSpeed(4)}
            >
              ×4
            </button>
          </div>
        </div>
      </header>

      <main>
        <div className="page-title">
          <div>
            <span className="eyebrow">LAB · PİTOT-STATİK SİSTEM</span>
            <h1>Pitot-Static Lab</h1>
            <p>
              {profile.ad} profili · gerçek {Math.round(readings.trueAltFt)} ft
              / {Math.round(readings.trueCasKt)} kt CAS · OAT{" "}
              {readings.oatC.toFixed(1)} °C
            </p>
          </div>
        </div>

        <div className="lab-layout">
          <section
            className="lab-section instruments-section"
            aria-label="Göstergeler"
          >
            <Instruments
              state={state}
              readings={readings}
              onAction={handleAction}
            />
          </section>
          <section
            className="lab-section fault-section"
            aria-label="Arıza enjeksiyonu"
          >
            <FaultButtons state={state} onAction={handleAction} />
          </section>
          <section
            className="lab-section synoptic-section"
            aria-label="Sistem şeması"
          >
            <Synoptic
              state={state}
              readings={readings}
              onAction={handleAction}
            />
          </section>
          <section
            className="lab-section learning-section"
            aria-label="Öğretim ve senaryolar"
          >
            <Learning
              state={state}
              readings={readings}
              onAction={handleAction}
              onAdvance={handleAdvance}
            />
          </section>
          <aside
            className="lab-section controls-section"
            aria-label="Kontroller"
          >
            <Controls
              state={state}
              readings={readings}
              speed={speed}
              onSpeedChange={setSpeed}
              onAction={handleAction}
              onStep={handleAdvance}
            />
          </aside>
        </div>

        <footer>
          <div>
            <b>Pitot-Static Lab</b>
            <span>ATA 34 · EĞİTİM AMAÇLI SİMÜLASYON</span>
          </div>
          <p>
            Basınç irtifası ve altimetre iki katmanlı ISA'ya (troposfer + 11–20
            km stratosfer) göre hesaplanır; altimetre QNH referanslıdır.
            Değerler eğitim amaçlıdır; gerçek uçuş planlamasında kullanılmaz.
          </p>
        </footer>
      </main>
    </div>
  );
}

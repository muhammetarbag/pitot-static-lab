import type React from "react";
import { FAULTS, PROFILES, PROFILE_BY_ID } from "../sim/catalog.ts";
import type { Action, Readings, State } from "../sim/types.ts";

export type SimSpeed = 0 | 1 | 4;

export interface ControlsProps {
  state: State;
  readings: Readings;
  speed: SimSpeed;
  onSpeedChange: (speed: SimSpeed) => void;
  onAction: (action: Action) => void;
  onStep?: (dt: number) => void;
}

function fmt(value: number, digits = 0): string {
  return value.toFixed(digits);
}

export function Controls({
  state,
  readings,
  speed,
  onSpeedChange,
  onAction,
  onStep,
}: ControlsProps): React.JSX.Element {
  const { flight, controls, faults } = state;
  const profile = PROFILE_BY_ID[state.profileId];
  const activeFaults = FAULTS.filter((fault) => faults[fault.id]);
  const qnhShown = controls.std ? 1013.25 : controls.qnhHpa;
  const oatC = readings.oatC;
  const icingPossible = oatC <= 5;
  const icingEffective = controls.icing && icingPossible;
  const canStep = Boolean(onStep);

  const setQnh = (value: number) => {
    const clamped = Math.min(1050, Math.max(950, value));
    onAction({ type: "controls", patch: { qnhHpa: clamped, std: false } });
  };

  const step = (dt: number) => {
    onStep?.(dt);
  };

  return (
    <div className="panel controls-panel">
      <div className="panel-heading">
        <div>
          <h3>Kontroller</h3>
          <p>Uçuş profili, hedefler, kokpit seçimleri ve arızalar.</p>
        </div>
        <span className="badge">{profile.ad}</span>
      </div>

      <div className="control-group">
        <h4>Uçuş profili</h4>
        <div className="profile-row">
          {PROFILES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={state.profileId === item.id ? "active" : undefined}
              aria-pressed={state.profileId === item.id}
              onClick={() => onAction({ type: "profile", id: item.id })}
            >
              {item.ad}
            </button>
          ))}
        </div>
        <p className="muted">{profile.aciklama}</p>
      </div>

      <div className="control-group">
        <h4>Hedefler</h4>
        <label className="range">
          <span>
            Hedef irtifa <output>{fmt(flight.targetAltFt)} ft</output>
          </span>
          <input
            type="range"
            min={0}
            max={45000}
            step={500}
            value={flight.targetAltFt}
            onChange={(event) =>
              onAction({ type: "target", altFt: Number(event.target.value) })
            }
          />
        </label>
        <label className="range">
          <span>
            Hedef CAS <output>{fmt(flight.targetCasKt)} kt</output>
          </span>
          <input
            type="range"
            min={60}
            max={350}
            step={1}
            value={flight.targetCasKt}
            onChange={(event) =>
              onAction({ type: "target", casKt: Number(event.target.value) })
            }
          />
        </label>
        <label className="range">
          <span>
            Hedef dikey hız <output>{fmt(flight.targetVsFpm)} ft/min</output>
          </span>
          <input
            type="range"
            min={-4000}
            max={4000}
            step={100}
            value={flight.targetVsFpm}
            onChange={(event) =>
              onAction({ type: "target", vsFpm: Number(event.target.value) })
            }
          />
        </label>
        <label className="range">
          <span>
            ISA sapması <output>{fmt(flight.isaDevC)} °C</output>
          </span>
          <input
            type="range"
            min={-30}
            max={30}
            step={1}
            value={flight.isaDevC}
            onChange={(event) =>
              onAction({ type: "target", isaDevC: Number(event.target.value) })
            }
          />
        </label>
      </div>

      <div className="control-group">
        <h4>Altimetre ayarı</h4>
        <label className="range">
          <span>
            QNH{" "}
            <output>
              {controls.std ? "STD 1013.25" : `${fmt(qnhShown, 2)} hPa`}
            </output>
          </span>
          <input
            type="range"
            min={950}
            max={1050}
            step={1}
            value={qnhShown}
            disabled={controls.std}
            onChange={(event) => setQnh(Number(event.target.value))}
          />
        </label>
        <div className="qnh-actions">
          <button
            type="button"
            onClick={() => setQnh(qnhShown - 1)}
            aria-label="QNH değerini 1 hPa azalt"
          >
            −1
          </button>
          <button
            type="button"
            onClick={() => setQnh(qnhShown + 1)}
            aria-label="QNH değerini 1 hPa artır"
          >
            +1
          </button>
          <button
            type="button"
            className={controls.std ? "active" : undefined}
            aria-pressed={controls.std}
            onClick={() =>
              onAction({
                type: "controls",
                patch: { std: !controls.std, qnhHpa: qnhShown },
              })
            }
          >
            STD
          </button>
        </div>
      </div>

      <div className="control-group">
        <h4>Kokpit kontrolleri</h4>
        <button
          type="button"
          className={`switch-row${controls.pitotHeat ? " on" : ""}`}
          aria-pressed={controls.pitotHeat}
          onClick={() =>
            onAction({
              type: "controls",
              patch: { pitotHeat: !controls.pitotHeat },
            })
          }
        >
          <span>
            Pitot ısıtma
            <small>
              {faults.pitotHeatFail
                ? "Devre arızalı: ısıtma çalışmıyor"
                : controls.pitotHeat
                  ? "Açık"
                  : "Kapalı"}
            </small>
          </span>
          <span className="switch-track">
            <i />
          </span>
        </button>
        <button
          type="button"
          className={`switch-row${controls.altStatic ? " on" : ""}`}
          aria-pressed={controls.altStatic}
          onClick={() =>
            onAction({
              type: "controls",
              patch: { altStatic: !controls.altStatic },
            })
          }
        >
          <span>
            Alternatif statik kaynak
            <small>
              {controls.altStatic
                ? "Alternatif (kabin)"
                : "Normal (statik port)"}
            </small>
          </span>
          <span className="switch-track">
            <i />
          </span>
        </button>
        <button
          type="button"
          className={`switch-row${controls.icing ? " on" : ""}`}
          aria-pressed={controls.icing}
          onClick={() =>
            onAction({ type: "controls", patch: { icing: !controls.icing } })
          }
        >
          <span>
            Buzlanma ortamı
            <small>
              {controls.icing
                ? icingPossible
                  ? `OAT ${fmt(oatC, 1)} °C ≤ +5 °C, buzlanma etkili`
                  : `OAT ${fmt(oatC, 1)} °C, +5 °C üzerinde buzlanma yok`
                : "Kapalı"}
            </small>
          </span>
          <span className="switch-track">
            <i />
          </span>
        </button>
        {controls.icing && !icingPossible ? (
          <p className="control-warning">
            OAT {fmt(oatC, 1)} °C: buzlanma ortamı yalnız OAT ≤ +5 °C iken
            etkilidir.
          </p>
        ) : null}
        {icingEffective && readings.iceS > 0 ? (
          <p className="control-warning">
            Buz birikimi {fmt(readings.iceS)} s
            {faults.pitotHeatFail || !controls.pitotHeat
              ? " · giriş 45 s, drenaj 90 s sınırında donar"
              : " · ısıtma çözüyor"}
          </p>
        ) : null}
      </div>

      <div className="control-group">
        <h4>
          Arıza enjeksiyonu{" "}
          <span
            className={
              activeFaults.length ? "fault-count active" : "fault-count"
            }
          >
            {activeFaults.length}/{FAULTS.length} aktif
          </span>
        </h4>
        <div className="fault-list">
          {FAULTS.map((fault) => {
            const on = faults[fault.id];
            return (
              <button
                key={fault.id}
                type="button"
                className={`fault-button${on ? " active" : ""}`}
                aria-pressed={on}
                onClick={() =>
                  onAction({ type: "fault", id: fault.id, on: !on })
                }
              >
                <i />
                <span>
                  {fault.ad}
                  <small>{fault.belirti}</small>
                </span>
              </button>
            );
          })}
        </div>
        {activeFaults.length > 0 ? (
          <div className="fault-detail">
            {activeFaults.map((fault) => (
              <p key={fault.id}>
                <b>{fault.ad}:</b> {fault.aciklama}
              </p>
            ))}
          </div>
        ) : (
          <p className="muted">Aktif arıza yok.</p>
        )}
      </div>

      <div className="control-group">
        <h4>Simülasyon</h4>
        <div className="speed-row">
          <button
            type="button"
            className={speed === 0 ? "active" : undefined}
            aria-pressed={speed === 0}
            onClick={() => onSpeedChange(0)}
          >
            Duraklat
          </button>
          <button
            type="button"
            className={speed === 1 ? "active" : undefined}
            aria-pressed={speed === 1}
            onClick={() => onSpeedChange(1)}
          >
            ×1
          </button>
          <button
            type="button"
            className={speed === 4 ? "active" : undefined}
            aria-pressed={speed === 4}
            onClick={() => onSpeedChange(4)}
          >
            ×4
          </button>
          <button type="button" disabled={!canStep} onClick={() => step(1)}>
            +1 s
          </button>
          <button type="button" disabled={!canStep} onClick={() => step(10)}>
            +10 s
          </button>
        </div>
        <div className="speed-row secondary">
          <button
            type="button"
            className="danger"
            onClick={() => onAction({ type: "reset" })}
          >
            Sıfırla
          </button>
          <span className="muted">
            Simülasyon saati {fmt(readings.timeS, 1)} s
          </span>
        </div>
      </div>
    </div>
  );
}

export default Controls;

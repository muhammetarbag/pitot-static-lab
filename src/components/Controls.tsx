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

export interface FaultButtonsProps {
  state: State;
  onAction: (action: Action) => void;
}

const MIN_QNH_HPA = 850;
const MAX_QNH_HPA = 1085;
const MIN_P_MSL_HPA = 850;
const MAX_P_MSL_HPA = 1085;
const MIN_ISA_DEV_C = -40;
const MAX_ISA_DEV_C = 40;

function fmt(value: number, digits = 0): string {
  return value.toFixed(digits);
}

export function FaultButtons({
  state,
  onAction,
}: FaultButtonsProps): React.JSX.Element {
  const activeFaults = FAULTS.filter((fault) => state.faults[fault.id]);

  return (
    <div className="panel fault-panel">
      <div className="panel-heading">
        <div>
          <h3>Arıza enjeksiyonu</h3>
          <p>Bir arızayı açıp göstergelerdeki belirtiyi izleyin.</p>
        </div>
        <span
          className={activeFaults.length ? "fault-count active" : "fault-count"}
        >
          {activeFaults.length}/{FAULTS.length} aktif
        </span>
      </div>

      <div className="fault-list fault-grid">
        {FAULTS.map((fault) => {
          const on = state.faults[fault.id];
          return (
            <button
              key={fault.id}
              type="button"
              className={`fault-button${on ? " active" : ""}`}
              data-fault={fault.id}
              aria-pressed={on}
              onClick={() => onAction({ type: "fault", id: fault.id, on: !on })}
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
  );
}

export function Controls({
  state,
  readings,
  speed,
  onSpeedChange,
  onAction,
  onStep,
}: ControlsProps): React.JSX.Element {
  const { flight, controls } = state;
  const profile = PROFILE_BY_ID[state.profileId];
  const qnhShown = controls.std ? 1013.25 : controls.qnhHpa;
  const oatC = readings.oatC;
  const icingPossible = oatC <= 5;
  const icingEffective = controls.icing && icingPossible;
  const canStep = Boolean(onStep);

  const setQnh = (value: number) => {
    const clamped = Math.min(MAX_QNH_HPA, Math.max(MIN_QNH_HPA, value));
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
          <p>Uçuş profili, hedefler, ortam ve kokpit seçimleri.</p>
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
              data-control="profile"
              data-profile={item.id}
              aria-label={`${item.ad} profili`}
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
            data-control="target-alt"
            aria-label="Hedef irtifa (ft)"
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
            data-control="target-cas"
            aria-label="Hedef CAS (kt)"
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
            data-control="target-vs"
            aria-label="Hedef dikey hız (ft/min)"
            onChange={(event) =>
              onAction({ type: "target", vsFpm: Number(event.target.value) })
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
            min={MIN_QNH_HPA}
            max={MAX_QNH_HPA}
            step={1}
            value={qnhShown}
            disabled={controls.std}
            data-control="qnh"
            aria-label="QNH ayarı (hPa)"
            onChange={(event) => setQnh(Number(event.target.value))}
          />
        </label>
        <div className="qnh-actions">
          <button
            type="button"
            data-control="qnh-dec"
            onClick={() => setQnh(qnhShown - 1)}
            aria-label="QNH değerini 1 hPa azalt"
          >
            −1
          </button>
          <button
            type="button"
            data-control="qnh-inc"
            onClick={() => setQnh(qnhShown + 1)}
            aria-label="QNH değerini 1 hPa artır"
          >
            +1
          </button>
          <button
            type="button"
            className={controls.std ? "active" : undefined}
            data-control="std"
            aria-label="STD 1013.25 hPa ayarını seç"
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
        <h4>Ortam</h4>
        <label className="range">
          <span>
            P_msl (deniz seviyesi){" "}
            <output>{fmt(controls.pMslHpa, 2)} hPa</output>
          </span>
          <input
            type="range"
            min={MIN_P_MSL_HPA}
            max={MAX_P_MSL_HPA}
            step={1}
            value={controls.pMslHpa}
            data-control="p-msl"
            aria-label="Gerçek deniz seviyesi basıncı P_msl (hPa)"
            onChange={(event) =>
              onAction({
                type: "controls",
                patch: { pMslHpa: Number(event.target.value) },
              })
            }
          />
        </label>
        <label className="range">
          <span>
            ISA sapması <output>{fmt(flight.isaDevC)} °C</output>
          </span>
          <input
            type="range"
            min={MIN_ISA_DEV_C}
            max={MAX_ISA_DEV_C}
            step={1}
            value={flight.isaDevC}
            data-control="isa-dev"
            aria-label="ISA sapması (°C)"
            onChange={(event) =>
              onAction({ type: "target", isaDevC: Number(event.target.value) })
            }
          />
        </label>
        <p className="muted">
          P_msl hava durumunu, ISA sapması sıcaklığı değiştirir; altimetre QNH
          ile ISA'ya göre okur.
        </p>
      </div>

      <div className="control-group">
        <h4>Kokpit kontrolleri</h4>
        <button
          type="button"
          className={`switch-row${controls.pitotHeat ? " on" : ""}`}
          data-control="pitot-heat"
          aria-label="Pitot ısıtma"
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
              {state.faults.pitotHeatFail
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
          data-control="alt-static"
          aria-label="Alternatif statik kaynak"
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
          data-control="icing"
          aria-label="Buzlanma ortamı"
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
            {state.faults.pitotHeatFail || !controls.pitotHeat
              ? " · giriş 45 s, drenaj 90 s sınırında donar"
              : " · ısıtma çözüyor"}
          </p>
        ) : null}
      </div>

      <div className="control-group">
        <h4>Simülasyon</h4>
        <div className="speed-row">
          <button
            type="button"
            className={speed === 0 ? "active" : undefined}
            data-speed="0"
            aria-label="Simülasyonu duraklat"
            aria-pressed={speed === 0}
            onClick={() => onSpeedChange(0)}
          >
            Duraklat
          </button>
          <button
            type="button"
            className={speed === 1 ? "active" : undefined}
            data-speed="1"
            aria-label="Simülasyon hızı ×1"
            aria-pressed={speed === 1}
            onClick={() => onSpeedChange(1)}
          >
            ×1
          </button>
          <button
            type="button"
            className={speed === 4 ? "active" : undefined}
            data-speed="4"
            aria-label="Simülasyon hızı ×4"
            aria-pressed={speed === 4}
            onClick={() => onSpeedChange(4)}
          >
            ×4
          </button>
          <button
            type="button"
            disabled={!canStep}
            aria-label="Simülasyonu 1 saniye ilerlet"
            onClick={() => step(1)}
          >
            +1 s
          </button>
          <button
            type="button"
            disabled={!canStep}
            aria-label="Simülasyonu 10 saniye ilerlet"
            onClick={() => step(10)}
          >
            +10 s
          </button>
        </div>
        <div className="speed-row secondary">
          <button
            type="button"
            className="danger"
            data-action="reset"
            aria-label="Simülasyonu sıfırla"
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

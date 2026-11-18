import type * as React from "react";
import type { Action, Readings, State } from "../sim/types.ts";

export interface InstrumentsProps {
  state: State;
  readings: Readings;
  onAction?: (action: Action) => void;
}

const C = {
  panel: "var(--panel)",
  panelAlt: "var(--panel-alt)",
  line: "var(--line)",
  lineSoft: "var(--line-soft)",
  text: "var(--text)",
  muted: "var(--muted)",
  cyan: "var(--cyan)",
  green: "var(--green)",
  amber: "var(--amber)",
  red: "var(--red)",
  violet: "var(--violet)",
};

const MONO = "var(--mono)";
const DISPLAY = "var(--display)";

const CX = 100;
const CY = 100;
const R = 82;
const START_DEG = -120;
const SWEEP_DEG = 240;

function polar(radius: number, deg: number): { x: number; y: number } {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: CX + radius * Math.cos(rad), y: CY + radius * Math.sin(rad) };
}

function arcPath(radius: number, fromDeg: number, toDeg: number): string {
  const from = polar(radius, fromDeg);
  const to = polar(radius, toDeg);
  const large = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0;
  return `M${from.x} ${from.y} A${radius} ${radius} 0 ${large} 1 ${to.x} ${to.y}`;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function needleDeg(value: number, min: number, max: number): number {
  const ratio = clamp((value - min) / (max - min), 0, 1);
  return START_DEG + ratio * SWEEP_DEG;
}

interface GaugeProps {
  title: string;
  subtitle: string;
  min: number;
  max: number;
  ticks: number[];
  majorEvery: number;
  labelEvery: number;
  value: number;
  color: string;
  format: (value: number) => string;
  unit: string;
  bands?: { from: number; to: number; color: string }[];
  below?: React.ReactNode;
}

function Gauge({
  title,
  subtitle,
  min,
  max,
  ticks,
  majorEvery,
  labelEvery,
  value,
  color,
  format,
  unit,
  bands = [],
  below,
}: Readonly<GaugeProps>): React.JSX.Element {
  const angle = needleDeg(value, min, max);
  const tip = polar(R - 14, angle);
  const tail = polar(-13, angle);
  const tickItems = ticks.map((tick, index) => {
    const tickDeg = needleDeg(tick, min, max);
    const isMajor = index % majorEvery === 0;
    const outer = polar(R - 1, tickDeg);
    const inner = polar(R - (isMajor ? 12 : 7), tickDeg);
    const labelPos = polar(R - 24, tickDeg);
    return {
      tick,
      isMajor,
      outer,
      inner,
      labelPos,
      showLabel: index % labelEvery === 0,
    };
  });

  return (
    <section
      style={{
        padding: 16,
        border: `1px solid ${C.line}`,
        borderRadius: 7,
        background: C.panel,
        minWidth: 0,
      }}
    >
      <header
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 10,
        }}
      >
        <h3
          style={{
            fontFamily: DISPLAY,
            fontSize: 18,
            letterSpacing: "0.05em",
            color: "#d3e1ee",
            fontWeight: 600,
          }}
        >
          {title}
        </h3>
        <span
          style={{
            fontFamily: MONO,
            fontSize: 9,
            color: C.muted,
            letterSpacing: "0.06em",
          }}
        >
          {subtitle}
        </span>
      </header>

      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label={`${title}: ${format(value)} ${unit}`}
        style={{
          display: "block",
          width: "100%",
          maxWidth: 200,
          height: "auto",
          margin: "0 auto",
        }}
      >
        <circle
          cx={CX}
          cy={CY}
          r={R + 12}
          style={{ fill: C.panelAlt, stroke: C.line, strokeWidth: 1 }}
        />
        <circle
          cx={CX}
          cy={CY}
          r={R}
          style={{ fill: "none", stroke: C.lineSoft, strokeWidth: 1 }}
        />

        {bands.map((band) => (
          <path
            key={`${band.from}-${band.to}`}
            d={arcPath(
              R + 5,
              needleDeg(band.from, min, max),
              needleDeg(band.to, min, max),
            )}
            style={{
              fill: "none",
              stroke: band.color,
              strokeWidth: 5,
              strokeLinecap: "round",
            }}
          />
        ))}

        {tickItems.map(
          ({ tick, isMajor, outer, inner, labelPos, showLabel }) => (
            <g key={tick}>
              <line
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                style={{
                  stroke: isMajor ? "#9fb6cc" : "#54697f",
                  strokeWidth: isMajor ? 1.8 : 1,
                }}
              />
              {showLabel && (
                <text
                  x={labelPos.x}
                  y={labelPos.y + 3}
                  textAnchor="middle"
                  style={{ fill: "#8fa5bb", fontFamily: MONO, fontSize: 9.5 }}
                >
                  {tick}
                </text>
              )}
            </g>
          ),
        )}

        <line
          x1={tail.x}
          y1={tail.y}
          x2={tip.x}
          y2={tip.y}
          style={{ stroke: color, strokeWidth: 2.6, strokeLinecap: "round" }}
        />
        <circle
          cx={CX}
          cy={CY}
          r={5.5}
          style={{ fill: "#0b121d", stroke: color, strokeWidth: 2 }}
        />

        <text
          x={CX}
          y={CY + 44}
          textAnchor="middle"
          style={{
            fill: C.text,
            fontFamily: MONO,
            fontSize: 17,
            fontWeight: 500,
          }}
        >
          {format(value)}
        </text>
        <text
          x={CX}
          y={CY + 58}
          textAnchor="middle"
          style={{
            fill: C.muted,
            fontFamily: MONO,
            fontSize: 7.5,
            letterSpacing: "0.12em",
          }}
        >
          {unit}
        </text>
      </svg>

      {below}
    </section>
  );
}

function Delta({
  prefix,
  value,
  tone,
}: Readonly<{
  prefix: string;
  value: string;
  tone: string;
}>): React.JSX.Element {
  return (
    <div
      style={{
        fontFamily: MONO,
        fontSize: 9.5,
        padding: "2px 0",
      }}
    >
      <span style={{ color: C.text }}>{prefix}</span>{" "}
      <b style={{ fontWeight: 500, color: tone }}>{value}</b>
    </div>
  );
}

function Why({ text }: Readonly<{ text: string }>): React.JSX.Element {
  return (
    <p
      style={{
        marginTop: 8,
        fontSize: 10,
        lineHeight: 1.7,
        color: "#95afc6",
        borderTop: `1px solid ${C.lineSoft}`,
        paddingTop: 8,
      }}
    >
      {text}
    </p>
  );
}

/** Hata işareti: sıfıra yakın farklar nötr görünür. */
function deltaTone(delta: number, threshold: number): string {
  return Math.abs(delta) <= threshold
    ? C.green
    : Math.abs(delta) <= threshold * 4
      ? C.amber
      : C.red;
}

function signed(value: number, digits = 0): string {
  const rounded = Math.abs(value) < Math.pow(10, -digits) / 2 ? 0 : value;
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(digits)}`;
}

export function Instruments({
  state,
  readings,
}: InstrumentsProps): React.JSX.Element {
  const iasErr = readings.iasKt - readings.trueCasKt;
  const altErr = readings.altFt - readings.trueAltFt;
  const vsiErr = readings.vsiFpm - readings.trueVsFpm;
  const kollsman = state.controls.std
    ? "STD 1013.25"
    : `${state.controls.qnhHpa.toFixed(0)} hPa`;

  const speedTicks = Array.from({ length: 21 }, (_, i) => i * 20);
  const altTicks = Array.from({ length: 11 }, (_, i) => i * 5000);
  const vsiTicks = Array.from({ length: 13 }, (_, i) => -6000 + i * 1000);

  const adcRows = [
    {
      label: "CAS",
      adc: `${readings.adcCasKt.toFixed(0)} kt`,
      truth: `${readings.trueCasKt.toFixed(0)} kt`,
    },
    {
      label: "Mach",
      adc: readings.adcMach.toFixed(3),
      truth: readings.trueMach.toFixed(3),
    },
    {
      label: "TAS",
      adc: `${readings.adcTasKt.toFixed(0)} kt`,
      truth: `${readings.trueTasKt.toFixed(0)} kt`,
    },
    {
      label: "Basınç irtifası",
      adc: `${readings.adcPressAltFt.toFixed(0)} ft`,
      truth: `${readings.trueAltFt.toFixed(0)} ft`,
    },
    {
      label: "Dikey hız",
      adc: `${readings.adcVsFpm.toFixed(0)} ft/min`,
      truth: `${readings.trueVsFpm.toFixed(0)} ft/min`,
    },
    {
      label: "SAT",
      adc: `${readings.satAdcC.toFixed(1)} °C`,
      truth: `${readings.trueSatC.toFixed(1)} °C`,
    },
    {
      label: "TAT",
      adc: `${readings.tatC.toFixed(1)} °C`,
      truth: `${readings.tatC.toFixed(1)} °C`,
    },
  ];

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
        gap: 14,
        minWidth: 0,
      }}
    >
      <Gauge
        title="ASI"
        subtitle="Hava hızı göstergesi"
        min={0}
        max={400}
        ticks={speedTicks}
        majorEvery={5}
        labelEvery={5}
        value={readings.iasKt}
        color={C.cyan}
        format={(v) => v.toFixed(0)}
        unit="kt"
        bands={[
          { from: 0, to: 60, color: "#5b7086" },
          { from: 300, to: 340, color: C.amber },
          { from: 340, to: 400, color: C.red },
        ]}
        below={
          <>
            <Delta
              prefix="CAS:"
              value={`${readings.trueCasKt.toFixed(0)} kt`}
              tone={C.text}
            />
            <Delta
              prefix="Δ"
              value={`${signed(iasErr, 0)} kt`}
              tone={deltaTone(iasErr, 3)}
            />
            <Why text={readings.why.asi} />
          </>
        }
      />

      <Gauge
        title="ALT"
        subtitle="Altimetre"
        min={0}
        max={50000}
        ticks={altTicks}
        majorEvery={2}
        labelEvery={2}
        value={readings.altFt}
        color={C.green}
        format={(v) => v.toFixed(0)}
        unit="ft"
        below={
          <>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                border: `1px solid ${state.controls.std ? "#3d566f" : "#408295"}`,
                borderRadius: 4,
                background: "#0c1624",
                padding: "5px 8px",
                marginBottom: 4,
              }}
            >
              <span
                style={{
                  fontFamily: MONO,
                  fontSize: 7.5,
                  letterSpacing: "0.12em",
                  color: C.muted,
                }}
              >
                KOLLSMAN
              </span>
              <b
                style={{
                  fontFamily: MONO,
                  fontSize: 10,
                  fontWeight: 500,
                  color: state.controls.std ? C.text : C.cyan,
                }}
              >
                {kollsman}
              </b>
            </div>
            <Delta
              prefix="Gerçek:"
              value={`${readings.trueAltFt.toFixed(0)} ft`}
              tone={C.text}
            />
            <Delta
              prefix="Δ"
              value={`${signed(altErr, 0)} ft`}
              tone={deltaTone(altErr, 50)}
            />
            <Delta
              prefix="P_msl:"
              value={`${state.controls.pMslHpa.toFixed(2)} hPa`}
              tone={C.muted}
            />
            <Why text={readings.why.alt} />
          </>
        }
      />

      <Gauge
        title="VSI"
        subtitle="Dikey hız göstergesi"
        min={-6000}
        max={6000}
        ticks={vsiTicks}
        majorEvery={3}
        labelEvery={3}
        value={readings.vsiFpm}
        color={C.green}
        format={(v) => v.toFixed(0)}
        unit="ft/min"
        below={
          <>
            <Delta
              prefix="Gerçek:"
              value={`${readings.trueVsFpm.toFixed(0)} ft/min`}
              tone={C.text}
            />
            <Delta
              prefix="Δ"
              value={`${signed(vsiErr, 0)} ft/min`}
              tone={deltaTone(vsiErr, 100)}
            />
            <Why text={readings.why.vsi} />
          </>
        }
      />

      <section
        style={{
          padding: 16,
          border: `1px solid ${C.line}`,
          borderRadius: 7,
          background: C.panel,
          minWidth: 0,
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <h3
            style={{
              fontFamily: DISPLAY,
              fontSize: 18,
              letterSpacing: "0.05em",
              color: "#d3e1ee",
              fontWeight: 600,
            }}
          >
            ADC
          </h3>
          <span
            style={{
              fontFamily: MONO,
              fontSize: 8,
              color: C.muted,
              letterSpacing: "0.06em",
            }}
          >
            Air Data Computer çıkışı
          </span>
        </header>

        <div style={{ marginTop: 12, borderTop: `1px solid ${C.lineSoft}` }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr auto auto",
              gap: "4px 10px",
              padding: "6px 0",
              fontFamily: MONO,
              fontSize: 9,
              color: "#6f88a3",
              letterSpacing: "0.1em",
              borderBottom: `1px solid ${C.lineSoft}`,
            }}
          >
            <span>PARAMETRE</span>
            <span style={{ textAlign: "right" }}>ADC</span>
            <span style={{ textAlign: "right" }}>GERÇEK</span>
          </div>
          {adcRows.map((row) => (
            <div
              key={row.label}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto auto",
                gap: "4px 10px",
                alignItems: "baseline",
                padding: "7px 0",
                borderBottom: `1px solid #1a2836`,
                fontFamily: MONO,
                fontSize: 10,
              }}
            >
              <span style={{ color: C.muted, fontSize: 9 }}>{row.label}</span>
              <b
                style={{ fontWeight: 500, color: C.violet, textAlign: "right" }}
              >
                {row.adc}
              </b>
              <span
                style={{ color: "#8aa0b8", textAlign: "right", minWidth: 52 }}
              >
                {row.truth}
              </span>
            </div>
          ))}
        </div>

        <p
          style={{
            marginTop: 8,
            fontFamily: MONO,
            fontSize: 8.5,
            lineHeight: 1.6,
            color: "#7c93ab",
          }}
        >
          TAT sondadan gelir (gerçek); ADC, SAT'ı TAT/(1+0,2·M²) ile kendi
          Mach'ından, TAS'ı da o SAT ile türetir. Pitot arızasında Mach yanlış
          olduğu için SAT ve TAS kayar, TAT doğru kalır.
        </p>

        <Why text={readings.why.adc} />
      </section>
    </div>
  );
}

export default Instruments;

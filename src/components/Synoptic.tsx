import type * as React from "react";
import type { Action, FaultId, Readings, State } from "../sim/types.ts";

export interface SynopticProps {
  state: State;
  readings: Readings;
  onAction?: (action: Action) => void;
  selectedFault?: FaultId | null;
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

const VIEW_W = 400;
const VIEW_H = 540;

/** Pa → hPa, iki ondalık. */
function hpa(pa: number): string {
  return (pa / 100).toFixed(2);
}

function ink(
  size: number,
  color: string,
  weight?: number,
  spacing?: string,
): React.CSSProperties {
  return {
    fill: color,
    fontFamily: MONO,
    fontSize: `${size}px`,
    fontWeight: weight,
    letterSpacing: spacing,
    fontVariantNumeric: "tabular-nums",
  };
}

function wire(color: string, width = 2, dash?: string): React.CSSProperties {
  return {
    stroke: color,
    strokeWidth: width,
    fill: "none",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    strokeDasharray: dash,
  };
}

function solid(color: string): React.CSSProperties {
  return { fill: color };
}

function Ink({
  x,
  y,
  text,
  color,
  size = 7,
}: Readonly<{
  x: number;
  y: number;
  text: string;
  color: string;
  size?: number;
}>): React.JSX.Element {
  return (
    <text x={x} y={y} style={ink(size, color)}>
      {text}
    </text>
  );
}

function PressureRow({
  y,
  label,
  value,
  color,
}: Readonly<{
  y: number;
  label: string;
  value: string;
  color: string;
}>): React.JSX.Element {
  return (
    <g>
      <text x={208} y={y} style={ink(8, C.muted)}>
        {label}
      </text>
      <text x={380} y={y} textAnchor="end" style={ink(9, color, 500)}>
        {value}
      </text>
    </g>
  );
}

function InstrumentBox({
  x,
  title,
  sub,
  value,
  accent,
}: Readonly<{
  x: number;
  title: string;
  sub: string;
  value: string;
  accent: string;
}>): React.JSX.Element {
  return (
    <g>
      <rect
        x={x}
        y={436}
        width={88}
        height={76}
        rx={5}
        style={{ ...solid(C.panelAlt), stroke: C.line, strokeWidth: 1 }}
      />
      <rect
        x={x + 1}
        y={446}
        width={2.5}
        height={56}
        rx={1.2}
        style={solid(accent)}
      />
      <text
        x={x + 12}
        y={462}
        style={{ ...ink(15, C.text, 600, "0.05em"), fontFamily: DISPLAY }}
      >
        {title}
      </text>
      <text x={x + 12} y={476} style={ink(6.5, C.muted)}>
        {sub}
      </text>
      <text x={x + 12} y={498} style={ink(10.5, accent, 500)}>
        {value}
      </text>
    </g>
  );
}

export function Synoptic({
  state,
  readings,
  onAction,
  selectedFault = null,
}: SynopticProps): React.JSX.Element {
  const heatOn = state.controls.pitotHeat && !state.faults.pitotHeatFail;
  const pitotColor = readings.pitotBlocked ? C.red : C.cyan;
  const staticColor = readings.staticBlocked
    ? C.red
    : readings.altStaticActive || state.faults.staticLeakCabin
      ? C.amber
      : C.green;
  const ice = readings.iceS;
  const iceColor = ice >= 45 ? C.red : ice > 0 ? C.amber : C.muted;
  const altStaticOpen = state.controls.altStatic;

  const highlight: "pitot" | "static" | "altStatic" | null =
    selectedFault === "staticBlocked"
      ? "static"
      : selectedFault === "staticLeakCabin"
        ? "altStatic"
        : selectedFault
          ? "pitot"
          : null;

  const toggleAltStatic = (): void => {
    onAction?.({
      type: "controls",
      patch: { altStatic: !state.controls.altStatic },
    });
  };

  const heatLabel = state.faults.pitotHeatFail
    ? "ısıtma arızalı"
    : state.controls.pitotHeat
      ? "ısıtma açık"
      : "ısıtma kapalı";

  const boxes = [
    {
      x: 12,
      title: "ASI",
      sub: "pitot + statik",
      value: `${readings.iasKt.toFixed(0)} kt`,
      accent: C.cyan,
    },
    {
      x: 110,
      title: "ALT",
      sub: "statik · Kollsman",
      value: `${readings.altFt.toFixed(0)} ft`,
      accent: C.green,
    },
    {
      x: 208,
      title: "VSI",
      sub: "statik · gecikmeli",
      value: `${readings.vsiFpm.toFixed(0)} fpm`,
      accent: C.green,
    },
    {
      x: 306,
      title: "ADC",
      sub: "pitot + statik",
      value: `M ${readings.adcMach.toFixed(2)}`,
      accent: C.violet,
    },
  ];

  return (
    <div style={{ minWidth: 0 }}>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label="Pitot-statik sistem şeması: pitot tüpü, sol ve sağ statik portlar, alternatif statik vanası, hat basınçları ve göstergeler"
        style={{
          display: "block",
          width: "100%",
          height: "auto",
          maxWidth: 560,
          margin: "0 auto",
        }}
      >
        <title>Pitot-statik sistem şeması</title>
        <text x={14} y={24} style={ink(8.5, "#7e95ad", 500, "1.4px")}>
          PİTOT-STATİK SİSTEM ŞEMASI
        </text>
        {/* Hat basınçları */}
        <rect
          x={196}
          y={34}
          width={196}
          height={144}
          rx={5}
          style={{ ...solid(C.panel), stroke: C.line, strokeWidth: 1 }}
        />
        <text x={208} y={54} style={ink(8, "#80a6bd", 500, "1.1px")}>
          HAT BASINÇLARI · hPa
        </text>
        <line x1={208} y1={62} x2={380} y2={62} style={wire(C.lineSoft, 1)} />
        <PressureRow
          y={80}
          label="pt · toplam"
          value={hpa(readings.ptPa)}
          color={C.muted}
        />
        <PressureRow
          y={100}
          label="ps · ortam"
          value={hpa(readings.psPa)}
          color={C.muted}
        />
        <PressureRow
          y={120}
          label="p_pl · pitot hattı"
          value={hpa(readings.pPlPa)}
          color={pitotColor}
        />
        <PressureRow
          y={140}
          label="p_sl · statik hat"
          value={hpa(readings.pSlPa)}
          color={staticColor}
        />
        <PressureRow
          y={162}
          label="qc_hat · hat Δ"
          value={hpa(readings.qcHatPa)}
          color={C.violet}
        />
        {/* Pitot tüpü: giriş, ısıtıcı, drenaj */}
        <rect
          x={12}
          y={62}
          width={10}
          height={34}
          rx={2}
          style={{ ...solid("#0c1624"), stroke: pitotColor, strokeWidth: 2 }}
        />
        <rect
          x={22}
          y={64}
          width={60}
          height={30}
          rx={9}
          style={{ ...solid(C.panelAlt), stroke: pitotColor, strokeWidth: 2 }}
        />
        <path
          d="M34 79 l5 -7 l6 14 l6 -14 l6 14 l5 -7"
          style={wire(heatOn ? C.green : C.red, 1.6)}
        />
        <line x1={54} y1={94} x2={54} y2={104} style={wire(pitotColor, 1.6)} />
        <circle
          cx={54}
          cy={107}
          r={2.6}
          style={{ ...solid("#0b121d"), stroke: pitotColor, strokeWidth: 1.5 }}
        />
        {ice > 0 && (
          <text x={88} y={64} style={ink(13, iceColor)}>
            ❄
          </text>
        )}
        <text x={14} y={128} style={ink(7.5, C.muted, 500, "0.9px")}>
          PİTOT TÜPÜ
        </text>
        <text x={14} y={142} style={ink(7, heatOn ? C.green : C.red)}>
          {heatLabel}
        </text>
        {ice > 0 && (
          <text x={14} y={156} style={ink(7, iceColor)}>
            buz: {ice.toFixed(0)} s
          </text>
        )}
        <Ink x={62} y={110} text="⌄ drenaj" color={C.muted} size={6.5} />
        {/* Pitot hattı: tüpten aşağı; statik hatla kesişir, bağlantı noktası yok */}
        <path d="M82 79 H104 V392" style={wire(pitotColor, 2.2)} />
        {/* Sol ve sağ statik portlar */}
        {[
          { x: 18, key: "sol" },
          { x: 372, key: "sag" },
        ].map((port) => (
          <g key={port.key}>
            <rect
              x={port.x}
              y={198}
              width={10}
              height={32}
              rx={2}
              style={{
                ...solid(C.panelAlt),
                stroke: staticColor,
                strokeWidth: 1.8,
              }}
            />
            {[206, 214, 222].map((y) => (
              <line
                key={y}
                x1={port.x + 2}
                y1={y}
                x2={port.x + 8}
                y2={y}
                style={wire(staticColor, 1.2)}
              />
            ))}
          </g>
        ))}
        <text x={18} y={188} style={ink(6.5, C.muted)}>
          SOL STATİK PORT
        </text>
        <text x={382} y={188} textAnchor="end" style={ink(6.5, C.muted)}>
          SAĞ STATİK PORT
        </text>
        {/* Birleşik statik hat ve dağıtım */}
        <path d="M28 214 H40 V250" style={wire(staticColor, 2.2)} />{" "}
        <path d="M372 214 H352 V250" style={wire(staticColor, 2.2)} />
        <line
          x1={40}
          y1={250}
          x2={352}
          y2={250}
          style={wire(staticColor, 2.2)}
        />
        <line
          x1={40}
          y1={250}
          x2={40}
          y2={410}
          style={wire(staticColor, 2.2)}
        />
        <line
          x1={40}
          y1={410}
          x2={352}
          y2={410}
          style={wire(staticColor, 2.2)}
        />
        <Ink
          x={58}
          y={270}
          text="birleşik statik hat"
          color={C.muted}
          size={6.5}
        />
        <text
          x={344}
          y={236}
          textAnchor="end"
          style={ink(7.5, staticColor, 500)}
        >
          p_sl = {hpa(readings.pSlPa)} hPa
        </text>
        {/* Pitot dağıtım hattı (statik kolonunun sağından başlar) */}
        <line
          x1={46}
          y1={392}
          x2={380}
          y2={392}
          style={wire(pitotColor, 2.2)}
        />
        <circle cx={104} cy={392} r={2.4} style={solid(pitotColor)} />
        <text
          x={352}
          y={386}
          textAnchor="end"
          style={ink(7.5, pitotColor, 500)}
        >
          p_pl = {hpa(readings.pPlPa)} hPa
        </text>
        {/* Tıkanma işaretleri */}
        {readings.staticBlocked && (
          <g style={wire(C.red, 2.4)}>
            <line x1={14} y1={194} x2={32} y2={236} />
            <line x1={32} y1={194} x2={14} y2={236} />
            <line x1={368} y1={194} x2={386} y2={236} />
            <line x1={386} y1={194} x2={368} y2={236} />
          </g>
        )}
        {readings.pitotBlocked && (
          <g style={wire(C.red, 2.4)}>
            <line x1={6} y1={66} x2={24} y2={92} />
            <line x1={24} y1={66} x2={6} y2={92} />
          </g>
        )}
        {/* Alternatif statik vanası */}
        <g
          role={onAction ? "button" : undefined}
          tabIndex={onAction ? 0 : undefined}
          aria-label={`Alternatif statik vanası: ${altStaticOpen ? "açık" : "kapalı"}`}
          aria-pressed={altStaticOpen}
          onClick={onAction ? toggleAltStatic : undefined}
          onKeyDown={
            onAction
              ? (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggleAltStatic();
                  }
                }
              : undefined
          }
          style={{ cursor: onAction ? "pointer" : "default" }}
        >
          <title>Alternatif statik vanası — seçmek için tıklayın</title>
          <rect x={140} y={236} width={48} height={30} fill="transparent" />
          <circle
            cx={164}
            cy={251}
            r={8}
            style={{
              ...solid("#0b121d"),
              stroke: altStaticOpen ? C.amber : C.muted,
              strokeWidth: 2,
            }}
          />
          <line
            x1={164}
            y1={251}
            x2={altStaticOpen ? 175 : 164}
            y2={altStaticOpen ? 240 : 238}
            style={wire(altStaticOpen ? C.amber : C.muted, 2)}
          />
          <text
            x={164}
            y={216}
            textAnchor="middle"
            style={{
              ...ink(7, altStaticOpen ? C.amber : C.muted, 500, "0.6px"),
            }}
          >
            ALT. STATİK
          </text>
          <text
            x={164}
            y={228}
            textAnchor="middle"
            style={ink(6, altStaticOpen ? C.amber : C.muted)}
          >
            {altStaticOpen ? "AÇIK · kabinden" : "kapalı · dış portlar"}
          </text>
        </g>
        {/* Kabin kaynağı */}
        <line
          x1={164}
          y1={296}
          x2={164}
          y2={259}
          style={wire(
            altStaticOpen ? C.amber : C.muted,
            2,
            altStaticOpen ? undefined : "3 3",
          )}
        />
        <rect
          x={118}
          y={296}
          width={92}
          height={46}
          rx={4}
          style={{
            ...solid(C.panel),
            stroke: state.faults.staticLeakCabin ? C.amber : C.lineSoft,
            strokeWidth: 1.4,
            strokeDasharray: state.faults.staticLeakCabin ? undefined : "4 3",
          }}
        />
        <text
          x={164}
          y={319}
          textAnchor="middle"
          style={{ ...ink(14, C.text, 600, "0.05em"), fontFamily: DISPLAY }}
        >
          KABİN
        </text>
        <text x={164} y={333} textAnchor="middle" style={ink(6, C.muted)}>
          alternatif statik kaynağı
        </text>
        {state.faults.staticLeakCabin && (
          <>
            <path d="M210 320 H300 V250" style={wire(C.amber, 1.5, "4 3")} />
            <text x={214} y={314} style={ink(6.5, C.amber)}>
              kaçak
            </text>
          </>
        )}
        {/* Göstergelere giden hatlar */}
        <line x1={28} y1={392} x2={28} y2={436} style={wire(pitotColor, 2)} />
        <line x1={60} y1={410} x2={60} y2={436} style={wire(staticColor, 2)} />
        <line
          x1={154}
          y1={410}
          x2={154}
          y2={436}
          style={wire(staticColor, 2)}
        />
        <line
          x1={252}
          y1={410}
          x2={252}
          y2={436}
          style={wire(staticColor, 2)}
        />
        <line x1={380} y1={392} x2={380} y2={436} style={wire(pitotColor, 2)} />
        <line
          x1={348}
          y1={410}
          x2={348}
          y2={436}
          style={wire(staticColor, 2)}
        />
        {[60, 154, 252, 348].map((x) => (
          <circle
            key={`dot-${x}`}
            cx={x}
            cy={410}
            r={2}
            style={solid(staticColor)}
          />
        ))}
        <circle cx={28} cy={392} r={2} style={solid(pitotColor)} />
        <circle cx={380} cy={392} r={2} style={solid(pitotColor)} />
        {/* Göstergeler */}
        {boxes.map((box) => (
          <InstrumentBox
            key={box.title}
            x={box.x}
            title={box.title}
            sub={box.sub}
            value={box.value}
            accent={box.accent}
          />
        ))}
        {/* Seçili arıza vurgusu */}
        {highlight === "pitot" && (
          <rect
            x={4}
            y={52}
            width={104}
            height={112}
            rx={6}
            style={wire(C.text, 1.2, "4 3")}
          />
        )}
        {highlight === "static" && (
          <rect
            x={10}
            y={196}
            width={382}
            height={44}
            rx={6}
            style={wire(C.text, 1.2, "4 3")}
          />
        )}
        {highlight === "altStatic" && (
          <rect
            x={112}
            y={206}
            width={128}
            height={142}
            rx={6}
            style={wire(C.text, 1.2, "4 3")}
          />
        )}
        <text x={12} y={530} style={ink(6.5, "#59738c", 500, "0.4px")}>
          Değerler hPa · ASI ve ADC pitot + statik, ALT ve VSI yalnız statik hat
          okur.
        </text>
      </svg>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "6px 14px",
          padding: "10px 4px 0",
          fontFamily: MONO,
          fontSize: 8,
          color: C.muted,
        }}
      >
        {[
          { label: "pitot hattı", color: C.cyan },
          { label: "statik hat", color: C.green },
          { label: "alt. statik / kaçak", color: C.amber },
          { label: "tıkanma / donma", color: C.red },
        ].map((item) => (
          <span
            key={item.label}
            style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <i
              style={{
                width: 13,
                height: 2,
                background: item.color,
                borderRadius: 1,
              }}
            />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default Synoptic;

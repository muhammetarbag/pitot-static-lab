import { useEffect, useRef, useState } from "react";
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

/**
 * Koordinat düzeni (760×600 birim, ölçek 1'e sabit → yazılar ≥10 px):
 * - Yatay bantlar: 24 başlık, 44–180 pitot tüpü / TAT sondası, 138–186
 *   alternatif statik portlar, 210–246 ana statik portlar, 250–292 vana,
 *   310–378 kabin, 400 pitot barası, 440 statik barası, 470–556 göstergeler,
 *   568–583 dipnot.
 * - Dikey hat koridorları: 110 sol statik, 190 pitot trunk, 305 kabin kaçağı,
 *   470 vana çıkışı, 566 ADC pitot, 600 TAT, 650 sağ statik.
 * - Etiketler yalnızca bu koridorların dışında kalan boş bantlara yazılır;
 *   baraların altından geçen hatlar kavis (hop) ile ayrılır. Böylece hiçbir
 *   çizgi bir yazının üstünden geçmez ve yazılar kutularını aşmaz.
 */
const VIEW_W = 760;
const VIEW_H = 600;

const BUS_PITOT_Y = 400;
const BUS_STATIC_Y = 440;
const BOX_Y = 470;
const BOX_H = 86;
const BOX_W = 150;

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

/** Yatay bara; kesişen dikey hatların üstünden yarım daire çizer. */
function Bus({
  y,
  x1,
  x2,
  hops = [],
  color,
  width = 2.6,
}: Readonly<{
  y: number;
  x1: number;
  x2: number;
  hops?: number[];
  color: string;
  width?: number;
}>): React.JSX.Element {
  const points = [...hops].sort((a, b) => a - b);
  const segments: Array<[number, number]> = [];
  let start = x1;
  for (const hop of points) {
    if (hop - 7 > start) segments.push([start, hop - 7]);
    start = hop + 7;
  }
  if (x2 > start) segments.push([start, x2]);
  return (
    <g>
      {segments.map(([a, b]) => (
        <line
          key={`seg-${a}`}
          x1={a}
          y1={y}
          x2={b}
          y2={y}
          style={wire(color, width)}
        />
      ))}
      {points.map((hop) => (
        <path
          key={`hop-${hop}`}
          d={`M ${hop - 7} ${y} A 7 7 0 0 1 ${hop + 7} ${y}`}
          style={wire(color, width)}
        />
      ))}
    </g>
  );
}

/** Tıkanma işareti. */
function Cross({
  x,
  y,
  color,
}: Readonly<{ x: number; y: number; color: string }>): React.JSX.Element {
  return (
    <g style={wire(color, 2.6)}>
      <line x1={x - 8} y1={y - 8} x2={x + 8} y2={y + 8} />
      <line x1={x + 8} y1={y - 8} x2={x - 8} y2={y + 8} />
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
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollable, setScrollable] = useState(false);

  // Şema kutusu yatay kaydırılabiliyorsa ipucu gösterilir; masaüstünde görünmez.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = (): void =>
      setScrollable(el.scrollWidth > el.clientWidth + 1);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const pitotColor = readings.pitotBlocked ? C.red : C.cyan;
  const altStaticOpen = state.controls.altStatic;
  const leakActive = state.faults.staticLeakCabin && !altStaticOpen;
  const staticColor = readings.staticBlocked
    ? C.red
    : state.faults.staticLeakCabin
      ? C.amber
      : C.green;
  const mainStaticColor = altStaticOpen ? C.muted : staticColor;
  const altStaticColor = altStaticOpen ? C.amber : C.muted;
  const lineStaticColor = altStaticOpen ? C.amber : staticColor;
  const ice = readings.iceS;
  const iceColor = ice >= 90 ? C.red : ice >= 45 ? C.amber : C.cyan;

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

  const pitotState = readings.pitotInletBlocked
    ? "giriş tıkalı"
    : readings.pitotDrainBlocked
      ? "donmuş hat"
      : "hat açık";

  const boxes = [
    {
      x: 24,
      title: "ASI",
      sub: "pitot + statik",
      value: `${readings.iasKt.toFixed(0)} kt`,
      accent: C.cyan,
    },
    {
      x: 200,
      title: "ALT",
      sub: "statik · Kollsman",
      value: `${readings.altFt.toFixed(0)} ft`,
      accent: C.green,
    },
    {
      x: 376,
      title: "VSI",
      sub: "statik · gecikmeli",
      value: `${readings.vsiFpm.toFixed(0)} ft/min`,
      accent: C.green,
    },
    {
      x: 552,
      title: "ADC",
      sub: "pitot + statik + TAT",
      value: `M ${readings.adcMach.toFixed(2)}`,
      accent: C.violet,
    },
  ];

  const chips = [
    { label: "pt · toplam", value: hpa(readings.ptPa), color: C.muted },
    { label: "ps · ortam", value: hpa(readings.psPa), color: C.muted },
    {
      label: "p_pl · pitot hattı",
      value: hpa(readings.pPlPa),
      color: pitotColor,
    },
    {
      label: "p_sl · statik hat",
      value: hpa(readings.pSlPa),
      color: staticColor,
    },
    { label: "qc_hat · hat Δ", value: hpa(readings.qcHatPa), color: C.violet },
    { label: "p_kabin", value: hpa(readings.pCabinPa), color: C.muted },
  ];

  return (
    <div style={{ minWidth: 0 }}>
      <div
        style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
      >
        {chips.map((chip) => (
          <div
            key={chip.label}
            style={{
              flex: "1 1 118px",
              minWidth: 0,
              padding: "6px 9px",
              border: `1px solid ${C.lineSoft}`,
              borderRadius: 5,
              background: C.panel,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                fontFamily: MONO,
                fontSize: 10,
                color: C.muted,
                letterSpacing: "0.04em",
              }}
            >
              <i
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 2,
                  background: chip.color,
                  flex: "0 0 auto",
                }}
              />
              {chip.label}
            </div>
            <div
              style={{
                fontFamily: MONO,
                fontSize: 13,
                fontWeight: 500,
                color: chip.color === C.muted ? C.text : chip.color,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {chip.value} hPa
            </div>
          </div>
        ))}
      </div>

      <div
        style={{ overflowX: "auto", minWidth: 0 }}
        ref={scrollRef}
        className="synoptic-scroll"
      >
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label="Pitot-statik sistem şeması: pitot tüpü ve drenajı, sol ve sağ statik portlar, dış alternatif statik portlar ve vanası, basınçlı kabin ve sızıntı yolu, TAT sondası ile ASI, ALT, VSI ve ADC hatları"
          style={{
            display: "block",
            width: "100%",
            minWidth: 760,
            maxWidth: 900,
            height: "auto",
            margin: "0 auto",
          }}
        >
          <title>Pitot-statik sistem şeması</title>
          <text x={24} y={26} style={ink(13, "#7e95ad", 500, "1.4px")}>
            PİTOT-STATİK SİSTEM ŞEMASI
          </text>

          {/* ---- Pitot tüpü: giriş, ısıtıcı, drenaj ---- */}
          <path
            d="M34 84 L34 108 L22 96 Z"
            style={{ ...solid("#0c1624"), stroke: pitotColor, strokeWidth: 2 }}
          />
          <rect
            x={34}
            y={78}
            width={94}
            height={36}
            rx={10}
            style={{ ...solid(C.panelAlt), stroke: pitotColor, strokeWidth: 2 }}
          />
          <path
            d="M50 96 l6 -9 l6 18 l6 -18 l6 18 l6 -9"
            style={wire(heatOn ? C.green : C.red, 2)}
          />
          <line x1={86} y1={114} x2={86} y2={130} style={wire(pitotColor, 2)} />
          <circle
            cx={86}
            cy={133}
            r={3}
            style={{
              ...solid("#0b121d"),
              stroke: pitotColor,
              strokeWidth: 1.6,
            }}
          />
          {readings.pitotInletBlocked && <Cross x={22} y={96} color={C.red} />}
          {readings.pitotDrainBlocked && <Cross x={86} y={133} color={C.red} />}
          <text x={24} y={52} style={ink(12, C.text, 600, "1.1px")}>
            PİTOT TÜPÜ
          </text>
          <text x={24} y={68} style={ink(10, C.muted)}>
            giriş · ısıtıcı · drenaj
          </text>
          <text x={24} y={162} style={ink(11, heatOn ? C.green : C.red)}>
            {heatLabel}
          </text>
          <text x={24} y={178} style={ink(11, ice > 0 ? iceColor : C.muted)}>
            {ice > 0 ? `buz ${ice.toFixed(0)} s` : "buz yok"}
          </text>
          <text x={24} y={194} style={ink(10, pitotColor)}>
            {pitotState}
          </text>
          {ice > 0 && (
            <text x={136} y={82} style={ink(16, iceColor)}>
              ❄
            </text>
          )}
          <text x={98} y={126} style={ink(10, C.muted)}>
            drenaj
          </text>
          <path d="M128 96 H190 V400" style={wire(pitotColor, 2.6)} />

          {/* ---- TAT sondası (pitot hattından bağımsız) ---- */}
          <rect
            x={620}
            y={78}
            width={80}
            height={36}
            rx={10}
            style={{ ...solid(C.panelAlt), stroke: C.amber, strokeWidth: 2 }}
          />
          <path
            d="M700 84 L712 96 L700 108"
            style={{ ...solid("#0c1624"), stroke: C.amber, strokeWidth: 2 }}
          />
          {[636, 648, 660, 672, 684].map((x) => (
            <line
              key={`tat-slot-${x}`}
              x1={x}
              y1={86}
              x2={x}
              y2={106}
              style={wire(C.amber, 1.2)}
            />
          ))}
          <text x={620} y={150} style={ink(12, C.text, 600, "1.1px")}>
            TAT SONDASI
          </text>
          <text x={620} y={166} style={ink(11, C.amber)}>
            TAT {readings.tatC.toFixed(1)} °C
          </text>
          <text x={620} y={182} style={ink(10, C.muted)}>
            SAT {readings.trueSatC.toFixed(1)} °C
          </text>
          <path d="M620 96 H600 V470" style={wire(C.amber, 2.2)} />

          {/* ---- Ana statik portlar: sol ve sağ ---- */}
          <rect
            x={32}
            y={210}
            width={14}
            height={36}
            rx={2}
            style={{
              ...solid(C.panelAlt),
              stroke: mainStaticColor,
              strokeWidth: 1.8,
            }}
          />
          {[220, 228, 236].map((y) => (
            <line
              key={`sol-slot-${y}`}
              x1={35}
              y1={y}
              x2={43}
              y2={y}
              style={wire(mainStaticColor, 1.3)}
            />
          ))}
          <rect
            x={714}
            y={210}
            width={14}
            height={36}
            rx={2}
            style={{
              ...solid(C.panelAlt),
              stroke: mainStaticColor,
              strokeWidth: 1.8,
            }}
          />
          {[220, 228, 236].map((y) => (
            <line
              key={`sag-slot-${y}`}
              x1={717}
              y1={y}
              x2={725}
              y2={y}
              style={wire(mainStaticColor, 1.3)}
            />
          ))}
          <text x={24} y={262} style={ink(10, C.muted)}>
            SOL STATİK
          </text>
          <text x={24} y={278} style={ink(10, C.muted)}>
            PORT
          </text>
          <text x={736} y={262} textAnchor="end" style={ink(10, C.muted)}>
            SAĞ STATİK
          </text>
          <text x={736} y={278} textAnchor="end" style={ink(10, C.muted)}>
            PORT
          </text>
          {readings.staticBlocked && (
            <>
              <Cross x={39} y={228} color={C.red} />
              <Cross x={721} y={228} color={C.red} />
            </>
          )}
          <path
            d="M46 228 H110 V440"
            style={wire(
              mainStaticColor,
              2.6,
              altStaticOpen ? "5 4" : undefined,
            )}
          />
          <path
            d="M714 228 H650 V440"
            style={wire(
              mainStaticColor,
              2.6,
              altStaticOpen ? "5 4" : undefined,
            )}
          />

          {/* ---- Dış alternatif statik portlar ve vana ---- */}
          {[320, 406].map((x) => (
            <g key={`alt-port-${x}`}>
              <rect
                x={x}
                y={150}
                width={14}
                height={36}
                rx={2}
                style={{
                  ...solid(C.panelAlt),
                  stroke: altStaticColor,
                  strokeWidth: 1.8,
                }}
              />
              {[159, 167, 175].map((y) => (
                <line
                  key={`alt-slot-${x}-${y}`}
                  x1={x + 3}
                  y1={y}
                  x2={x + 11}
                  y2={y}
                  style={wire(altStaticColor, 1.3)}
                />
              ))}
            </g>
          ))}
          <text x={370} y={138} textAnchor="middle" style={ink(10, C.muted)}>
            DIŞ ALTERNATİF STATİK PORTLAR
          </text>
          <path
            d="M327 186 V212 H370 M413 186 V212 H370 M370 212 V238"
            style={wire(altStaticColor, 2)}
          />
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
            <rect x={346} y={232} width={48} height={48} fill="transparent" />
            <circle
              cx={370}
              cy={250}
              r={12}
              style={{
                ...solid("#0b121d"),
                stroke: altStaticColor,
                strokeWidth: 2.2,
              }}
            />
            <line
              x1={370}
              y1={250}
              x2={altStaticOpen ? 381 : 367}
              y2={altStaticOpen ? 239 : 238}
              style={wire(altStaticColor, 2.2)}
            />
          </g>
          <text
            x={352}
            y={242}
            textAnchor="end"
            style={ink(11, altStaticColor)}
          >
            ALT. STATİK VANASI
          </text>
          <text
            x={352}
            y={258}
            textAnchor="end"
            style={ink(10, altStaticColor)}
          >
            {altStaticOpen ? "AÇIK · dış portlar" : "kapalı · ana portlar"}
          </text>
          <path
            d="M370 262 V276 H470 V440"
            style={wire(altStaticColor, 2, altStaticOpen ? undefined : "4 4")}
          />

          {/* ---- Basınçlı kabin ve sızıntı yolu ---- */}
          <rect
            x={220}
            y={310}
            width={170}
            height={68}
            rx={6}
            style={{
              ...solid(C.panel),
              stroke: leakActive ? C.amber : C.lineSoft,
              strokeWidth: 1.6,
            }}
          />
          <text
            x={305}
            y={338}
            textAnchor="middle"
            style={{ ...ink(19, C.text, 600, "0.08em"), fontFamily: DISPLAY }}
          >
            KABİN
          </text>
          <text x={305} y={355} textAnchor="middle" style={ink(10, C.muted)}>
            basınçlı kabin
          </text>
          <text x={305} y={369} textAnchor="middle" style={ink(10, C.muted)}>
            {readings.cabinAltFt.toFixed(0)} ft · {hpa(readings.pCabinPa)} hPa
          </text>
          <path
            d="M305 378 V440"
            style={wire(
              leakActive ? C.amber : C.muted,
              2,
              leakActive ? "5 4" : "2 5",
            )}
          />
          <text x={322} y={392} style={ink(10, leakActive ? C.amber : C.muted)}>
            {leakActive ? "kaçak" : "sızdırmaz"}
          </text>

          {/* ---- Baralar ---- */}
          <Bus
            y={BUS_PITOT_Y}
            x1={64}
            x2={566}
            hops={[110, 305, 470]}
            color={pitotColor}
          />
          <Bus
            y={BUS_STATIC_Y}
            x1={110}
            x2={650}
            hops={[566, 600]}
            color={lineStaticColor}
          />
          <text x={340} y={418} style={ink(10, C.muted)}>
            pitot hattı
          </text>
          <text x={300} y={458} style={ink(10, C.muted)}>
            statik hat
          </text>

          {/* Göstergelere besleme */}
          <line
            x1={64}
            y1={400}
            x2={64}
            y2={470}
            style={wire(pitotColor, 2.4)}
          />
          <line
            x1={566}
            y1={400}
            x2={566}
            y2={470}
            style={wire(pitotColor, 2.4)}
          />
          {[140, 270, 440, 650].map((x) => (
            <line
              key={`feed-${x}`}
              x1={x}
              y1={440}
              x2={x}
              y2={470}
              style={wire(lineStaticColor, 2.4)}
            />
          ))}
          {[
            [190, 400, pitotColor],
            [305, 440, lineStaticColor],
            [470, 440, lineStaticColor],
          ].map(([x, y, color]) => (
            <circle
              key={`dot-${x}`}
              cx={x as number}
              cy={y as number}
              r={2.8}
              style={{
                ...solid("#0b121d"),
                stroke: color as string,
                strokeWidth: 1.6,
              }}
            />
          ))}

          {/* ---- Göstergeler ---- */}
          {boxes.map((box) => (
            <g key={box.title}>
              <rect
                x={box.x}
                y={BOX_Y}
                width={BOX_W}
                height={BOX_H}
                rx={5}
                style={{ ...solid(C.panelAlt), stroke: C.line, strokeWidth: 1 }}
              />
              <rect
                x={box.x + 1}
                y={BOX_Y + 10}
                width={2.5}
                height={BOX_H - 20}
                rx={1.2}
                style={solid(box.accent)}
              />
              <text
                x={box.x + 14}
                y={BOX_Y + 28}
                style={{
                  ...ink(18, C.text, 600, "0.05em"),
                  fontFamily: DISPLAY,
                }}
              >
                {box.title}
              </text>
              <text x={box.x + 14} y={BOX_Y + 44} style={ink(10, C.muted)}>
                {box.sub}
              </text>
              <text
                x={box.x + 14}
                y={BOX_Y + 68}
                style={ink(13, box.accent, 500)}
              >
                {box.value}
              </text>
            </g>
          ))}

          {/* ---- Seçili arıza vurgusu ---- */}
          {highlight === "pitot" && (
            <rect
              x={18}
              y={44}
              width={152}
              height={150}
              rx={6}
              style={wire(C.text, 1.2, "4 3")}
            />
          )}
          {highlight === "static" && (
            <>
              <rect
                x={22}
                y={196}
                width={36}
                height={58}
                rx={6}
                style={wire(C.text, 1.2, "4 3")}
              />
              <rect
                x={704}
                y={196}
                width={36}
                height={58}
                rx={6}
                style={wire(C.text, 1.2, "4 3")}
              />
            </>
          )}
          {highlight === "altStatic" && (
            <>
              <rect
                x={312}
                y={142}
                width={30}
                height={52}
                rx={6}
                style={wire(C.text, 1.2, "4 3")}
              />
              <rect
                x={398}
                y={142}
                width={30}
                height={52}
                rx={6}
                style={wire(C.text, 1.2, "4 3")}
              />
              <circle
                cx={370}
                cy={250}
                r={20}
                style={wire(C.text, 1.2, "4 3")}
              />
            </>
          )}

          <text x={24} y={568} style={ink(10.5, C.muted)}>
            Değerler hPa · ASI ve ADC pitot + statik, ALT ve VSI yalnız statik
            hat okur.
          </text>
          <text x={24} y={583} style={ink(10.5, C.muted)}>
            TAT sondası ADC'ye gerçek sıcaklığı verir; ADC SAT ve TAS'ı kendi
            Mach'ından türetir.
          </text>
        </svg>
      </div>

      {scrollable && (
        <div className="synoptic-scroll-hint" aria-hidden="true">
          ← kaydır →
        </div>
      )}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "6px 14px",
          padding: "10px 4px 0",
          fontFamily: MONO,
          fontSize: 10,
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

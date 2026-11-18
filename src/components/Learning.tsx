import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  CircleDot,
  Lightbulb,
  Play,
  RotateCcw,
  Target,
} from "lucide-react";
import { KONU_BOLUMLERI, SCENARIOS, type Senaryo } from "../content.ts";
import type { Action, Readings, State } from "../sim/types.ts";

export interface LearningProps {
  state: State;
  readings: Readings;
  onAction: (action: Action) => void;
  onAdvance?: (dt: number) => void;
}

export function Learning({
  state,
  readings,
  onAction,
  onAdvance,
}: LearningProps): React.JSX.Element {
  const [sekme, setSekme] = useState<"senaryolar" | "konu">("senaryolar");
  const [aktifId, setAktifId] = useState<string | null>(SCENARIOS[0].id);
  const [adim, setAdim] = useState(0);

  const aktif = useMemo(
    () => SCENARIOS.find((scenario) => scenario.id === aktifId) ?? null,
    [aktifId],
  );
  const tamamlanan = useMemo(
    () =>
      SCENARIOS.filter((scenario) =>
        scenario.tamamlandiMi(state, readings),
      ).map((scenario) => scenario.id),
    [state, readings],
  );
  const tumuTamam =
    SCENARIOS.length > 0 && tamamlanan.length === SCENARIOS.length;

  function sec(scenario: Senaryo) {
    setAktifId(scenario.id);
    setAdim(0);
    onAction({ type: "profile", id: scenario.profil });
  }

  function baslat(scenario: Senaryo) {
    setAdim(0);
    onAction({ type: "profile", id: scenario.profil });
    uygulaAdim(scenario, 0);
  }

  function uygulaAdim(scenario: Senaryo, index: number) {
    const adimTanim = scenario.adimlar[index];
    if (!adimTanim) return;
    for (const aksiyon of adimTanim.aksiyonlar ?? []) onAction(aksiyon);
    if (adimTanim.ilerletS && onAdvance) onAdvance(adimTanim.ilerletS);
    setAdim(index + 1);
  }

  function sonrakiAdim(scenario: Senaryo) {
    if (adim < scenario.adimlar.length) uygulaAdim(scenario, adim);
  }

  return (
    <div className="learning-layout">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>ÖĞRENME</h3>
            <p>ATA 34 · pitot-statik ve air data</p>
          </div>
          <span className={`badge${tumuTamam ? " good" : ""}`}>
            {tamamlanan.length} / {SCENARIOS.length}
          </span>
        </div>
        <div className="lab-picker">
          <button
            className={sekme === "senaryolar" ? "active" : ""}
            onClick={() => setSekme("senaryolar")}
          >
            <span>01</span>
            <b>Rehberli senaryolar</b>
            <CircleDot size={15} />
          </button>
          <button
            className={sekme === "konu" ? "active" : ""}
            onClick={() => setSekme("konu")}
          >
            <span>02</span>
            <b>Konu anlatımı</b>
            <BookOpen size={15} />
          </button>
        </div>
        {sekme === "senaryolar" && (
          <div className="lab-picker" style={{ marginTop: 10 }}>
            {SCENARIOS.map((scenario, index) => (
              <button
                key={scenario.id}
                className={scenario.id === aktifId ? "active" : ""}
                onClick={() => sec(scenario)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                <b>{scenario.baslik}</b>
                {tamamlanan.includes(scenario.id) ? (
                  <CheckCircle2 size={17} />
                ) : (
                  <ArrowRight size={15} />
                )}
              </button>
            ))}
          </div>
        )}
      </section>

      {sekme === "konu" ? (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>ATA 34 KONU ANLATIMI</h3>
              <p>Temel bilgiler ve formüller</p>
            </div>
          </div>
          <div className="stack" style={{ minWidth: 0 }}>
            {KONU_BOLUMLERI.map((bolum) => (
              <article key={bolum.id} style={{ minWidth: 0 }}>
                <span className="eyebrow">
                  <BookOpen size={12} /> {bolum.baslik}
                </span>
                {bolum.paragraflar.map((paragraf) => (
                  <p
                    key={paragraf.slice(0, 24)}
                    style={{ overflowWrap: "anywhere", margin: "10px 0" }}
                  >
                    {paragraf}
                  </p>
                ))}
                {bolum.maddeler && (
                  <ul className="lab-steps">
                    {bolum.maddeler.map((madde) => (
                      <li key={madde} className="done">
                        <span>
                          <Check size={14} />
                        </span>
                        <div>
                          <b>{madde}</b>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {bolum.formuller && (
                  <p className="note">
                    <Lightbulb size={14} />
                    <span
                      style={{
                        display: "grid",
                        gap: 4,
                        minWidth: 0,
                        overflowWrap: "anywhere",
                      }}
                    >
                      {bolum.formuller.map((formul) => (
                        <code key={formul}>{formul}</code>
                      ))}
                    </span>
                  </p>
                )}
              </article>
            ))}
          </div>
        </section>
      ) : aktif ? (
        <SenaryoPaneli
          senaryo={aktif}
          adim={adim}
          tamamlandi={tamamlanan.includes(aktif.id)}
          onBaslat={() => baslat(aktif)}
          onSonraki={() => sonrakiAdim(aktif)}
          onSifirla={() => {
            setAdim(0);
            onAction({ type: "profile", id: aktif.profil });
          }}
        />
      ) : (
        <section className="panel">
          <div className="learning-empty">
            <Target size={34} />
            <h3>Senaryo seç</h3>
            <p>Soldaki listeden bir rehberli senaryo seçerek başla.</p>
          </div>
        </section>
      )}
    </div>
  );
}

function SenaryoPaneli({
  senaryo,
  adim,
  tamamlandi,
  onBaslat,
  onSonraki,
  onSifirla,
}: {
  senaryo: Senaryo;
  adim: number;
  tamamlandi: boolean;
  onBaslat: () => void;
  onSonraki: () => void;
  onSifirla: () => void;
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h3>{senaryo.baslik}</h3>
          <p>{senaryo.amac}</p>
        </div>
        <span className={`badge${tamamlandi ? " good" : ""}`}>
          {tamamlandi ? "Tamamlandı ✓" : `${adim} / ${senaryo.adimlar.length}`}
        </span>
      </div>
      <ol className="lab-steps">
        {senaryo.adimlar.map((adimTanim, index) => {
          const beklenti = senaryo.beklenenOkumalar.find(
            (okuma) => okuma.adim === index,
          );
          return (
            <li
              key={`${index}-${adimTanim.metin}`}
              className={
                index < adim ? "done" : index === adim ? "current" : ""
              }
            >
              <span>{index < adim ? <Check size={15} /> : index + 1}</span>
              <div>
                <b>{adimTanim.metin}</b>
                {beklenti && (
                  <p style={{ margin: "4px 0 0", opacity: 0.75 }}>
                    <small>{beklenti.metin}</small>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div
        style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "0 0 4px" }}
      >
        <button
          className="primary"
          style={{ flex: "1 1 180px" }}
          onClick={onBaslat}
        >
          <Play size={15} />
          Senaryoyu Başlat / Uygula
        </button>
        <button onClick={onSonraki} disabled={adim >= senaryo.adimlar.length}>
          <ArrowRight size={15} />
          Sonraki adım
        </button>
        <button onClick={onSifirla}>
          <RotateCcw size={15} />
          Baştan
        </button>
      </div>
      <p className="note">
        <Lightbulb size={14} />
        <span>
          <b>Beklenen belirti:</b> {senaryo.beklenenBelirti}
        </span>
      </p>
      <p className="note">
        <Target size={14} />
        <span>
          <b>Neden:</b> {senaryo.nedenAciklamasi}
        </span>
      </p>
      {tamamlandi && (
        <div className="success-box">
          <CheckCircle2 size={22} />
          <div>
            <b>SENARYO TAMAMLANDI</b>
            <p>{senaryo.beklenenBelirti}</p>
          </div>
        </div>
      )}
    </section>
  );
}

export default Learning;

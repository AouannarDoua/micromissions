"use client";

import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { MockupSection, MockupSpec } from "@/lib/ai/mockup";

const TYPE_LABEL: Record<MockupSpec["type"], string> = {
  site_vitrine: "Site vitrine",
  landing: "Page d'atterrissage",
  boutique: "Boutique en ligne",
  app_mobile: "Application mobile",
  dashboard: "Tableau de bord",
  identite_visuelle: "Identité visuelle",
};

function slug(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "") || "marque";
}

function Section({ s, spec }: { s: MockupSection; spec: MockupSpec }) {
  const items = s.items.length ? s.items : [];
  switch (s.kind) {
    case "hero":
      return (
        <div className="mk-hero" style={{ background: spec.palette.primary, color: spec.palette.background }}>
          <h4>{s.title}</h4>
          <p>{s.text}</p>
          <span className="mk-btn" style={{ background: spec.palette.secondary, color: spec.palette.text }}>{items[0] ?? "Découvrir"}</span>
        </div>
      );
    case "features":
    case "menu":
    case "gallery":
      return (
        <div className="mk-block">
          <h5>{s.title}</h5>
          <p>{s.text}</p>
          <div className={`mk-grid ${s.kind}`}>
            {(items.length ? items : ["", "", ""]).map((it, i) => (
              <div key={i} className="mk-card" style={{ borderColor: spec.palette.secondary }}>
                {s.kind === "gallery" && <div className="mk-img" style={{ background: i % 2 ? spec.palette.secondary : spec.palette.primary }} />}
                {it && <span>{it}</span>}
              </div>
            ))}
          </div>
        </div>
      );
    case "stats":
      return (
        <div className="mk-block">
          <h5>{s.title}</h5>
          <div className="mk-stats">
            {(items.length ? items : [s.text]).map((it, i) => (
              <strong key={i} style={{ color: spec.palette.primary }}>{it}</strong>
            ))}
          </div>
        </div>
      );
    case "testimonials":
      return (
        <div className="mk-block">
          <h5>{s.title}</h5>
          <blockquote style={{ borderColor: spec.palette.primary }}>« {s.text} »</blockquote>
          {items[0] && <p className="mk-cite">{items[0]}</p>}
        </div>
      );
    case "form":
    case "contact":
      return (
        <div className="mk-block">
          <h5>{s.title}</h5>
          <p>{s.text}</p>
          <div className="mk-form">
            {(items.length ? items : ["Nom", "Téléphone"]).map((it, i) => (
              <span key={i} className="mk-field">{it}</span>
            ))}
            <span className="mk-btn" style={{ background: spec.palette.primary, color: spec.palette.background }}>Envoyer</span>
          </div>
        </div>
      );
    case "footer":
      return (
        <div className="mk-footer" style={{ background: spec.palette.text, color: spec.palette.background }}>
          <strong>{spec.brandName}</strong>
          <span>{s.text}</span>
          {items.length > 0 && <span>{items.join(" · ")}</span>}
        </div>
      );
  }
}

/**
 * Dessine une maquette à partir de la spécification JSON validée. Aucun HTML venu du modèle :
 * uniquement du texte brut placé dans des composants fixes, couleurs en styles inline.
 */
export function MockupRenderer({ spec }: { spec: MockupSpec }) {
  const reduce = useReducedMotion();
  const mobile = spec.type === "app_mobile";
  const vars = {
    "--mk-primary": spec.palette.primary,
    "--mk-secondary": spec.palette.secondary,
    background: spec.palette.background,
    color: spec.palette.text,
  } as CSSProperties;

  const container = { hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.09 } } };
  const child = reduce
    ? { hidden: { opacity: 0 }, show: { opacity: 1 } }
    : { hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.35 } } };

  return (
    <figure className={`mockup ${mobile ? "phone" : "browser"}`} aria-label={`Maquette : ${TYPE_LABEL[spec.type]} pour ${spec.brandName}`}>
      <div className="mockup-chrome" aria-hidden="true">
        {mobile ? (
          <span className="mockup-notch" />
        ) : (
          <>
            <i /><i /><i />
            <span className="mockup-url">{slug(spec.brandName)}.ma</span>
          </>
        )}
      </div>
      <motion.div className="mockup-screen" style={vars} variants={container} initial="hidden" animate="show" key={JSON.stringify(spec)}>
        <motion.header className="mk-nav" variants={child}>
          <strong style={{ color: spec.palette.primary }}>{spec.brandName}</strong>
          <span>{spec.tagline}</span>
        </motion.header>
        {spec.sections.map((s, i) => (
          <motion.section key={i} variants={child}>
            <Section s={s} spec={spec} />
          </motion.section>
        ))}
      </motion.div>
      <figcaption className="small muted">
        {TYPE_LABEL[spec.type]} · ambiance « {spec.palette.mood} »
      </figcaption>
    </figure>
  );
}

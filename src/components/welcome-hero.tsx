"use client";

import { useThread } from "@openuidev/react-ui";
import dynamic from "next/dynamic";
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

import { GlobeFallback } from "@/components/hero-globe-fallback";
import { StarterPreview } from "@/components/starter-preview";
import { ArrowRightIcon } from "@/components/ui/icons";
import { VoteLink } from "@/components/vote-link";
import { useI18n } from "@/lib/i18n/context";
import { STARTERS } from "@/lib/starters";

// cobe touches WebGL, so it only ever loads in the browser, in its own chunk, after the hero paints.
const HeroGlobe = dynamic(() => import("@/components/hero-globe"), {
  ssr: false,
  loading: () => (
    <div className="prd-globe" data-ready>
      <GlobeFallback />
    </div>
  ),
});

const MAX_TILT_DEG = 5;

/**
 * Hover tilt: pointer position -> two CSS variables, written at most once per frame. Mouse only,
 * and never under prefers-reduced-motion (the CSS also ignores the variables there).
 */
function onTiltMove(e: ReactPointerEvent<HTMLButtonElement>) {
  if (e.pointerType !== "mouse") return;
  const el = e.currentTarget;
  const box = el.getBoundingClientRect();
  const x = (e.clientX - box.left) / box.width - 0.5;
  const y = (e.clientY - box.top) / box.height - 0.5;
  const pending = el.dataset.tiltFrame;
  if (pending) cancelAnimationFrame(Number(pending));
  el.dataset.tiltFrame = String(
    requestAnimationFrame(() => {
      el.style.setProperty("--tilt-x", `${(-y * MAX_TILT_DEG).toFixed(2)}deg`);
      el.style.setProperty("--tilt-y", `${(x * MAX_TILT_DEG).toFixed(2)}deg`);
      delete el.dataset.tiltFrame;
    }),
  );
}

function onTiltLeave(e: ReactPointerEvent<HTMLButtonElement>) {
  const el = e.currentTarget;
  const pending = el.dataset.tiltFrame;
  if (pending) cancelAnimationFrame(Number(pending));
  delete el.dataset.tiltFrame;
  el.style.removeProperty("--tilt-x");
  el.style.removeProperty("--tilt-y");
}

/**
 * Content for <AgentInterface.Welcome> (children mode); the library unmounts it once the thread has
 * messages, which also stops and destroys the globe and the card animations. Starter cards send their
 * prompt (in the chosen UI language) with the headless thread's processMessage (the same call the
 * built-in ConversationStarter makes). The text input is the thread Composer, pinned under the hero.
 */
export function WelcomeHero() {
  const processMessage = useThread((s) => s.processMessage);
  const isRunning = useThread((s) => s.isRunning);
  const { t } = useI18n();
  const bentoRef = useRef<HTMLUListElement>(null);

  // Pause the card animations while the bento is scrolled out of view.
  useEffect(() => {
    const el = bentoRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) delete el.dataset.paused;
      else el.dataset.paused = "";
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div className="prd-hero">
      <div className="prd-aurora" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>

      <div className="prd-hero__top">
        <div className="prd-hero__intro">
          <p className="prd-pill prd-enter">
            <span className="prd-pill__dot" aria-hidden="true" />
            {t.hero.pill}
          </p>
          <h1 className="prd-hero__title prd-serif prd-enter" style={{ ["--prd-enter-index" as string]: 1 }}>
            {t.hero.titleLead} <span className="prd-gradient-text">{t.hero.titleAccent}</span>
          </h1>
          <p className="prd-hero__lede prd-enter" style={{ ["--prd-enter-index" as string]: 2 }}>
            {t.hero.lede}
          </p>
        </div>

        <div className="prd-hero__globe prd-enter" style={{ ["--prd-enter-index" as string]: 2 }}>
          <HeroGlobe />
          <p className="prd-hero__globe-hint" aria-hidden="true">
            <span>↔</span> {t.hero.globeHint}
          </p>
        </div>
      </div>

      <ul className="prd-bento" aria-label={t.hero.startersLabel} ref={bentoRef}>
        {STARTERS.map(({ kind, Icon }, i) => {
          const { label, prompt } = t.starters[kind];
          return (
            <li
              key={kind}
              className={`prd-bento__cell prd-bento__cell--${kind} prd-enter`}
              style={{ ["--prd-enter-index" as string]: i + 3 }}
            >
              <button
                type="button"
                className={`prd-starter prd-starter--${kind}`}
                style={{ ["--prd-float-delay" as string]: `${-i * 1.7}s` }}
                disabled={isRunning}
                onPointerMove={onTiltMove}
                onPointerLeave={onTiltLeave}
                onClick={() => {
                  if (!isRunning) void processMessage({ role: "user", content: prompt });
                }}
              >
                <span className="prd-starter__ring" aria-hidden="true">
                  <span className="prd-starter__sweep" />
                </span>
                <span className="prd-starter__text">
                  <span className="prd-starter__head">
                    <span className="prd-starter__icon">
                      <Icon />
                    </span>
                    <span className="prd-starter__label">{label}</span>
                    <ArrowRightIcon className="prd-starter__arrow" />
                  </span>
                  <span className="prd-starter__prompt">{prompt}</span>
                </span>
                <StarterPreview kind={kind} />
              </button>
            </li>
          );
        })}
      </ul>

      <section className="prd-hero__monid prd-enter" style={{ ["--prd-enter-index" as string]: 7 }} aria-label={t.monid.heroTitle}>
        <p className="prd-hero__monid-title">
          <a href="https://monid.ai" target="_blank" rel="noopener noreferrer" className="prd-news__badge">
            {t.news.powered}
          </a>
          <strong>{t.monid.heroTitle}</strong>
        </p>
        <p className="prd-hero__monid-text">{t.monid.heroText}</p>
        <ul className="prd-hero__monid-chips" aria-hidden="true">
          <li>Google News</li>
          <li>YouTube</li>
          <li>Reddit</li>
          <li>X</li>
        </ul>
        <a
          className="prd-link"
          href="https://github.com/novitakomalasari09-glitch/where-science-happens#how-we-use-monid"
          target="_blank"
          rel="noopener noreferrer"
        >
          {t.monid.heroLink} →
        </a>
      </section>

      <p className="prd-hero__vote prd-enter" style={{ ["--prd-enter-index" as string]: 8 }}>
        <VoteLink variant="hero" />
      </p>

      <p className="prd-hero__credit prd-enter" style={{ ["--prd-enter-index" as string]: 8 }}>
        {t.hero.credit} · {t.hero.dataLabel}{" "}
        <a className="prd-link" href="https://openalex.org" target="_blank" rel="noopener noreferrer">
          OpenAlex
        </a>{" "}
        {t.hero.license}
      </p>
    </div>
  );
}

"use client";

import { useThread } from "@openuidev/react-ui";
import dynamic from "next/dynamic";

import { GlobeFallback } from "@/components/hero-globe-fallback";
import { ArrowRightIcon } from "@/components/ui/icons";
import { STARTERS } from "@/lib/starters";

export const CREDIT_TEXT = "Made by Novita Komalasari & team";

// cobe touches WebGL, so it only ever loads in the browser, in its own chunk, after the hero paints.
const HeroGlobe = dynamic(() => import("@/components/hero-globe"), {
  ssr: false,
  loading: () => (
    <div className="prd-globe" data-ready>
      <GlobeFallback />
    </div>
  ),
});

/**
 * Content for <AgentInterface.Welcome> (children mode); the library unmounts it once the thread has
 * messages, which also stops and destroys the globe. Starter cards send their prompt with the
 * headless thread's processMessage (the same call the built-in ConversationStarter makes). The text
 * input is the thread Composer (AgentInterface.Composer), pinned under the hero.
 */
export function WelcomeHero() {
  const processMessage = useThread((s) => s.processMessage);
  const isRunning = useThread((s) => s.isRunning);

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
            Generative UI · data terbuka OpenAlex
          </p>
          <h1 className="prd-hero__title prd-serif prd-enter" style={{ ["--prd-enter-index" as string]: 1 }}>
            Peta <span className="prd-gradient-text">Riset Dunia</span>
          </h1>
          <p className="prd-hero__lede prd-enter" style={{ ["--prd-enter-index" as string]: 2 }}>
            Tanyakan riset apa saja — jawabannya tampil sebagai peta dan grafik interaktif dari data OpenAlex.
          </p>
        </div>

        <div className="prd-hero__globe prd-enter" style={{ ["--prd-enter-index" as string]: 2 }}>
          <HeroGlobe />
          <p className="prd-hero__globe-hint" aria-hidden="true">
            <span>↔</span> Seret untuk memutar
          </p>
        </div>
      </div>

      <ul className="prd-bento" aria-label="Contoh pertanyaan">
        {STARTERS.map(({ kind, label, prompt, Icon }, i) => (
          <li
            key={kind}
            className={`prd-bento__cell prd-bento__cell--${kind} prd-enter`}
            style={{ ["--prd-enter-index" as string]: i + 3 }}
          >
            <button
              type="button"
              className={`prd-starter prd-starter--${kind}`}
              disabled={isRunning}
              onClick={() => {
                if (!isRunning) void processMessage({ role: "user", content: prompt });
              }}
            >
              <span className="prd-starter__head">
                <span className="prd-starter__icon">
                  <Icon />
                </span>
                <span className="prd-starter__label">{label}</span>
                <ArrowRightIcon className="prd-starter__arrow" />
              </span>
              <span className="prd-starter__prompt">{prompt}</span>
              {kind === "map" && <span className="prd-starter__art" aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>

      <p className="prd-hero__credit prd-enter" style={{ ["--prd-enter-index" as string]: 7 }}>
        {CREDIT_TEXT} · Data:{" "}
        <a className="prd-link" href="https://openalex.org" target="_blank" rel="noopener noreferrer">
          OpenAlex
        </a>{" "}
        (CC0)
      </p>
    </div>
  );
}

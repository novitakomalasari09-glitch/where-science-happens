"use client";

import { useEffect, type CSSProperties } from "react";

import { AppWordmark } from "@/components/app-wordmark";
import { HomeButton } from "@/components/home-button";
import { LanguageToggle } from "@/components/language-toggle";
import { ToolTimeline } from "@/components/tool-timeline";
import { VoteLink } from "@/components/vote-link";
import { WelcomeHero } from "@/components/welcome-hero";
import { intelligentLightTheme, openuiLightTheme } from "@/lib/design/tokens";
import { getUiLanguage, LanguageProvider, useI18n } from "@/lib/i18n/context";
import type { Lang } from "@/lib/i18n/languages";
import { library } from "@/lib/library";
import { DEFAULT_MODEL } from "@/lib/models";
import { APP_LOGO } from "@/lib/starters";
import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import {
  AgentInterface,
  type AgentInterfaceComponents,
  type ChatStorage,
  fetchLLM,
  useOpenuiCloudStorage,
  vercelAIAdapter,
  vercelAIMessageFormat,
} from "@openuidev/react-ui";

// Light only: the design is built for paper; there is no theme toggle.
const THEME = { mode: "light", lightTheme: openuiLightTheme } as const;

// Module scope so the objects stay stable across renders.
const COMPONENTS: AgentInterfaceComponents = { ToolCallTimeline: ToolTimeline };

// The model switcher is hidden; every request uses the default free Gateway model. The route
// still validates `model` (resolveRequestedModel), so sending it explicitly keeps that path.
// The route returns the AI SDK's native UIMessage stream, decoded with the SDK's own adapter.
// fetchLLM spreads `body` into every request, so the getter sends the UI language current at send
// time (a hint for the system prompt) without rebuilding the adapter when the language changes.
const llm = fetchLLM({
  url: "/api/chat",
  streamAdapter: vercelAIAdapter(),
  messageFormat: vercelAIMessageFormat,
  body: {
    model: DEFAULT_MODEL,
    get uiLanguage() {
      return getUiLanguage();
    },
  },
});

/**
 * Gateway mode keeps threads in OpenUI Cloud storage; direct mode (Nebius etc.) keeps them in memory.
 * The two are separate components because the storage hook can only be called in one of them.
 */
export default function CloudChat({ direct = false, initialLang }: { direct?: boolean; initialLang?: Lang }) {
  return <LanguageProvider initialLang={initialLang}>{direct ? <Chat /> : <GatewayChat />}</LanguageProvider>;
}

const TRANSLATED_ATTRS = ["aria-label", "placeholder", "title"] as const;

/**
 * OpenUI's chat chrome (New Chat, Threads, rename/delete dialogs…) has hard-coded English labels and
 * no locale prop. In Indonesian mode this swaps those exact strings (text and aria-label / placeholder /
 * title) for t.chrome entries, and puts the originals back when switching to English. Only exact,
 * whole-string matches outside our chart cards are touched, so answers and data are never altered.
 */
function useChromeTranslation(lang: Lang, dict: Record<string, string>) {
  useEffect(() => {
    if (lang === "en") return;
    const changedText: { node: Text; from: string; to: string }[] = [];
    const changedAttr: { el: Element; attr: string; from: string; to: string }[] = [];
    const skip = (el: Element | null) => !el || !!el.closest(".prd-card, .prd-hero, [contenteditable]");

    const pass = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const node = n as Text;
        const raw = node.nodeValue ?? "";
        const key = raw.trim();
        const to = key && Object.hasOwn(dict, key) ? dict[key] : undefined;
        if (!to || to === key || skip(node.parentElement)) continue;
        const next = raw.replace(key, to);
        changedText.push({ node, from: raw, to: next });
        node.nodeValue = next;
      }
      for (const attr of TRANSLATED_ATTRS) {
        document.body.querySelectorAll(`[${attr}]`).forEach((el) => {
          const v = el.getAttribute(attr) ?? "";
          const to = Object.hasOwn(dict, v) ? dict[v] : undefined;
          if (!to || to === v || skip(el)) return;
          changedAttr.push({ el, attr, from: v, to });
          el.setAttribute(attr, to);
        });
      }
    };

    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), pass()));
    };
    pass();
    const mo = new MutationObserver(schedule);
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...TRANSLATED_ATTRS] });
    return () => {
      mo.disconnect();
      cancelAnimationFrame(frame);
      for (const c of changedText) if (c.node.isConnected && c.node.nodeValue === c.to) c.node.nodeValue = c.from;
      for (const c of changedAttr) if (c.el.isConnected && c.el.getAttribute(c.attr) === c.to) c.el.setAttribute(c.attr, c.from);
    };
  }, [lang, dict]);
}

function GatewayChat() {
  const storage = useOpenuiCloudStorage({
    token: "/api/frontend-token",
    apiBaseUrl: "https://api.thesys.dev",
    features: { artifact: false },
  });
  return <Chat storage={storage} />;
}

function Chat({ storage }: { storage?: ChatStorage }) {
  const { t, lang } = useI18n();
  useChromeTranslation(lang, t.chrome);
  // The library's "working" loader label is replaced in CSS (chrome.css) with this string.
  const style = { "--prd-preparing-label": JSON.stringify(t.chat.preparing) } as CSSProperties;
  return (
    // The intelligent-ui provider themes the generated answers (Title, Text, Card, charts…);
    // AgentInterface's own provider themes the chat chrome. Both get the same tokens.
    <ThemeProvider mode="light" lightTheme={intelligentLightTheme}>
      <div className="prd-app" style={style}>
        <AgentInterface
          storage={storage}
          llm={llm}
          componentLibrary={library}
          components={COMPONENTS}
          logoUrl={APP_LOGO}
          agentName="Where Science Happens"
          theme={THEME}
        >
          <AgentInterface.SidebarHeader agentName={<AppWordmark />} />
          <AgentInterface.SidebarFooter>
            <span className="prd-credit">
              {t.hero.credit} · {t.hero.dataLabel}{" "}
              <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">
                OpenAlex
              </a>
            </span>
            <VoteLink variant="sidebar" />
          </AgentInterface.SidebarFooter>
          <AgentInterface.MobileHeader
            agentName={
              <span className="prd-mobile-title">
                <HomeButton />
                <AppWordmark compact />
              </span>
            }
            actions={
              <span className="prd-header-actions">
                <VoteLink />
                <LanguageToggle />
              </span>
            }
          />
          <AgentInterface.ThreadHeader
            showChatTitle
            start={
              <span className="prd-desktop-home">
                <HomeButton />
                <AppWordmark compact />
              </span>
            }
            end={
              <span className="prd-header-actions">
                <VoteLink />
                <LanguageToggle />
              </span>
            }
          />
          <AgentInterface.Welcome>
            <WelcomeHero />
          </AgentInterface.Welcome>
          <AgentInterface.Composer placeholder={t.chat.composerPlaceholder} starters={[]} />
        </AgentInterface>
      </div>
    </ThemeProvider>
  );
}

"use client";

import { AppWordmark } from "@/components/app-wordmark";
import { ToolTimeline } from "@/components/tool-timeline";
import { CREDIT_TEXT, WelcomeHero } from "@/components/welcome-hero";
import { intelligentLightTheme, openuiLightTheme } from "@/lib/design/tokens";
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

const COMPOSER_PLACEHOLDER = "Tanya tentang riset dunia…";

// Light only: the design is built for paper; there is no theme toggle.
const THEME = { mode: "light", lightTheme: openuiLightTheme } as const;

// Module scope so the objects stay stable across renders.
const COMPONENTS: AgentInterfaceComponents = { ToolCallTimeline: ToolTimeline };

// The model switcher is hidden; every request uses the default free Gateway model. The route
// still validates `model` (resolveRequestedModel), so sending it explicitly keeps that path.
// The route returns the AI SDK's native UIMessage stream, decoded with the SDK's own adapter.
const llm = fetchLLM({
  url: "/api/chat",
  streamAdapter: vercelAIAdapter(),
  messageFormat: vercelAIMessageFormat,
  body: { model: DEFAULT_MODEL },
});

/**
 * Gateway mode keeps threads in OpenUI Cloud storage; direct mode (Nebius etc.) keeps them in memory.
 * The two are separate components because the storage hook can only be called in one of them.
 */
export default function CloudChat({ direct = false }: { direct?: boolean }) {
  return direct ? <Chat /> : <GatewayChat />;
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
  return (
    // The intelligent-ui provider themes the generated answers (Title, Text, Card, charts…);
    // AgentInterface's own provider themes the chat chrome. Both get the same tokens.
    <ThemeProvider mode="light" lightTheme={intelligentLightTheme}>
      <div className="prd-app">
        <AgentInterface
          storage={storage}
          llm={llm}
          componentLibrary={library}
          components={COMPONENTS}
          logoUrl={APP_LOGO}
          agentName="Peta Riset Dunia"
          theme={THEME}
        >
          <AgentInterface.SidebarHeader agentName={<AppWordmark />} />
          <AgentInterface.SidebarFooter>
            <span className="prd-credit">
              {CREDIT_TEXT} · Data:{" "}
              <a href="https://openalex.org" target="_blank" rel="noopener noreferrer">
                OpenAlex
              </a>
            </span>
          </AgentInterface.SidebarFooter>
          <AgentInterface.MobileHeader agentName={<AppWordmark compact />} />
          <AgentInterface.ThreadHeader showChatTitle />
          <AgentInterface.Welcome>
            <WelcomeHero />
          </AgentInterface.Welcome>
          <AgentInterface.Composer placeholder={COMPOSER_PLACEHOLDER} starters={[]} />
        </AgentInterface>
      </div>
    </ThemeProvider>
  );
}

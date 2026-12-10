"use client";

import { AppWordmark } from "@/components/app-wordmark";
import { usePersistedModel } from "@/hooks/use-persisted-model";
import { MODEL_OPTIONS } from "@/lib/models";
import { library } from "@/lib/library";
import { APP_LOGO, STARTERS } from "@/lib/starters";
import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import {
  AgentInterface,
  type ChatStorage,
  fetchLLM,
  ModelSwitcher,
  useOpenuiCloudStorage,
  useThemeModePreference,
  vercelAIAdapter,
  vercelAIMessageFormat,
} from "@openuidev/react-ui";

const FOOTER_TEXT = "Made by Novita Komalasari & team";

/**
 * Gateway mode keeps threads in OpenUI Cloud storage; direct mode (Nebius etc.) keeps them in memory.
 * The two are separate components because the storage hook can only be called in one of them.
 */
export default function CloudChat({ direct = false }: { direct?: boolean }) {
  return direct ? <Chat direct /> : <GatewayChat />;
}

function GatewayChat() {
  const storage = useOpenuiCloudStorage({
    token: "/api/frontend-token",
    apiBaseUrl: "https://api.thesys.dev",
    features: { artifact: false },
  });
  return <Chat storage={storage} />;
}

function Chat({ storage, direct = false }: { storage?: ChatStorage; direct?: boolean }) {
  // Follows the system theme until the footer toggle is first used, then
  // remembers the choice.
  const { setPreference, mode } = useThemeModePreference();
  const [selectedModel, setSelectedModel] = usePersistedModel();
  // The route returns the AI SDK's native UIMessage stream, so the browser
  // decodes it with the SDK's own adapter and message format.
  const llm = fetchLLM({
    url: "/api/chat",
    streamAdapter: vercelAIAdapter(),
    messageFormat: vercelAIMessageFormat,
    body: { model: selectedModel },
  });

  const modelSwitcher = direct ? null : (
    <ModelSwitcher models={MODEL_OPTIONS} value={selectedModel} onValueChange={setSelectedModel} />
  );

  return (
    <ThemeProvider mode={mode}>
      <AgentInterface
        storage={storage}
        llm={llm}
        componentLibrary={library}
        logoUrl={APP_LOGO}
        theme={{ mode }}
        starters={STARTERS}
      >
        <AgentInterface.SidebarHeader agentName={<AppWordmark />} />
        <AgentInterface.SidebarFooter>
          <AgentInterface.ThemeModeToggle mode={mode} onModeChange={setPreference} />
          <span className="prd-credit">{FOOTER_TEXT}</span>
        </AgentInterface.SidebarFooter>
        <AgentInterface.MobileHeader
          agentName=""
          logo={modelSwitcher}
        />
        <AgentInterface.ThreadHeader
          showChatTitle={false}
          start={modelSwitcher}
        />
        <AgentInterface.Welcome
          image={{ url: APP_LOGO }}
          title="Peta Riset Dunia"
          description={`Tanyakan di negara mana sebuah topik paling banyak diteliti. Jawabannya berupa peta interaktif dari data OpenAlex. ${FOOTER_TEXT}`}
          starterVariant="card"
          glowAnimation
        />
      </AgentInterface>
    </ThemeProvider>
  );
}

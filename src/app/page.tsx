import "@openuidev/react-ui/styles/index.css";

import CloudChat from "@/components/cloud-chat";
import { llmMode } from "@/lib/env";
import { requestLang } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function Page() {
  const lang = await requestLang();
  // "direct" = OpenAI-compatible provider (e.g. Nebius); "gateway" = OpenUI Gateway free models.
  return <CloudChat direct={llmMode() === "direct"} initialLang={lang} />;
}

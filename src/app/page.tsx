import "@openuidev/react-ui/styles/index.css";

import CloudChat from "@/components/cloud-chat";
import { llmMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function Page() {
  // "direct" = OpenAI-compatible provider (e.g. Nebius); "gateway" = OpenUI Gateway free models.
  return <CloudChat direct={llmMode() === "direct"} />;
}

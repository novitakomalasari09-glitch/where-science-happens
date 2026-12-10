"use client";

import { ThemeProvider } from "@openuidev/intelligent-ui-library";
import { Renderer } from "@openuidev/react-lang";
import { useState } from "react";

import { intelligentLightTheme } from "@/lib/design/tokens";
import { library } from "@/lib/library";

/** Renders a hand-written OpenUI Lang program with the same library the chat uses. */
export function MapPreview({ program, error }: { program: string; error: string | null }) {
  const [lastAction, setLastAction] = useState<string | null>(null);

  return (
    <ThemeProvider mode="light" lightTheme={intelligentLightTheme}>
      <main className="prd-dev-preview">
        {error && <p style={{ color: "#b42318" }}>OpenAlex error: {error}</p>}
        <Renderer
          response={program}
          library={library}
          isStreaming={false}
          onAction={(event) => setLastAction(`${event.type}: ${event.humanFriendlyMessage}`)}
        />
        <details>
          <summary>OpenUI Lang program</summary>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{program}</pre>
        </details>
        {lastAction && (
          <p style={{ fontSize: 13 }} data-testid="last-action">
            Action (in chat this becomes a user message): <code>{lastAction}</code>
          </p>
        )}
      </main>
    </ThemeProvider>
  );
}

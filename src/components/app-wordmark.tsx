"use client";

// "Where Science Happens" wordmark: globe mark plus the name in the serif display face.
// Sidebar: keeps the library's agent-name class so it fades with the collapsing rail.
// `compact` (mobile header): smaller, without the sidebar class.
// The whole wordmark is a button back to the welcome screen (starts a new chat), so a conversation
// always has a visible way home, on desktop (sidebar header) and on phones (mobile header).
import { useThreadList } from "@openuidev/react-headless";

import { useI18n } from "@/lib/i18n/context";

function useHomeLabel() {
  const { lang } = useI18n();
  return lang === "id" ? "Where Science Happens: kembali ke halaman awal" : "Where Science Happens: back to the start page";
}

export function AppWordmark({ compact = false }: { compact?: boolean }) {
  const switchToNewThread = useThreadList((s) => s.switchToNewThread);
  const label = useHomeLabel();
  return (
    <button
      type="button"
      className={(compact ? "prd-wordmark prd-wordmark--compact" : "openui-agent-sidebar-header__agent-name prd-wordmark") + " prd-wordmark--home"}
      aria-label={label}
      title={label}
      onClick={() => switchToNewThread()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/globe.svg" alt="" width={compact ? 22 : 24} height={compact ? 22 : 24} />
      <span className="prd-serif">Where Science Happens</span>
    </button>
  );
}

"use client";

// Clear, labelled way back to the welcome screen (house icon + "Home" / "Beranda").
// Shown only while a conversation is open, in the header near the left, on phones and desktop.
import { House } from "lucide-react";
import { useThreadList } from "@openuidev/react-headless";
import { useThread } from "@openuidev/react-ui";

import { useI18n } from "@/lib/i18n/context";

export function HomeButton() {
  const switchToNewThread = useThreadList((s) => s.switchToNewThread);
  const inConversation = useThread((s) => s.messages.length > 0 || s.isLoadingMessages);
  const { lang } = useI18n();
  if (!inConversation) return null;
  const text = lang === "id" ? "Beranda" : "Home";
  const label = lang === "id" ? "Beranda: kembali ke menu utama" : "Home: back to the main menu";
  return (
    <button type="button" className="prd-home-button" aria-label={label} title={label} onClick={() => switchToNewThread()}>
      <House size={18} strokeWidth={2.2} aria-hidden="true" />
      <span className="prd-home-button__label">{text}</span>
    </button>
  );
}

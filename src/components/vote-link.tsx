"use client";

import { useI18n } from "@/lib/i18n/context";

export const VOTE_URL = "https://www.burnthechat.com/?project=d9e7a58b-6062-4d80-829d-dc7121d1317e";

/** Small "Vote for us" link to the Burn The Chat entry. Opens in a new tab. */
export function VoteLink({ variant = "header" }: { variant?: "header" | "hero" | "sidebar" }) {
  const { t } = useI18n();
  return (
    <a
      className={`prd-vote prd-vote--${variant}`}
      href={VOTE_URL}
      target="_blank"
      rel="noopener noreferrer"
      title={t.vote.title}
      aria-label={t.vote.title}
    >
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
        <path d="M12 4.5 20 14h-5v5.5H9V14H4z" fill="currentColor" />
      </svg>
      <span>{t.vote.label}</span>
    </a>
  );
}

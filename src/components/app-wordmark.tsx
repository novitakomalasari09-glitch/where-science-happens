// "Where Science Happens" wordmark: globe mark plus the name in the serif display face.
// Sidebar: keeps the library's agent-name class so it fades with the collapsing rail.
// `compact` (mobile header): smaller, without the sidebar class.
export function AppWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "prd-wordmark prd-wordmark--compact" : "openui-agent-sidebar-header__agent-name prd-wordmark"}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/globe.svg" alt="" width={compact ? 22 : 24} height={compact ? 22 : 24} />
      <span className="prd-serif">Where Science Happens</span>
    </div>
  );
}

// "Peta Riset Dunia" wordmark for the expanded sidebar: globe icon plus text.
export function AppWordmark() {
  return (
    <div className="openui-agent-sidebar-header__agent-name prd-wordmark">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/globe.svg" alt="" width={22} height={22} />
      <span>Peta Riset Dunia</span>
    </div>
  );
}

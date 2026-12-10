import { cookies, headers } from "next/headers";

import { isLang, langFromLocale, type Lang } from "./languages";

export const LANG_COOKIE = "prd-lang";

/** The UI language for this request: the saved choice (cookie), else the browser's Accept-Language. */
export async function requestLang(): Promise<Lang> {
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(saved)) return saved;
  const accept = (await headers()).get("accept-language") ?? "";
  return langFromLocale(accept.split(",")[0]?.split(";")[0]?.trim());
}

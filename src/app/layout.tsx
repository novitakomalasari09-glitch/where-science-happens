import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";

import { requestLang } from "@/lib/i18n/server";

// next/font downloads the fonts at build time and self-hosts them (no runtime CDN).
// Both are variable fonts; the CSS variables feed --prd-font-sans / --prd-font-serif in tokens.css.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-source-serif",
  display: "swap",
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "Where Science Happens · World Research Map",
  description:
    "Ask where, who leads and how research on any topic has changed: answers come as interactive maps and charts built from OpenAlex open data, plus live news, YouTube videos and Reddit + X discussion from the web via Monid. In English and Bahasa Indonesia.",
};

export const viewport: Viewport = {
  themeColor: "#f7f7fa",
  colorScheme: "light",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // Server-rendered in the saved / browser language; LanguageProvider keeps <html lang> in sync on the client.
    <html lang={await requestLang()} className={`${inter.variable} ${sourceSerif.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}

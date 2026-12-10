import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";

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
  title: "Peta Riset Dunia",
  description:
    "Peta Riset Dunia (World Research Map): tanyakan riset dunia, jawabannya berupa peta dan grafik interaktif dari data OpenAlex.",
};

export const viewport: Viewport = {
  themeColor: "#faf7f2",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${inter.variable} ${sourceSerif.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}

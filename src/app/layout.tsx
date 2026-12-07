import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { BrandProvider } from "@/components/ui";
import { QueryProvider } from "@/components/shell/QueryProvider";
import { ThemeProvider } from "@/components/shell/ThemeProvider";
import { getEnvBrand } from "@/lib/brand";
import { SIDEBAR_INIT_SCRIPT } from "@/lib/sidebar";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "../../design-system/tokens.css";
import "../../design-system/components/bundle.css";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});
const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  display: "swap",
  axes: ["opsz"],
});

const brand = getEnvBrand();

export const metadata: Metadata = {
  title: { default: brand.ownerName, template: `%s · ${brand.ownerName}` },
  description: "Personal dashboard",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#060f18" },
    { media: "(prefers-color-scheme: light)", color: "#f3f5f8" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${geist.variable} ${geistMono.variable} ${newsreader.variable}`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: `${THEME_INIT_SCRIPT};${SIDEBAR_INIT_SCRIPT}` }}
        />
      </head>
      <body>
        <BrandProvider
          ownerName={process.env.NEXT_PUBLIC_OWNER_NAME}
          productName={process.env.NEXT_PUBLIC_PRODUCT_NAME}
        >
          <QueryProvider>
            <ThemeProvider>{children}</ThemeProvider>
          </QueryProvider>
        </BrandProvider>
      </body>
    </html>
  );
}

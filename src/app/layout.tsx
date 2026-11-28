import type { Metadata } from "next";
import "material-symbols/outlined.css";
import { Providers } from "@/components/providers";
import { THEME_INIT_SCRIPT } from "@/components/shell/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: "VELES — ProcjenaLink",
  description:
    "Web3 and Zero-Knowledge platform for certified vehicle and vessel damage assessment",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700;800&family=Source+Code+Pro:wght@400;500&display=swap"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Icons&family=Material+Icons+Outlined&display=swap"
        />
      </head>
      <body className="min-h-screen bg-canvas text-body font-sans antialiased selection:bg-primary selection:text-on-primary">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VELES — ProcjenaLink",
  description: "Web3 platforma za certificirane procjenitelje šteta",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hr">
      <body className="antialiased">{children}</body>
    </html>
  );
}

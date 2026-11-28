import Link from "next/link";
import { VelesBrand } from "@/components/shell";

/** Placeholder — replaced by the Figma "Landing" frame (44:2111). */
export default function LandingPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-canvas p-8">
      <VelesBrand />
      <nav className="flex gap-4 type-body-xs">
        <Link href="/client">Klijent</Link>
        <Link href="/assessor">Procjenitelj</Link>
        <Link href="/admin">Super admin</Link>
      </nav>
    </main>
  );
}

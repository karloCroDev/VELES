import { VELES_PROJECT_NAME } from "@veles/shared";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 text-center">
      <h1 className="text-3xl font-bold tracking-tight">{VELES_PROJECT_NAME}</h1>
      <p className="mt-2 text-sm text-neutral-600">
        ProcjenaLink monorepo setup ready.
      </p>
    </main>
  );
}

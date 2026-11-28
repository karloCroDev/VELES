"use client";

import * as React from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Label,
  Textarea,
} from "@/components/ui";
import { Callout } from "@/components/domain";

/** Top Bar secondary action "Prijavi problem" on the report submission page. */
export function ReportProblemDialog({ jobId }: { jobId: string }) {
  const [open, setOpen] = React.useState(false);
  const [message, setMessage] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  const onSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 10) {
      setError("Opišite problem u barem 10 znakova, npr. vozilo nije na navedenoj lokaciji.");
      return;
    }
    setError(null);
    // TODO: backend — send the problem report to the Super Admin via a Server Action.
    await new Promise((r) => setTimeout(r, 600));
    setSent(true);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setSent(false);
          setMessage("");
          setError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary">Prijavi problem</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Prijavi problem · posao #{jobId}</DialogTitle>
          <DialogDescription>Super admin pregledava prijave i javlja se e-mailom.</DialogDescription>
        </DialogHeader>
        {sent ? (
          <Callout tone="success" title="Prijava problema je poslana">
            Rok za izvještaj ostaje isti dok super admin ne odluči drukčije.
          </Callout>
        ) : (
          <form onSubmit={onSend} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1">
              <Label htmlFor="problem" className="font-medium">
                Opis problema
              </Label>
              <Textarea
                id="problem"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                aria-invalid={Boolean(error) || undefined}
                aria-describedby="problem-helper"
                className={error ? "border-2 border-accent-red" : undefined}
              />
              <p id="problem-helper" className={error ? "type-caption-sm text-accent-red" : "type-caption-sm text-mute"}>
                {error ?? "Npr. klijent nije dostupan ili vozilo nije na navedenoj lokaciji."}
              </p>
            </div>
            <DialogFooter className="gap-2">
              <Button type="submit">Pošalji</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

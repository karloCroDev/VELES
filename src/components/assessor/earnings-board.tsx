"use client";

import * as React from "react";
import { Button, MaterialIcon } from "@/components/ui";
import { Callout, CategoryTile, FilterTab, FilterTabs, GroupTitle, StatTile, StatusBadge } from "@/components/domain";
import { EARNINGS_REPUTATION, PAYOUTS, type Payout } from "./data";
import { filterPayouts, formatMeurc, payoutStats, payoutsToCsv, splitPayout, type PayoutFilter } from "./logic";
import { SearchField, TxLink, downloadTextFile } from "./ui";

/** Top Bar secondary action "Preuzmi izvod (CSV)". */
export function DownloadStatementButton() {
  return (
    <Button
      variant="secondary"
      onClick={() => downloadTextFile("veles-zarada.csv", payoutsToCsv(PAYOUTS), "text/csv;charset=utf-8")}
    >
      <MaterialIcon name="download" size="sm" />
      Preuzmi izvod (CSV)
    </Button>
  );
}

function PayoutStatus({ payout }: { payout: Payout }) {
  if (payout.status === "ready") return <StatusBadge label="Spremno za isplatu" tone="attention" />;
  if (payout.status === "awaiting") return <StatusBadge label={`Čeka potvrdu · ${payout.awaitingHours} h`} tone="info" />;
  return <StatusBadge label="Isplaćeno" tone="success" />;
}

const COLS = "grid grid-cols-[240px_120px_70px_80px_110px_minmax(180px,1fr)_150px] items-center gap-3 px-6";

/** Figma "Procjenitelj – Zarada" (56:2548) content: filters, stats, payouts table, reputation. */
export function EarningsBoard() {
  const [payouts, setPayouts] = React.useState<Payout[]>(PAYOUTS);
  const [filter, setFilter] = React.useState<PayoutFilter>("all");
  const [query, setQuery] = React.useState("");
  const [releasing, setReleasing] = React.useState<string | null>(null);
  const [released, setReleased] = React.useState<string | null>(null);

  const stats = payoutStats(payouts);
  const rows = filterPayouts(payouts, filter, query);
  const ready = payouts.find((p) => p.status === "ready");

  const release = async (jobId: string) => {
    setReleasing(jobId);
    // TODO: on-chain — call JobEscrow.releaseAfterTimeout(jobId) via wagmi and verify the receipt
    // with a Server Action (viem) before marking the payout as paid.
    await new Promise((r) => setTimeout(r, 1500));
    setPayouts((list) =>
      list.map((p) => (p.jobId === jobId ? { ...p, status: "paid", txHash: "0x9d04…e5b1" } : p))
    );
    setReleasing(null);
    setReleased(jobId);
  };

  const counts = {
    all: payouts.length,
    pending: payouts.filter((p) => p.status !== "paid").length,
    paid: payouts.filter((p) => p.status === "paid").length,
  };

  return (
    <>
      <div className="flex w-full flex-col items-stretch gap-3 border-b border-hairline-soft pb-3 sm:flex-row sm:items-center sm:gap-1">
        <FilterTabs className="w-auto flex-1">
          <FilterTab label="Sve" count={counts.all} active={filter === "all"} onClick={() => setFilter("all")} />
          <FilterTab label="Na čekanju" count={counts.pending} active={filter === "pending"} onClick={() => setFilter("pending")} />
          <FilterTab label="Isplaćeno" count={counts.paid} active={filter === "paid"} onClick={() => setFilter("paid")} />
        </FilterTabs>
        <SearchField value={query} onChange={setQuery} placeholder="Pretraži isplate…" label="Pretraži isplate" />
      </div>

      <div aria-live="polite" className="w-full empty:hidden">
        {ready ? (
          <Callout tone="success" icon="check" title={`Posao #${ready.jobId} je spreman za isplatu`}>
            Prošlo je 72 h od predaje izvještaja i klijent nije otvorio spor. Pokrenite auto-isplatu i{" "}
            {formatMeurc(splitPayout(ready.grossMeurc).net)} stiže na vaš novčanik.
          </Callout>
        ) : released ? (
          <Callout tone="success" title={`Isplata za posao #${released} je poslana`}>
            Iznos je prebačen iz escrowa na vaš novčanik.
          </Callout>
        ) : null}
      </div>

      <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Isplaćeno ukupno" value={formatMeurc(stats.paidNet)} hint={`${stats.paidCount} posla · neto nakon naknade`} />
        <StatTile label="Na čekanju" value={formatMeurc(stats.pendingNet)} hint={`${stats.pendingCount} posla · u escrowu`} />
        <StatTile label="Naknada platforme" value={formatMeurc(stats.paidFee)} hint={`10 % od ${formatMeurc(stats.paidGross)} bruto`} />
        <StatTile label="Prosjek po poslu" value={formatMeurc(stats.averageNet)} hint={`Neto, ${stats.paidCount} isplaćena posla`} />
      </div>

      <GroupTitle title="Isplate" count={rows.length} />

      <div className="w-full overflow-x-auto rounded-md border border-hairline bg-surface-card">
        <div role="table" aria-label="Isplate" className="min-w-[1060px]">
          <div role="rowgroup">
            <div role="row" className={`${COLS} border-b border-hairline-soft bg-surface-soft py-2 type-caption-sm text-mute`}>
              <span role="columnheader">Posao</span>
              <span role="columnheader">Izvještaj predan</span>
              <span role="columnheader" className="text-right">Bruto</span>
              <span role="columnheader" className="text-right">Naknada</span>
              <span role="columnheader" className="text-right">Neto</span>
              <span role="columnheader">Status</span>
              <span role="columnheader" className="sr-only">Radnja</span>
            </div>
          </div>
          <div role="rowgroup">
            {rows.length === 0 ? (
              <p className="px-6 py-6 text-center type-body-xs text-mute">Nema isplata koje odgovaraju filtru.</p>
            ) : null}
            {rows.map((p) => {
              const { gross, fee, net } = splitPayout(p.grossMeurc);
              return (
                <div role="row" key={p.jobId} className={`${COLS} border-b border-hairline-soft py-3 last:border-b-0`}>
                  <div role="cell" className="flex min-w-0 items-center gap-3">
                    <CategoryTile icon={p.icon} />
                    <div className="flex min-w-0 flex-col whitespace-nowrap">
                      <span className="type-body-sm-strong text-ink">{p.title}</span>
                      <span className="type-caption-sm text-mute">
                        {p.location} · posao #{p.jobId}
                      </span>
                    </div>
                  </div>
                  <span role="cell" className="type-body-xs text-body">{p.reportSubmittedOn}</span>
                  <span role="cell" className="text-right type-body-xs text-body">{gross}</span>
                  <span role="cell" className="text-right type-body-xs text-mute">−{fee}</span>
                  <span role="cell" className="whitespace-nowrap text-right type-body-sm-strong text-ink">{formatMeurc(net)}</span>
                  <span role="cell">
                    <PayoutStatus payout={p} />
                  </span>
                  <span role="cell" className="flex justify-end">
                    {p.status === "ready" ? (
                      <Button onClick={() => release(p.jobId)} disabled={releasing === p.jobId}>
                        {releasing === p.jobId ? "Isplaćujem…" : "Pokreni isplatu"}
                      </Button>
                    ) : p.txHash ? (
                      <TxLink hash={p.txHash} />
                    ) : (
                      <span className="type-caption-sm text-mute" aria-label="Nema transakcije">—</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <GroupTitle title="Reputacija na lancu" />
      <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {EARNINGS_REPUTATION.map((r) => (
          <StatTile key={r.label} label={r.label} value={r.value} hint={r.hint} />
        ))}
      </div>
    </>
  );
}

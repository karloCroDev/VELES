import type { Metadata } from "next";
import Link from "next/link";
import { Button, MaterialIcon } from "@/components/ui";
import { CategoryTile, GroupTitle, PageHeader, StatusBadge, type StatusTone } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { CLIENT_ASSESSMENT_REPORTS, type AssessmentReportStatus } from "@/components/client/data";
import { TxLink } from "@/components/client/parts";

export const metadata: Metadata = { title: "Izvještaji · Veles" };

const REPORT_TONE: Record<AssessmentReportStatus, StatusTone> = {
  "Na čekanju": "attention",
  Završen: "success",
  "U sporu": "danger",
};

/** No Figma frame: built from the shared Client components (list of Assessment Reports). */
export default function ClientReportsPage() {
  const pending = CLIENT_ASSESSMENT_REPORTS.filter((r) => r.status === "Na čekanju");
  const rest = CLIENT_ASSESSMENT_REPORTS.filter((r) => r.status !== "Na čekanju");

  return (
    <>
      <TopBar breadcrumb={[{ label: "Klijent", href: "/client" }, { label: "Izvještaji" }]} />
      <PageContent className="gap-4 lg:gap-6">
        <PageHeader
          title="Izvještaji"
          description="Izvještaji procjenitelja za vaše poslove. PDF je šifriran na IPFS-u; ključ imate samo vi i super admin."
        />
        {[
          { title: "Čeka vašu potvrdu", items: pending },
          { title: "Arhiva", items: rest },
        ].map((group) =>
          group.items.length > 0 ? (
            <section key={group.title} aria-label={group.title} className="flex w-full flex-col gap-4">
              <GroupTitle title={group.title} count={group.items.length} />
              <ul className="flex w-full flex-col gap-3">
                {group.items.map((report) => (
                  <li
                    key={report.id}
                    className="flex w-full flex-wrap items-center gap-3 rounded-md border border-hairline bg-surface-card p-4 md:gap-4 md:p-6"
                  >
                    <CategoryTile icon={report.icon} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <p className="flex items-center gap-2 truncate type-body-sm-strong text-ink">
                        <MaterialIcon name="description" size="sm" />
                        {report.fileName}
                      </p>
                      <p className="type-caption-sm text-mute">
                        {report.categoryLabel} · posao #{report.jobId} · {report.assessorName} · {report.sizeLabel} ·
                        predano {report.submittedAt}
                      </p>
                    </div>
                    <StatusBadge label={report.status} tone={REPORT_TONE[report.status]} />
                    <TxLink hash={report.txHash} />
                    <Button asChild variant="secondary">
                      <Link href={`/client/jobs/${report.jobId}`}>
                        {report.status === "Na čekanju" ? "Pregledaj izvještaj" : "Pogledaj posao"}
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null
        )}
      </PageContent>
    </>
  );
}

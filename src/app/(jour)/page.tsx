import Link from "next/link";
import { followUpAction } from "@/app/actions";
import { TriageQueue } from "@/components/job-actions";
import { SubmitButton } from "@/components/submit-button";
import { EmptyState, JobCard, JobSummary, toJobRef } from "@/components/ui";
import { dueFollowUps } from "@/lib/apply/service";
import { db } from "@/lib/db/client";
import { dashboard } from "@/lib/db/jobs";
import { dateShort, dateTime, relativeDays, SOURCE_LABELS } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const [d, due] = await Promise.all([dashboard(db()), dueFollowUps(db())]);
  const errSources = d.sources.filter((s) => s.last_error_at && (!s.last_success_at || s.last_error_at >= s.last_success_at));
  const okCount = d.sources.length - errSources.length;

  return (
    <main className="mx-auto max-w-3xl space-y-7">
      <header>
        <p className="text-sm text-muted">{dateShort(new Date())}</p>
        <h1 className="text-2xl font-semibold">Aujourd&apos;hui</h1>
      </header>

      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Raccourcis">
        <Stat href="/offres?only=nouvelles" label="nouvelles (24 h)" value={d.counts.new_today} />
        <Stat href="/offres?minScore=70" label="à 70 et plus" value={d.counts.relevant_total} />
        <Stat href="#tri" label="à trier" value={d.counts.to_sort} />
        <Stat href="/freelance" label="missions freelance" value={d.counts.freelance} />
      </nav>

      {due.length > 0 && (
        <section aria-labelledby="relances-titre" className="space-y-2">
          <h2 id="relances-titre" className="text-lg font-semibold">
            Relances à faire ({due.length})
          </h2>
          {due.map((r) => (
            <div key={r.job_id} className="card flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <Link href={`/offres/${r.job_id}/candidature`} className="font-medium hover:underline">
                {r.title} — {r.company ?? "entreprise non précisée"}
              </Link>
              <form action={followUpAction} className="flex gap-2">
                <input type="hidden" name="id" value={r.job_id} />
                <input type="hidden" name="redirect" value="/" />
                <SubmitButton name="followup" value="relance_faite" className="btn">
                  Relance faite
                </SubmitButton>
                <SubmitButton name="followup" value="clore" className="btn">
                  Plus de relance
                </SubmitButton>
              </form>
            </div>
          ))}
        </section>
      )}

      <section aria-labelledby="top-titre" className="space-y-3">
        <h2 id="top-titre" className="text-lg font-semibold">
          Tes 3 priorités
        </h2>
        {d.top.length ? (
          d.top.map((job) => <JobCard key={job.id} job={job} />)
        ) : (
          <EmptyState title="Aucune offre à proposer pour l'instant">
            Les nouvelles offres arrivent à la prochaine synchro. Tu peux aussi parcourir{" "}
            <Link href="/offres" className="text-accent hover:underline">
              toutes les offres
            </Link>
            .
          </EmptyState>
        )}
      </section>

      {d.urgent.length > 0 && (
        <section aria-labelledby="urgent-titre" className="space-y-3">
          <h2 id="urgent-titre" className="text-lg font-semibold">
            À traiter vite (clôture sous 5 jours)
          </h2>
          {d.urgent.map((job) => (
            <JobCard key={job.id} job={job} showReason={false} />
          ))}
        </section>
      )}

      {d.top.length > 0 && <TriageQueue remaining={d.counts.to_sort} items={d.queue.map((job) => ({ job: toJobRef(job), card: <JobSummary job={job} /> }))} />}

      <footer className="text-sm text-text-2">
        <Link href="/diagnostic" className="inline-flex min-h-9 items-center gap-2 hover:underline">
          <span className={`h-2 w-2 rounded-full ${errSources.length || d.lastRun?.status === "echec" ? "bg-bad" : d.lastRun ? "bg-good" : "bg-muted"}`} aria-hidden />
          {d.lastRun ? `Synchro ${relativeDays(d.lastRun.started_at)}, ${dateTime(d.lastRun.started_at)}` : "Aucune synchro pour l'instant"} · {okCount} source{okCount > 1 ? "s" : ""} active{okCount > 1 ? "s" : ""}
          {errSources.length > 0 && <span className="text-bad">· en erreur : {errSources.map((s) => SOURCE_LABELS[s.source] ?? s.source).join(", ")}</span>}
        </Link>
      </footer>
    </main>
  );
}

function Stat({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <Link href={href} className="card flex items-baseline gap-2 p-3 hover:bg-surface-2">
      <span className="text-xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-text-2">{label}</span>
    </Link>
  );
}

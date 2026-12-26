import type { Metadata } from "next";
import Link from "next/link";
import { followUpAction } from "@/app/actions";
import { StatusSelect } from "@/components/job-actions";
import { SubmitButton } from "@/components/submit-button";
import { Chip, EmptyState } from "@/components/ui";
import { board, type BoardRow } from "@/lib/apply/service";
import { db } from "@/lib/db/client";
import { dateShort, isDue } from "@/lib/format";
import { STATUS_LABELS, type Status } from "@/lib/types";

export const metadata: Metadata = { title: "Candidatures" };
export const dynamic = "force-dynamic";

const COLUMNS: Status[] = ["a_etudier", "a_postuler", "candidature_envoyee", "relance_prevue", "entretien", "refus", "offre_recue"];

export default async function ApplicationsPage() {
  const rows = await board(db());
  const byStatus = new Map<string, BoardRow[]>();
  for (const r of rows) byStatus.set(r.status, [...(byStatus.get(r.status) ?? []), r]);
  // Seules les étapes occupées sont affichées : le tableau tient à l'écran.
  const columns = COLUMNS.filter((s) => byStatus.has(s));

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-semibold">Candidatures</h1>
      {rows.length === 0 && (
        <EmptyState title="Aucune candidature en cours">
          Sur une offre, clique sur « Préparer » : elle apparaîtra ici.{" "}
          <Link href="/offres" className="text-accent hover:underline">
            Voir les offres
          </Link>
        </EmptyState>
      )}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {columns.map((status) => {
          const items = byStatus.get(status)!;
          return (
            <section key={status} className="min-w-0 space-y-2" aria-labelledby={`col-${status}`}>
              <h2 id={`col-${status}`} className="flex items-baseline gap-2 font-semibold">
                {STATUS_LABELS[status]} <span className="text-sm font-normal text-muted">{items.length}</span>
              </h2>
              {items.map((r) => (
                <article key={r.job_id} className="card space-y-2 p-3 text-sm">
                  <div>
                    <Link href={r.has_pack ? `/offres/${r.job_id}/candidature` : `/offres/${r.job_id}`} className="font-medium hover:underline">
                      {r.title}
                    </Link>
                    <p className="text-text-2">{[r.company, r.city].filter(Boolean).join(" · ")}</p>
                    {r.contract === "FREELANCE" && <Chip tone="accent">Freelance</Chip>}
                    {r.applied_at && <p className="text-muted">Envoyée le {dateShort(r.applied_at)}</p>}
                    {r.next_action_at && (
                      <p className={isDue(r.next_action_at) ? "font-medium text-warn" : "text-muted"}>
                        {r.next_action} : {dateShort(r.next_action_at)}
                      </p>
                    )}
                  </div>
                  <StatusSelect id={r.job_id} status={r.status as Status} />
                  {r.next_action_at && (
                    <form action={followUpAction} className="flex gap-2">
                      <input type="hidden" name="id" value={r.job_id} />
                      <input type="hidden" name="redirect" value="/candidatures" />
                      <SubmitButton name="followup" value="relance_faite" className="btn flex-1 px-2">
                        Relance faite
                      </SubmitButton>
                      <SubmitButton name="followup" value="clore" className="btn flex-1 px-2">
                        Plus de relance
                      </SubmitButton>
                    </form>
                  )}
                </article>
              ))}
            </section>
          );
        })}
      </div>
    </main>
  );
}

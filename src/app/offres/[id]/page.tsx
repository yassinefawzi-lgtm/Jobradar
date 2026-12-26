import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { mutateJob } from "@/app/actions";
import { BackLink } from "@/components/back-link";
import { JobBar, MarkRead, NotesField, StatusSelect } from "@/components/job-actions";
import { SubmitButton } from "@/components/submit-button";
import { Chip, RecoChip, ScoreBadge, toJobRef } from "@/components/ui";
import { getApplication } from "@/lib/apply/service";
import { db } from "@/lib/db/client";
import { getJob, getJobEvents } from "@/lib/db/jobs";
import { contractLabel, dateShort, dateTime, locationLabel, relativeDays, REMOTE_LABELS, salaryLabel, salaryNetHint, SOURCE_LABELS } from "@/lib/format";
import { IGNORE_LABELS, STATUS_LABELS, type IgnoreReason, type Status } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const job = await getJob(db(), (await params).id);
  return { title: job?.title ?? "Offre" };
}

const WARNING_LABELS: Record<string, string> = {
  periode_deduite: "période (an/mois) déduite du montant",
  min_max_inverses: "minimum et maximum inversés dans l'annonce",
  treizieme_mois: "13e mois compté",
  brut_estime_depuis_net: "montant publié en net, brut estimé",
  montant_incoherent: "montant incohérent, ignoré",
  brut_suppose: "brut supposé (non précisé)",
};

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sql = db();
  const job = await getJob(sql, id);
  if (!job) notFound();
  const [events, app] = await Promise.all([getJobEvents(sql, job.id), getApplication(sql, job.id)]);
  const d = job.score_details;
  const main = job.sources[0];
  const here = `/offres/${job.id}`;
  const freelance = job.contract === "FREELANCE";

  return (
    <main className="mx-auto max-w-5xl space-y-4 pb-20 sm:pb-0">
      {!job.is_read && <MarkRead id={job.id} />}
      <BackLink />

      <header className="flex gap-4">
        <ScoreBadge score={job.score} size="lg" />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold leading-snug">{job.title}</h1>
          <p className="text-text-2">{job.company ?? "Entreprise non précisée"}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <RecoChip reco={d?.recommendation} />
            {d?.familyLabel && <Chip tone="accent">{d.familyLabel}</Chip>}
            {d && <Chip>Confiance {d.confidence}</Chip>}
            {job.availability === "expiree" && <Chip tone="bad">Expirée</Chip>}
            {job.availability === "inconnue" && <Chip tone="warn">Disponibilité inconnue</Chip>}
          </div>
        </div>
      </header>

      {d?.excluded && <p className="card border-bad p-3 text-sm text-bad">Écartée automatiquement : {d.excluded}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-4">
          <section className="card grid gap-x-4 gap-y-1.5 p-4 text-sm sm:grid-cols-2">
            <Info label="Lieu" value={locationLabel(job.city, job.zone, job.distance_km) + (job.distance_km !== null ? " (à vol d'oiseau)" : "")} />
            <Info label="Contrat" value={contractLabel(job.contract, job.contract_months)} />
            <Info label="Télétravail" value={REMOTE_LABELS[job.remote]} />
            <Info
              label={freelance ? "Tarif" : "Salaire"}
              value={
                <>
                  {freelance && !job.salary ? "Non communiqué" : salaryLabel(job.salary)}
                  {!freelance && salaryNetHint(job.salary) && <span className="block text-muted">{salaryNetHint(job.salary)}</span>}
                  {!freelance && job.salary?.warnings.length ? <span className="block text-muted">Note : {job.salary.warnings.map((w) => WARNING_LABELS[w] ?? w).join(", ")}</span> : null}
                </>
              }
            />
            <Info label="Publiée" value={job.published_at ? `${dateShort(job.published_at)} (${relativeDays(job.published_at)})` : `Date inconnue, vue ${relativeDays(job.first_seen_at)}`} />
            {job.valid_through && <Info label="Date limite" value={dateShort(job.valid_through)} />}
          </section>

          {d && (d.pros.length > 0 || d.cons.length > 0 || d.obstacles.length > 0) && (
            <section className="card grid gap-4 p-4 sm:grid-cols-2">
              <List title="Pour" items={d.pros} tone="good" />
              <List title="À surveiller" items={[...d.obstacles, ...d.cons]} tone="warn" />
            </section>
          )}

          <section className="card p-4">
            <h2 className="font-semibold">Description</h2>
            {job.description_partial && <p className="mt-1 text-sm text-warn">Extrait seulement : ouvre l&apos;annonce d&apos;origine pour le texte complet.</p>}
            <div className="mt-2 max-w-prose whitespace-pre-line text-sm leading-relaxed text-text-2">{job.description ?? "Description non fournie par l'e-mail d'alerte. Ouvre l'annonce d'origine pour la lire."}</div>
            {(!job.description || job.description_partial) && (
              <form action={mutateJob} className="mt-4 space-y-2 border-t border-border pt-4">
                <input type="hidden" name="id" value={job.id} />
                <input type="hidden" name="action" value="describe" />
                <input type="hidden" name="redirect" value={here} />
                <label htmlFor="annonce" className="block text-sm font-medium">
                  Coller l&apos;annonce complète
                </label>
                <p className="text-sm text-text-2">Le score, le CV et la lettre s&apos;appuieront sur le texte entier.</p>
                <textarea id="annonce" name="description" required minLength={200} maxLength={30000} rows={5} className="field" placeholder="Texte copié depuis l'annonce d'origine (200 caractères minimum)" />
                <SubmitButton className="btn" pendingLabel="Calcul…">Recalculer le score</SubmitButton>
              </form>
            )}
          </section>

          {d && (
            <details className="card p-4">
              <summary className="font-semibold">Détail du score et compétences</summary>
              <div className="mt-4 space-y-4">
                {d.subscores.map((s) => (
                  <div key={s.key}>
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-medium">
                        {s.label}
                        {s.neutral && <span className="ml-1 text-muted">(neutre)</span>}
                      </span>
                      <span className="tabular-nums text-text-2">
                        {s.points} / {s.max}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                      <div className="h-1.5 rounded-full bg-accent" style={{ width: `${s.max ? (s.points / s.max) * 100 : 0}%` }} />
                    </div>
                    <ul className="mt-1 list-disc pl-5 text-sm text-text-2">
                      {s.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <List title="Compétences que tu as (citées dans l'annonce)" items={d.ownedSkills.map((s) => s.label)} />
                <List title="Compétences demandées que tu ne revendiques pas" items={d.missingSkills} />
                <List title="Expériences transférables à mettre en avant" items={d.transferable} />
              </div>
            </details>
          )}

          <details className="card p-4">
            <summary className="font-semibold">Historique et signalement</summary>
            <ul className="mt-3 text-sm text-text-2">
              <li>Découverte le {dateTime(job.first_seen_at)}, vue en ligne pour la dernière fois le {dateTime(job.last_seen_at)}</li>
              <li>
                Disponibilité : {AVAILABILITY_LABELS[job.availability] ?? job.availability} (vérifiée {dateTime(job.availability_checked_at)})
              </li>
              {events.map((e, i) => (
                <li key={i}>
                  {dateTime(e.created_at)} : {eventLabel(e)}
                </li>
              ))}
            </ul>
            <form action={mutateJob} className="mt-3 flex gap-2">
              <input type="hidden" name="id" value={job.id} />
              <input type="hidden" name="action" value="report" />
              <input type="hidden" name="redirect" value={here} />
              <input name="message" required minLength={3} maxLength={1000} placeholder="Signaler une erreur (score, lieu…)" className="field" aria-label="Signaler une erreur" />
              <SubmitButton className="btn">Signaler</SubmitButton>
            </form>
          </details>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-18 lg:self-start">
          <JobBar key={String(new Date(job.updated_at).getTime())} job={toJobRef(job)} prepared={!!app} sourceLabel={main ? (SOURCE_LABELS[main.source] ?? main.source) : null} />
          <section className="card space-y-3 p-4">
            <h2 className="font-semibold">Suivi</h2>
            <StatusSelect id={job.id} status={job.status} />
            {job.status === "ignoree" && job.ignore_reason && <p className="text-sm text-text-2">Raison : {IGNORE_LABELS[job.ignore_reason as IgnoreReason] ?? job.ignore_reason}</p>}
            <NotesField id={job.id} notes={job.notes ?? ""} />
          </section>
          {job.sources.length > 1 && (
            <p className="px-1 text-sm text-text-2">
              Aussi sur{" "}
              {job.sources.slice(1).map((s, i) => (
                <span key={s.url}>
                  {i > 0 && ", "}
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
                    {SOURCE_LABELS[s.source] ?? s.source}
                  </a>
                </span>
              ))}
            </p>
          )}
        </aside>
      </div>
    </main>
  );
}

const AVAILABILITY_LABELS: Record<string, string> = { active: "en ligne", expiree: "expirée", inconnue: "inconnue" };

function eventLabel(e: { type: string; payload: Record<string, unknown> | null }): string {
  const p = e.payload ?? {};
  if (e.type === "statut") return `statut « ${STATUS_LABELS[p.status as Status] ?? p.status} »`;
  if (e.type === "ignoree") return `ignorée (${(IGNORE_LABELS[p.reason as IgnoreReason] ?? String(p.reason)).toLowerCase()})`;
  if (e.type === "favori") return p.value ? "ajoutée aux favoris" : "retirée des favoris";
  if (e.type === "erreur_signalee") return `erreur signalée : ${p.message}`;
  if (e.type === "annonce_collee") return "annonce complète collée, score recalculé";
  if (e.type === "relance") return "relance faite";
  const detail = Object.values(p).join(", ");
  return e.type.replace(/_/g, " ") + (detail ? ` : ${detail}` : "");
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <p>
      <span className="text-muted">{label} : </span>
      {value}
    </p>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone?: "good" | "warn" | "bad" }) {
  if (!items.length) return null;
  const color = tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : "text-text-2";
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className={`list-disc pl-5 text-sm ${color}`}>
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

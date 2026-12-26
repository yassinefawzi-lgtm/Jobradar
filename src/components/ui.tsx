import Link from "next/link";
import type { JobListRow } from "@/lib/db/jobs";
import { contractLabel, isRecent, locationLabel, relativeDays, REMOTE_LABELS, salaryLabel, scoreTone, SOURCE_LABELS } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/types";
import { JobItem, type JobRef } from "./job-actions";

export function ScoreBadge({ score, size = "md" }: { score: number | null; size?: "md" | "lg" }) {
  const tone = scoreTone(score);
  const cls =
    tone === "good" ? "bg-good-soft text-good" : tone === "warn" ? "bg-warn-soft text-warn" : "bg-surface-2 text-muted";
  const dim = size === "lg" ? "h-14 w-14 text-xl" : "h-11 w-11 text-base";
  return (
    <div className={`flex shrink-0 flex-col items-center justify-center rounded-xl font-semibold tabular-nums ${cls} ${dim}`} aria-label={`Score ${score ?? "non calculé"} sur 100`}>
      {score ?? "–"}
    </div>
  );
}

export function Chip({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "good" | "warn" | "bad" | "accent" }) {
  const cls = {
    default: "bg-surface-2 text-text-2",
    good: "bg-good-soft text-good",
    warn: "bg-warn-soft text-warn",
    bad: "bg-bad-soft text-bad",
    accent: "bg-accent-soft text-accent",
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

export function RecoChip({ reco }: { reco: string | undefined }) {
  if (!reco) return null;
  const tone = reco === "Postuler" ? "good" : reco === "À tenter" ? "accent" : reco === "À vérifier" ? "warn" : "default";
  return <Chip tone={tone}>{reco}</Chip>;
}

export function toJobRef(job: Pick<JobListRow, "id" | "title" | "status" | "is_favorite" | "updated_at" | "sources">): JobRef {
  return { id: job.id, title: job.title, status: job.status, isFavorite: job.is_favorite, updatedAt: new Date(job.updated_at).toISOString(), url: job.sources[0]?.url ?? null };
}

/** Contenu d'une carte : toute la zone ouvre l'offre. */
export function JobSummary({ job, showReason = true }: { job: JobListRow; showReason?: boolean }) {
  const d = job.score_details;
  const isNew = isRecent(job.first_seen_at);
  const facts = [locationLabel(job.city, job.zone, job.distance_km), contractLabel(job.contract, job.contract_months), job.remote !== "inconnu" && !(job.zone === "teletravail" && !job.city) && REMOTE_LABELS[job.remote]];
  return (
    <div className="relative flex gap-3 rounded-t-[14px] p-4 hover:bg-surface-2/50">
      <ScoreBadge score={job.score} />
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-semibold leading-snug">
          <Link href={`/offres/${job.id}`} className="after:absolute after:inset-0">
            {job.title}
          </Link>
        </h3>
        <p className="text-sm text-text-2">{job.company ?? "Entreprise non précisée"}</p>
        <p className="mt-1 text-sm text-text-2">{facts.filter(Boolean).join(" · ")}</p>
        <p className={`text-sm ${job.salary ? "font-medium" : "text-muted"}`}>{job.contract === "FREELANCE" && !job.salary ? "Tarif non communiqué" : job.salary ? salaryLabel(job.salary) : "Salaire non communiqué"}</p>
        {showReason && d && <p className="mt-1.5 text-sm text-text-2">{d.summary}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <RecoChip reco={d?.recommendation} />
          {isNew && <Chip tone="accent">Nouvelle</Chip>}
          {!job.is_read && !isNew && <Chip>Non lue</Chip>}
          {job.status !== "nouvelle" && <Chip>{STATUS_LABELS[job.status]}</Chip>}
          {job.availability === "expiree" && <Chip tone="bad">Expirée</Chip>}
          <span className="text-xs text-muted">
            {job.sources.map((s) => SOURCE_LABELS[s.source] ?? s.source).join(", ")} · {job.published_at ? `publiée ${relativeDays(job.published_at)}` : `vue ${relativeDays(job.first_seen_at)}`}
          </span>
        </div>
      </div>
    </div>
  );
}

export function JobCard({ job, showReason }: { job: JobListRow; showReason?: boolean }) {
  return (
    <JobItem job={toJobRef(job)}>
      <JobSummary job={job} showReason={showReason} />
    </JobItem>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="card p-6 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-text-2">{children}</div>}
    </div>
  );
}

/** Squelette de liste affiché dès le clic, pendant le chargement. */
export function ListSkeleton({ title, rows = 4 }: { title: string; rows?: number }) {
  return (
    <main className="mx-auto max-w-3xl space-y-4" aria-busy="true">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <div className="skeleton h-11" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-44" />
      ))}
    </main>
  );
}

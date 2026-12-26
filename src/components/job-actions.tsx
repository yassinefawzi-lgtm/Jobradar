"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { openPack, quickAction, type QuickInput } from "@/app/actions";
import { IGNORE_LABELS, IGNORE_REASONS, STATUS_LABELS, STATUSES, type IgnoreReason, type Status } from "@/lib/types";
import { useBackToList } from "./back-link";
import { SubmitButton } from "./submit-button";

export interface JobRef {
  id: string;
  title: string;
  status: Status;
  isFavorite: boolean;
  updatedAt: string;
  url: string | null;
}

type Decision = { kind: "ignoree" | "plus_tard"; label: string };

/**
 * Décisions prises depuis le chargement : une page restaurée par « retour » vient du cache du navigateur
 * et montrerait sinon des offres déjà traitées. Valable tant que la carte affichée est la même version.
 */
const decisions = new Map<string, { updatedAt: string; decision: Decision }>();
const favorites = new Map<string, { updatedAt: string; value: boolean }>();
const decisionFor = (job: JobRef) => {
  const d = decisions.get(job.id);
  return d?.updatedAt === job.updatedAt ? d.decision : null;
};

const inputFor = (id: string, d: Decision & { reason?: IgnoreReason }): QuickInput => (d.kind === "ignoree" ? { action: "ignore", id, reason: d.reason } : { action: "later", id });
const ignoreDecision = (reason: IgnoreReason) => ({ kind: "ignoree" as const, label: `Ignorée : ${IGNORE_LABELS[reason].toLowerCase()}`, reason });
const LATER: Decision = { kind: "plus_tard", label: "Mise de côté dans « Plus tard »" };

function Reasons({ onPick, onCancel }: { onPick: (r: IgnoreReason) => void; onCancel: () => void }) {
  return (
    <div className="space-y-2" role="group" aria-label="Pourquoi ignorer cette offre ?">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">Pourquoi ?</span>
        <button type="button" onClick={onCancel} className="min-h-9 px-2 text-muted hover:text-text">
          Annuler
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {IGNORE_REASONS.map((r) => (
          <button key={r} type="button" className="pill" onClick={() => onPick(r)}>
            {IGNORE_LABELS[r]}
          </button>
        ))}
      </div>
    </div>
  );
}

function PrepareForm({ id, className, label = "Préparer" }: { id: string; className?: string; label?: string }) {
  return (
    <form action={openPack} className={className}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="btn btn-primary w-full" pendingLabel="Préparation…">
        {label}
      </SubmitButton>
    </form>
  );
}

function FavoriteButton({ job }: { job: JobRef }) {
  const [value, setValue] = useState(() => {
    const f = favorites.get(job.id);
    return f?.updatedAt === job.updatedAt ? f.value : job.isFavorite;
  });
  const [, start] = useTransition();
  const set = (v: boolean) => {
    favorites.set(job.id, { updatedAt: job.updatedAt, value: v });
    setValue(v);
  };
  return (
    <button
      type="button"
      className={`btn w-11 px-0 text-base ${value ? "text-warn" : "text-text-2"}`}
      aria-pressed={value}
      aria-label={value ? "Retirer des favoris" : "Ajouter aux favoris"}
      title={value ? "Retirer des favoris" : "Ajouter aux favoris"}
      onClick={() => {
        const next = !value;
        set(next);
        start(async () => {
          const r = await quickAction({ action: "favorite", id: job.id, value: next }).catch(() => ({ ok: false }));
          if (!r.ok) set(!next);
        });
      }}
    >
      {value ? "★" : "☆"}
    </button>
  );
}

/** Offre déjà engagée : le bouton ouvre la candidature existante. */
const IN_PROGRESS: Status[] = ["a_postuler", "candidature_envoyee", "relance_prevue", "entretien", "refus", "offre_recue"];

const OFFLINE = { ok: false, error: "Non enregistré : connexion perdue. Réessaie." };

/** Carte de liste : la décision s'applique tout de suite et reste annulable sur place. */
export function JobItem({ job, children }: { job: JobRef; children: React.ReactNode }) {
  const [decision, setDecision] = useState<Decision | null>(() => decisionFor(job));
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();

  const apply = (d: Decision | null, input: QuickInput) => {
    const before = decision;
    const show = (v: Decision | null) => {
      if (v) decisions.set(job.id, { updatedAt: job.updatedAt, decision: v });
      else decisions.delete(job.id);
      setDecision(v);
    };
    show(d);
    setAsking(false);
    setError(undefined);
    start(async () => {
      const r = await quickAction(input).catch(() => OFFLINE);
      if (!r.ok) {
        show(before);
        setError(r.error);
      }
    });
  };

  if (decision)
    return (
      <div className="card flex items-center justify-between gap-3 px-4 py-1.5 text-sm" role="status">
        <p className="min-w-0 text-text-2">
          <span className="block truncate">{job.title}</span>
          <span className="text-muted">{decision.label}</span>
        </p>
        <button type="button" className="min-h-11 px-2 font-medium text-accent hover:underline" onClick={() => apply(null, { action: "status", id: job.id, status: job.status })}>
          Annuler
        </button>
      </div>
    );

  return (
    <article className="card">
      {children}
      <div className="border-t border-line px-3 py-2.5">
        {asking ? (
          <Reasons onCancel={() => setAsking(false)} onPick={(r) => { const d = ignoreDecision(r); apply(d, inputFor(job.id, d)); }} />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <PrepareForm id={job.id} className="min-w-28 flex-1 sm:flex-none" label={IN_PROGRESS.includes(job.status) ? "Candidature" : "Préparer"} />
            {job.status !== "ignoree" && (
              <button type="button" className="btn flex-1 sm:flex-none" onClick={() => setAsking(true)}>
                Ignorer
              </button>
            )}
            {job.status === "nouvelle" && (
              <button type="button" className="btn hidden sm:inline-flex" onClick={() => apply(LATER, inputFor(job.id, LATER))}>
                Plus tard
              </button>
            )}
            <span className="flex gap-2 sm:ml-auto">
              <FavoriteButton job={job} />
              {job.url && (
                <a href={job.url} target="_blank" rel="noopener noreferrer" className="btn w-11 px-0" aria-label="Ouvrir l'annonce d'origine" title="Ouvrir l'annonce d'origine">
                  ↗
                </a>
              )}
            </span>
          </div>
        )}
        {error && <p className="mt-2 text-sm text-bad" role="alert">{error}</p>}
      </div>
    </article>
  );
}

/** File de tri : plusieurs offres sont chargées d'avance, la suivante s'affiche sans attendre. */
export function TriageQueue({ items, remaining }: { items: { job: JobRef; card: React.ReactNode }[]; remaining: number }) {
  const router = useRouter();
  const [done, setDone] = useState<Set<string>>(() => new Set(items.filter((i) => decisionFor(i.job)).map((i) => i.job.id)));
  const [last, setLast] = useState<{ job: JobRef; label: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  const [refreshing, startRefresh] = useTransition();

  const open = items.filter((i) => !done.has(i.job.id));
  const current = open[0];
  const left = remaining - (items.length - open.length);

  const mark = (id: string, handled: boolean) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (handled) next.add(id);
      else next.delete(id);
      return next;
    });

  const decide = (job: JobRef, d: Decision & { reason?: IgnoreReason }) => {
    decisions.set(job.id, { updatedAt: job.updatedAt, decision: d });
    mark(job.id, true);
    setLast({ job, label: d.label });
    setAsking(false);
    setError(undefined);
    start(async () => {
      const r = await quickAction(inputFor(job.id, d)).catch(() => OFFLINE);
      if (!r.ok) {
        decisions.delete(job.id);
        mark(job.id, false);
        setLast(null);
        setError(r.error);
      } else if (open.length <= 1 && left > 1) startRefresh(() => router.refresh());
    });
  };
  const undo = () => {
    if (!last) return;
    const { job } = last;
    setLast(null);
    start(async () => {
      const r = await quickAction({ action: "status", id: job.id, status: job.status }).catch(() => OFFLINE);
      if (!r.ok) return setError(r.error);
      decisions.delete(job.id);
      mark(job.id, false);
      // Offre d'une série précédente : elle n'est plus dans la file affichée.
      if (!items.some((i) => i.job.id === job.id)) startRefresh(() => router.refresh());
    });
  };

  return (
    <section id="tri" aria-labelledby="tri-titre" className="scroll-mt-20 space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 id="tri-titre" className="text-lg font-semibold">
          Trier les autres
        </h2>
        <span className="text-sm text-muted" aria-live="polite">
          {left > 0 ? `${left} en attente` : ""}
        </span>
      </div>
      {last && (
        <p className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-4 py-1 text-sm" role="status">
          <span className="min-w-0 truncate text-text-2">
            {last.label} · {last.job.title}
          </span>
          <button type="button" onClick={undo} className="min-h-9 shrink-0 font-medium text-accent hover:underline">
            Annuler
          </button>
        </p>
      )}
      {error && <p className="text-sm text-bad" role="alert">{error}</p>}
      {current ? (
        <article className="card" key={current.job.id}>
          {current.card}
          <div className="border-t border-line p-3">
            {asking ? (
              <Reasons onCancel={() => setAsking(false)} onPick={(r) => decide(current.job, ignoreDecision(r))} />
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button type="button" className="btn" onClick={() => setAsking(true)}>
                  Ignorer
                </button>
                <button type="button" className="btn" onClick={() => decide(current.job, LATER)}>
                  Plus tard
                </button>
                <PrepareForm id={current.job.id} />
              </div>
            )}
          </div>
        </article>
      ) : refreshing || left > 0 ? (
        <div className="skeleton h-48" aria-label="Chargement de la suite" />
      ) : (
        <div className="card p-6 text-center">
          <p className="font-medium">Tout est trié.</p>
          <p className="mt-1 text-sm text-text-2">Les offres mises de côté sont dans Offres, vue « Plus tard ».</p>
        </div>
      )}
    </section>
  );
}

/** Actions de la page d'une offre : barre fixe en bas sur téléphone, bloc latéral sur ordinateur. */
export function JobBar({ job, prepared, sourceLabel }: { job: JobRef; prepared: boolean; sourceLabel: string | null }) {
  const back = useBackToList();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const leave = (input: QuickInput) =>
    start(async () => {
      setAsking(false);
      const r = await quickAction(input, true).catch(() => OFFLINE);
      if (r.ok) back();
      else setError(r.error);
    });
  return (
    <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 space-y-2 border-t border-line bg-surface p-3 max-sm:!m-0 sm:static sm:rounded-[14px] sm:border" aria-busy={pending}>
      {asking ? (
        <Reasons onCancel={() => setAsking(false)} onPick={(r) => leave({ action: "ignore", id: job.id, reason: r })} />
      ) : (
        <div className="flex gap-2 sm:flex-wrap">
          <PrepareForm id={job.id} className="flex-1 sm:basis-full" label={prepared ? "Ouvrir ma candidature" : "Préparer"} />
          {job.url && (
            <a href={job.url} target="_blank" rel="noopener noreferrer" className="btn w-11 px-0 sm:w-auto sm:flex-1 sm:px-3" aria-label={`Ouvrir l'annonce${sourceLabel ? ` sur ${sourceLabel}` : ""}`}>
              <span className="hidden sm:inline">{sourceLabel ?? "Annonce"}</span> ↗
            </a>
          )}
          <FavoriteButton job={job} />
          {job.status === "nouvelle" && (
            <button type="button" className="btn hidden sm:inline-flex sm:flex-1" disabled={pending} onClick={() => leave(inputFor(job.id, LATER))}>
              Plus tard
            </button>
          )}
          {job.status !== "ignoree" && (
            <button type="button" className="btn px-3 sm:flex-1" disabled={pending} onClick={() => setAsking(true)}>
              Ignorer
            </button>
          )}
        </div>
      )}
      {error && <p className="text-sm text-bad" role="alert">{error}</p>}
    </div>
  );
}

/** Marque l'offre lue une fois la page réellement affichée (pas lors d'un préchargement). */
export function MarkRead({ id }: { id: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    quickAction({ action: "read", id, value: true }).catch(() => {});
  }, [id]);
  return null;
}

export function StatusSelect({ id, status, className = "field" }: { id: string; status: Status; className?: string }) {
  const [value, setValue] = useState(status);
  const [seen, setSeen] = useState(status);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  if (seen !== status) {
    setSeen(status);
    setValue(status);
  }
  return (
    <>
      <select
        className={className}
        aria-label="Statut"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as Status;
          setValue(next);
          setError(false);
          start(async () => {
            const r = await quickAction({ action: "status", id, status: next }, true).catch(() => OFFLINE);
            if (!r.ok) {
              setValue(status);
              setError(true);
            }
          });
        }}
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-bad" role="alert">Non enregistré. Réessaie.</p>}
    </>
  );
}

/** Notes enregistrées automatiquement après une pause de frappe ou en quittant le champ. */
export function NotesField({ id, notes }: { id: string; notes: string }) {
  const [state, setState] = useState<"" | "en cours" | "ok" | "erreur">("");
  const saved = useRef(notes);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const save = async (value: string) => {
    clearTimeout(timer.current);
    if (value === saved.current) return;
    setState("en cours");
    const r = await quickAction({ action: "notes", id, notes: value }).catch(() => OFFLINE);
    if (r.ok) saved.current = value;
    setState(r.ok ? "ok" : "erreur");
  };
  return (
    <div>
      <label htmlFor="notes" className="flex justify-between text-sm">
        Notes
        <span className={state === "erreur" ? "text-bad" : "text-muted"} aria-live="polite">
          {state === "en cours" ? "Enregistrement…" : state === "ok" ? "Enregistré" : state === "erreur" ? "Non enregistré, réessaie" : ""}
        </span>
      </label>
      <textarea
        id="notes"
        defaultValue={notes}
        rows={3}
        maxLength={5000}
        className="field mt-1"
        placeholder="Contact, impressions, points à vérifier…"
        onChange={(e) => {
          const { value } = e.target;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => save(value), 900);
        }}
        onBlur={(e) => save(e.target.value)}
      />
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { JobFilters } from "@/lib/db/jobs";
import { SOURCE_LABELS } from "@/lib/format";
import { FAMILIES } from "@/lib/scoring/families";
import { STATUS_LABELS, STATUSES } from "@/lib/types";

type Filters = Omit<JobFilters, "track">;
type Key = keyof Filters;
type Options = [string, string][];

const VIEWS: { label: string; only?: Filters["only"]; status?: Filters["status"]; hint?: string }[] = [
  { label: "Toutes" },
  { label: "Nouvelles", only: "nouvelles", hint: "Découvertes dans les dernières 24 heures" },
  { label: "Non lues", only: "non_lues" },
  { label: "Favoris", only: "favoris" },
  { label: "Plus tard", status: "plus_tard" },
  { label: "Ignorées", status: "ignoree", hint: "Celles que tu as ignorées" },
  { label: "Écartées", only: "ecartees", hint: "Écartées automatiquement par tes critères" },
  { label: "Expirées", only: "expirees" },
];

const PANEL: { key: Key; label: string; options: Options; salariedOnly?: boolean }[] = [
  { key: "minScore", label: "Score", options: [["", "Tous"], ["55", "55 et plus"], ["70", "70 et plus"], ["85", "85 et plus"]] },
  { key: "days", label: "Publication", options: [["", "Toutes dates"], ["1", "24 heures"], ["3", "3 jours"], ["7", "7 jours"], ["30", "30 jours"]] },
  { key: "zone", label: "Zone", salariedOnly: true, options: [["", "Toutes"], ["rouen", "Rouen"], ["caen", "Caen"], ["paris", "Paris (hybride)"], ["teletravail", "Télétravail complet"], ["inconnue", "Lieu inconnu"]] },
  { key: "contract", label: "Contrat", salariedOnly: true, options: [["", "Tous"], ["CDI", "CDI"], ["CDD", "CDD"], ["AUTRE", "Autre ou non précisé"]] },
  { key: "remote", label: "Télétravail", options: [["", "Tous"], ["total", "100 %"], ["hybride", "Partiel"], ["aucun", "Aucun"]] },
  { key: "minSalary", label: "Salaire brut par an", salariedOnly: true, options: [["", "Tous"], ["31000", "31 k€ et plus"], ["35000", "35 k€ et plus"], ["40000", "40 k€ et plus"]] },
  { key: "family", label: "Métier", options: [["", "Tous"], ...Object.entries(FAMILIES)] },
  { key: "status", label: "Statut", options: [["", "Tous sauf ignorées"], ...STATUSES.map((s) => [s, STATUS_LABELS[s]] as [string, string])] },
];

const query = (f: Filters, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
};

/** Barre de filtres et liste : chaque choix s'applique immédiatement, la liste reste visible pendant le chargement. */
export function OffersView({
  basePath,
  freelance = false,
  filters,
  sources,
  total,
  shown,
  pageSize,
  children,
}: {
  basePath: string;
  freelance?: boolean;
  filters: Filters;
  sources: { source: string; n: number }[];
  total: number;
  shown: number;
  pageSize: number;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setOptimistic] = useOptimistic(filters);
  const [open, setOpen] = useState(false);

  const go = (patch: Partial<Record<Key, string | undefined>>) =>
    start(() => {
      const next = { ...f, ...patch } as Filters;
      setOptimistic(next);
      router.replace(basePath + query(next), { scroll: false });
    });

  const panel = PANEL.filter((p) => !freelance || !p.salariedOnly);
  const view = VIEWS.find((v) => (v.only ?? "toutes") === (f.only ?? "toutes") && v.status === f.status);
  const activeCount = panel.filter((p) => f[p.key] !== undefined && !(p.key === "status" && view)).length + (f.skill ? 1 : 0);
  const anyFilter = activeCount > 0 || !!f.q || !!f.source || view !== VIEWS[0];

  return (
    <div className="space-y-3">
      <div className="scroll-row" role="group" aria-label="Vue">
        {VIEWS.map((v) => (
          <button key={v.label} type="button" className="pill" title={v.hint} aria-pressed={v === view} onClick={() => go({ only: v.only, status: v.status })}>
            {v.label}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <SearchField value={filters.q ?? ""} onSearch={(q) => go({ q: q || undefined })} />
        <button type="button" className="btn shrink-0" aria-expanded={open} aria-controls="filtres" onClick={() => setOpen(!open)}>
          Filtres{activeCount > 0 && <span className="rounded-full bg-accent px-1.5 text-xs text-accent-ink">{activeCount}</span>}
        </button>
      </div>

      {open && (
        <div id="filtres" className="card grid grid-cols-2 gap-3 p-3 sm:grid-cols-4">
          {panel.map((p) => (
            <label key={p.key} className="text-xs text-text-2">
              {p.label}
              <select className="field mt-1 text-text" value={f[p.key]?.toString() ?? ""} onChange={(e) => go({ [p.key]: e.target.value || undefined })}>
                {p.options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}

      {sources.length > 0 && (
        <div className="scroll-row" role="group" aria-label="Source">
          <button type="button" className="pill" aria-pressed={!f.source} onClick={() => go({ source: undefined })}>
            Toutes les sources
          </button>
          {sources.map((s) => (
            <button key={s.source} type="button" className="pill" aria-pressed={f.source === s.source} onClick={() => go({ source: f.source === s.source ? undefined : s.source })}>
              {SOURCE_LABELS[s.source] ?? s.source} <span className="tabular-nums text-muted">{s.n}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 text-sm text-text-2">
        <p aria-live="polite">
          {total} {freelance ? "mission" : "offre"}
          {total > 1 && "s"}
          {anyFilter && (
            <button
              type="button"
              className="ml-3 min-h-9 text-accent hover:underline"
              onClick={() => start(() => { setOptimistic({ sort: f.sort }); router.replace(basePath + query({ sort: f.sort }), { scroll: false }); })}
            >
              Tout effacer
            </button>
          )}
        </p>
        <div className="flex items-center gap-3">
          <a href={`/api/export${query(f, freelance ? { track: "freelance" } : {})}`} className="hidden text-accent hover:underline sm:inline">
            Exporter en CSV
          </a>
          <label>
            <span className="sr-only">Trier par</span>
            <select className="min-h-9 rounded-lg bg-transparent text-text" value={f.sort ?? "score"} onChange={(e) => go({ sort: e.target.value === "score" ? undefined : e.target.value })}>
              <option value="score">Meilleur score</option>
              <option value="date">Plus récentes</option>
              <option value="decouverte">Dernières découvertes</option>
              {!freelance && <option value="salaire">Salaire publié</option>}
            </select>
          </label>
        </div>
      </div>

      <div className={`space-y-3 transition-opacity ${pending ? "opacity-50" : ""}`} aria-busy={pending}>
        {children}
        {shown < total && (
          <button
            type="button"
            className="btn w-full"
            disabled={pending}
            onClick={() => start(() => router.replace(basePath + query(f, { n: String(shown + pageSize) }), { scroll: false }))}
          >
            {pending ? "Chargement…" : `Afficher plus (${total - shown} restantes)`}
          </button>
        )}
      </div>
    </div>
  );
}

function SearchField({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(value);
  // Dernière valeur envoyée : distingue notre propre recherche d'un changement venu d'ailleurs (« Tout effacer », menu).
  const [sent, setSent] = useState(value);
  const [seen, setSeen] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (seen !== value) {
    setSeen(value);
    if (value !== sent) {
      setText(value);
      setSent(value);
    }
  }
  const submit = (q: string) => {
    clearTimeout(timer.current);
    if (q === sent) return;
    setSent(q);
    onSearch(q);
  };
  return (
    <form
      role="search"
      className="min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        submit(text.trim());
      }}
    >
      <input
        type="search"
        value={text}
        maxLength={100}
        placeholder="Titre, entreprise, mot-clé"
        aria-label="Rechercher"
        className="field"
        onChange={(e) => {
          const { value: v } = e.target;
          setText(v);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => submit(v.trim()), 350);
        }}
      />
    </form>
  );
}

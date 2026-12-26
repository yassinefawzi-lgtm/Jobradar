"use client";

import { useEffect, useState } from "react";
import { savePack } from "@/app/actions";
import { SubmitButton } from "./submit-button";

export interface PackTab {
  id: string;
  label: string;
  /** Nombre de phrases à corriger dans cet onglet. */
  problems: number;
  content: React.ReactNode;
}

/**
 * Relecture en onglets. Tous les champs restent dans la page : enregistrer envoie tout le pack.
 * Tant que des modifications ne sont pas enregistrées, téléchargements et envoi sont suspendus,
 * sinon les PDF ne contiendraient pas le texte affiché.
 */
export function PackEditor({ id, tabs, send, side }: { id: string; tabs: PackTab[]; send: React.ReactNode; side: React.ReactNode }) {
  const [tab, setTab] = useState(() => (tabs.find((t) => t.problems > 0) ?? tabs[0]).id);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!link || link.getAttribute("target") === "_blank" || link.hasAttribute("download") || e.ctrlKey || e.metaKey) return;
      if (!window.confirm("Tes modifications ne sont pas enregistrées. Quitter quand même ?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [dirty]);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <form action={savePack} onChange={() => setDirty(true)} onSubmit={() => setDirty(false)} className="min-w-0 space-y-3">
        <input type="hidden" name="id" value={id} />
        <h2 className="text-lg font-semibold">1. Relire</h2>
        <div className="scroll-row" role="tablist" aria-label="Documents">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" id={`onglet-${t.id}`} aria-controls={`panneau-${t.id}`} aria-selected={t.id === tab} className="pill" onClick={() => setTab(t.id)}>
              {t.label}
              {t.problems > 0 && <span className="rounded-full bg-bad-soft px-1.5 text-xs font-semibold text-bad" aria-label={`${t.problems} à corriger`}>{t.problems}</span>}
            </button>
          ))}
        </div>
        {tabs.map((t) => (
          <section key={t.id} role="tabpanel" id={`panneau-${t.id}`} aria-labelledby={`onglet-${t.id}`} hidden={t.id !== tab} className="card space-y-3 p-4">
            {t.content}
          </section>
        ))}
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 sm:bottom-4">
          <SubmitButton className={`btn w-full shadow-lg ${dirty ? "btn-primary" : ""}`} pendingLabel="Enregistrement…">
            {dirty ? "Enregistrer mes modifications" : "Enregistrer et revérifier"}
          </SubmitButton>
        </div>
      </form>
      <aside className="min-w-0 space-y-4">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">2. Envoyer</h2>
          {dirty && <p className="text-sm text-warn" role="status">Enregistre d&apos;abord tes modifications : les PDF reprennent la dernière version enregistrée.</p>}
          <div className={dirty ? "opacity-50" : ""} inert={dirty}>
            {send}
          </div>
        </section>
        {side}
      </aside>
    </div>
  );
}

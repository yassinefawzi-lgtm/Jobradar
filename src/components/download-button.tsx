"use client";

import { useState } from "react";

/** iPhone et iPad (qui se présente comme un Mac tactile) : l'app installée n'a ni onglet ni barre de téléchargement. */
function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/**
 * Télécharge un PDF. Sur iPhone, ouvre la feuille de partage (Enregistrer dans Fichiers, Mail…) ;
 * ailleurs, enregistre le fichier directement.
 */
export function DownloadButton({ href, label, className = "btn btn-primary" }: { href: string; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [message, setMessage] = useState("");
  /** PDF prêt, en attente d'un second appui : iOS refuse le partage si le premier appui est trop ancien. */
  const [ready, setReady] = useState<File | null>(null);

  async function share(file: File) {
    try {
      await navigator.share({ files: [file] });
      setReady(null);
    } catch (err) {
      setReady(err instanceof DOMException && err.name === "AbortError" ? null : file);
    }
  }

  async function run() {
    if (ready) return share(ready);
    setState("loading");
    setMessage("");
    try {
      const res = await fetch(href);
      if (!res.ok || !res.headers.get("Content-Type")?.includes("pdf")) {
        throw new Error(res.status === 409 ? await res.text() : "Le PDF n'a pas pu être créé. Recharge la page et réessaie.");
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "document.pdf";
      const file = new File([await res.blob()], name, { type: "application/pdf" });
      setState("idle");
      if (isIos() && navigator.canShare?.({ files: [file] })) return await share(file);
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setState("error");
      setMessage(err instanceof TypeError ? "Connexion impossible. Réessaie." : err instanceof Error ? err.message : "Téléchargement impossible.");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={run} disabled={state === "loading"}>
        {state === "loading" ? "Création du PDF…" : ready ? "PDF prêt : enregistrer" : label}
      </button>
      {state === "error" && (
        <span className="basis-full text-sm text-bad" role="alert">
          {message}
        </span>
      )}
    </>
  );
}

"use client";

/** Retient la dernière liste consultée, pour y revenir avec ses filtres et sa position. */
const LISTS: Record<string, string> = { "/": "Aujourd'hui", "/offres": "Offres", "/freelance": "Freelance", "/candidatures": "Candidatures" };
const KEY = "jr_liste";
const pathOf = (url: string) => url.split("?")[0];

let current: string | null = null;
let previous: string | null = null;

export function visit(url: string) {
  if (url === current) return;
  previous = current;
  current = url;
  if (LISTS[pathOf(url)]) {
    try {
      sessionStorage.setItem(KEY, url);
    } catch {}
  }
}

export function lastList(): string {
  try {
    const url = sessionStorage.getItem(KEY);
    if (url && LISTS[pathOf(url)]) return url;
  } catch {}
  return "/offres";
}

export const listLabel = (url: string) => LISTS[pathOf(url)] ?? "Offres";
/** Vrai si la page précédente est cette liste : « retour » garde alors la position de lecture. */
export const cameFromList = () => previous !== null && LISTS[pathOf(previous)] !== undefined;

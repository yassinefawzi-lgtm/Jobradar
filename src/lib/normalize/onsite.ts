/** Jours de présence par semaine lus dans une annonce. Module sans dépendance : partagé par la normalisation et le score. */

const NUM = "(\\d(?:[.,]5)?|un|deux|trois|quatre|cinq)";
const RANGE = `${NUM}(?:\\s*(?:a|-|–|ou|/)\\s*${NUM})?`;
const DAYS = "\\s*(?:jours?|jrs?|j)\\b";
const WEEK = "(?:\\s*(?:/|par)\\s*(?:semaine|sem)\\b\\.?)";
const NOT_WEEKLY = /^\s*(?:max(?:imum)?\s*)?(?:par|\/)\s*(?:mois|an|trimestre)\b/;

const REMOTE = "(?:teletravail|tt\\b|remote|home ?office|a distance|distanciel)";
const ONSITE = "(?:presence|presentiel|sur site|sur place|au bureau|au siege|en agence|dans nos (?:locaux|bureaux))";
const LINK = "\\s*(?:de|en|du)?\\s*";

const REMOTE_AFTER = new RegExp(`${RANGE}${DAYS}${WEEK}?${LINK}${REMOTE}`, "g"); // 2 jours de télétravail
const REMOTE_BEFORE = new RegExp(`\\bteletravail\\b[^.;\\n•\\d]{0,25}?${RANGE}${DAYS}(?:${WEEK}|\\s*(?:hebdo|fixes|\\)))`, "g"); // télétravail (jusqu'à 2j/semaine)
const ONSITE_AFTER = new RegExp(`${RANGE}${DAYS}${WEEK}?${LINK}${ONSITE}`, "g"); // 3 jours sur site
const ONSITE_BEFORE = new RegExp(`\\b${ONSITE}\\s*[:(]?\\s*${RANGE}${DAYS}${WEEK}`, "g"); // présentiel : 2 jours par semaine

const WORDS: Record<string, number> = { un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 };
const toNumber = (s: string) => WORDS[s] ?? Number(s.replace(",", "."));

function read(text: string, re: RegExp): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(re)) {
    if (NOT_WEEKLY.test(text.slice(m.index + m[0].length))) continue; // « 2 jours de télétravail par mois »
    for (const v of [m[1], m[2]]) if (v && toNumber(v) <= 5) out.push(toNumber(v));
  }
  return out;
}

/**
 * Nombre minimal de jours sur place par semaine (semaine de 5 jours), ou null si l'annonce ne le dit pas.
 * Une fourchette est lue dans le sens le plus favorable : « 2 à 3 jours de télétravail » = 2 jours sur place.
 */
export function onsiteDays(...texts: (string | null | undefined)[]): number | null {
  const t = texts
    .filter(Boolean)
    .join("\n")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u00a0\u202f]/g, " ");
  const onsite = [...read(t, ONSITE_AFTER), ...read(t, ONSITE_BEFORE)].filter((n) => n > 0);
  if (onsite.length) return Math.min(...onsite);
  const remote = [...read(t, REMOTE_AFTER), ...read(t, REMOTE_BEFORE)].filter((n) => n > 0);
  return remote.length ? 5 - Math.max(...remote) : null;
}

import { createHash } from "node:crypto";
import { decodeEntities, htmlToText } from "../../normalize/text";
import type { RawJob } from "../../types";

/**
 * Lecture des e-mails d'alerte emploi. Le contenu des e-mails est une donnée non fiable :
 * on n'en extrait que des champs (titre, entreprise, lieu, salaire, lien), jamais d'instructions.
 */

export interface AlertEmail {
  from: string;
  subject: string;
  html: string | null;
  text: string | null;
  date: Date;
}

export interface ParsedAlert {
  parser: string;
  jobs: RawJob[];
}

/** Expéditeurs pris en charge (et seuls e-mails que JobRadar lit et met à la corbeille). */
export const ALERT_SENDERS = [
  "jobalert.indeed.com",
  "match.indeed.com",
  "jobalerts-noreply@linkedin.com",
  "jobs-noreply@linkedin.com",
  "welcometothejungle.com",
  "offre.francetravail.fr", // pas les courriers administratifs (rendez-vous, décisions)
  "apec.fr",
  "notification@emails.hellowork.com",
  "emploi@emails.hellowork.com",
];

/** Boîtes personnelles dont la règle de transfert réexpédie les alertes (« TR : … »). */
export function forwarders(env: Record<string, string | undefined> = process.env): string[] {
  return (env.ALERT_FORWARDERS || "yassinefawzi@hotmail.fr").toLowerCase().split(/[\s,]+/).filter(Boolean);
}

/**
 * Alerte réexpédiée par une de mes boîtes : retrouve l'expéditeur d'origine dans l'en-tête « De : … <adresse> ».
 * Tout autre e-mail est rendu tel quel.
 */
export function unforward<T extends AlertEmail>(mail: T): T {
  if (!forwarders().includes(mail.from.trim().toLowerCase()) || !/^\s*(tr|fwd?)\s*:/i.test(mail.subject)) return mail;
  const head = (mail.html ? decodeEntities(mail.html.replace(/<(style|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")) : (mail.text ?? "")).trim().slice(0, 600);
  const m = head.match(/^(?:De|From)\s*:[^<]{0,200}<\s*([^\s<>]+@[^\s<>]+)\s*>/i);
  return m ? { ...mail, from: m[1].toLowerCase(), subject: mail.subject.replace(/^\s*(tr|fwd?)\s*:\s*/i, "") } : mail;
}

export function isAlertSender(from: string): boolean {
  const f = from.toLowerCase();
  return ALERT_SENDERS.some((s) => f.includes(s));
}

const strip = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);

function baseJob(source: string, id: string, url: string, title: string): RawJob {
  return {
    source,
    sourceJobId: id,
    url,
    title,
    company: null,
    city: null,
    postalCode: null,
    lat: null,
    lon: null,
    contractRaw: null,
    salaryRaw: null,
    salaryStructured: null,
    description: null,
    descriptionPartial: true,
    publishedAt: null,
    validThrough: null,
    remoteRaw: null,
    extra: { fromEmail: true },
  };
}

/** « Publié à l'instant », « il y a 2 jours », « il y a 3 heures » → date approximative. */
export function relativeToDate(label: string, ref: Date): string | null {
  const l = label.toLowerCase();
  if (/instant|aujourd/.test(l)) return ref.toISOString();
  const m = l.match(/il y a (\d+)\s*(minute|heure|jour|semaine|mois)/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = { minute: 60_000, heure: 3_600_000, jour: 86_400_000, semaine: 7 * 86_400_000, mois: 30 * 86_400_000 }[m[2] as "jour"];
  return new Date(ref.getTime() - n * unit).toISOString();
}

/** "Épreville (76)" → { city: "Épreville", dept: "76" } */
function splitPlace(place: string): { city: string | null; dept: string | null } {
  const m = place.replace(/^-\s*/, "").match(/^(.*?)\s*\((\d{2,3}|2A|2B)\)\s*$/);
  if (m) return { city: m[1].trim() || null, dept: m[2] };
  const p = place.replace(/^-\s*/, "").trim();
  return { city: p || null, dept: null };
}

/**
 * Lieu Indeed : « Télétravail » seul = poste 100 % à distance ; « Télétravail à Rouen (76) » = hybride rattaché à Rouen.
 * Appliqué après le calcul de l'identifiant, qui doit rester stable.
 */
function applyIndeedPlace(job: RawJob, placeRaw: string): void {
  const p = placeRaw.replace(/^-\s*/, "").trim();
  if (/^télétravail$/i.test(p)) {
    job.city = null;
    job.remoteRaw = "Télétravail total";
  } else if (/^(télétravail|travail)\b.*? à /i.test(p)) {
    job.city = job.city?.replace(/^(télétravail|travail)\b.*? à (\d{5} )?/i, "") || null;
    job.remoteRaw = "Télétravail hybride";
  }
}

/**
 * Liens de suivi : beaucoup d'e-mails encapsulent l'URL réelle en base64 dans le chemin
 * (ex. HelloWork). On tente de la retrouver sans jamais ouvrir le lien.
 */
export function unwrapTracking(url: string): string {
  try {
    const u = new URL(url);
    for (const seg of u.pathname.split("/").reverse()) {
      if (seg.length < 16) continue;
      try {
        const decoded = Buffer.from(seg.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
        const m = decoded.match(/https?:\/\/[^\s"'<>]+/);
        if (m) return m[0];
      } catch {
        // pas du base64
      }
    }
    for (const key of ["url", "u", "redirect", "target", "dest"]) {
      const v = u.searchParams.get(key);
      if (v && /^https?:\/\//.test(v)) return v;
    }
  } catch {
    // URL invalide : on garde la valeur d'origine
  }
  return url;
}

// --- Indeed ------------------------------------------------------------------------

/** Alerte quotidienne Indeed (format actuel) : titre en lien "strong-text-link", puis paragraphes entreprise, lieu, salaire, ancienneté. */
export function parseIndeedDaily(mail: AlertEmail): RawJob[] {
  const html = mail.html ?? "";
  const jobs: RawJob[] = [];
  const parts = html.split(/<a\b(?=[^>]*class="strong-text-link")/).slice(1);
  for (const part of parts) {
    const a = part.match(/^[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const title = strip(a[2]);
    // Le bloc d'une offre s'arrête au titre suivant.
    const block = part.slice(a[0].length).split(/<h2\b/)[0];
    const paras = [...block.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => strip(m[1])).filter(Boolean);
    if (!title || paras.length < 2) continue; // liens hors offre (« voir plus », etc.)
    const href = decodeEntities(a[1]);
    const jk = href.match(/[?&]jk=([0-9a-f]{16})/)?.[1];
    const isPlace = (s: string) => /\((\d{2,3}|2A|2B)\)\s*$/.test(s) || /^(télétravail|france)\b/i.test(s);
    const company = paras[0];
    const placeRaw = paras.find((s, i) => i > 0 && isPlace(s)) ?? paras[1];
    const salary = paras.find((s) => /€/.test(s)) ?? null;
    const age = paras.find((s) => /il y a|instant|aujourd/i.test(s)) ?? null;
    // Extrait : seulement avant l'ancienneté (après viennent le pied de page et les mentions légales du mail).
    const beforeAge = age ? paras.slice(0, paras.indexOf(age)) : paras;
    const snippet =
      beforeAge.find((s) => s !== company && s !== placeRaw && s !== salary && s.length > 60 && !/ne partagez pas|désinscri|confidentialit/i.test(s)) ?? null;
    const place = splitPlace(placeRaw);
    const url = jk ? `https://fr.indeed.com/viewjob?jk=${jk}` : href;
    const job = baseJob("indeed", jk ?? `mail-${hash(`${title}|${company}|${place.city}`)}`, url, title);
    job.company = company;
    job.city = place.city;
    job.postalCode = place.dept;
    applyIndeedPlace(job, placeRaw);
    job.salaryRaw = salary;
    job.description = snippet;
    job.publishedAt = age ? relativeToDate(age, mail.date) : null;
    job.extra = { fromEmail: true, departement: place.dept, sponsored: !jk };
    jobs.push(job);
  }
  return jobs;
}

export function parseIndeed(mail: AlertEmail): RawJob[] {
  const html = mail.html ?? "";
  if (/class="strong-text-link"/.test(html)) return parseIndeedDaily(mail);
  const jobs: RawJob[] = [];
  const cards = html.split(/<td[^>]*class="r-l"[^>]*>/).slice(1);
  for (const card of cards) {
    const a = card.match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const title = strip(a[2]);
    const field = (cls: string) => {
      const m = card.match(new RegExp(`class="${cls}"[^>]*>([\\s\\S]*?)</(?:span|td)>`));
      return m ? strip(m[1]) : null;
    };
    const company = field("r-p");
    const placeRaw = field("r-q") ?? "";
    const place = splitPlace(placeRaw);
    const salary = field("r-u");
    const snippet = field("r-n");
    const age = field("r-s");
    if (!title) continue;
    const job = baseJob("indeed", `mail-${hash(`${title}|${company}|${place.city}`)}`, decodeEntities(a[1]), title);
    job.company = company;
    job.city = place.city;
    job.postalCode = place.dept; // département seul : le géocodage s'en sert pour lever les homonymies
    applyIndeedPlace(job, placeRaw);
    job.salaryRaw = salary && /€/.test(salary) ? salary : null;
    job.description = snippet;
    job.publishedAt = age ? relativeToDate(age, mail.date) : null;
    job.extra = { fromEmail: true, departement: place.dept };
    jobs.push(job);
  }
  return jobs;
}

// --- Parseur générique par motif d'URL (LinkedIn, WTTJ, France Travail, Apec, HelloWork) ---

interface LinkPattern {
  source: string;
  re: RegExp;
  canonical: (m: RegExpMatchArray) => string;
}

export const LINK_PATTERNS: LinkPattern[] = [
  { source: "linkedin", re: /linkedin\.com\/(?:comm\/)?jobs\/view\/(\d+)/, canonical: (m) => `https://www.linkedin.com/jobs/view/${m[1]}` },
  { source: "wttj", re: /welcometothejungle\.com\/fr\/companies\/([^/?#"]+)\/jobs\/([^/?#"]+)/, canonical: (m) => `https://www.welcometothejungle.com/fr/companies/${m[1]}/jobs/${m[2]}` },
  { source: "francetravail", re: /candidat\.francetravail\.fr\/offres\/recherche\/detail\/([0-9A-Z]+)/, canonical: (m) => `https://candidat.francetravail.fr/offres/recherche/detail/${m[1]}` },
  { source: "apec", re: /apec\.fr\/candidat\/recherche-emploi\.html\/emploi\/detail-offre\/([0-9A-Z]+)/, canonical: (m) => `https://www.apec.fr/candidat/recherche-emploi.html/emploi/detail-offre/${m[1]}` },
  { source: "hellowork", re: /hellowork\.com\/fr-fr\/emplois\/(\d+)\.html/, canonical: (m) => `https://www.hellowork.com/fr-fr/emplois/${m[1]}.html` },
];

/** Lien Apec : l'identifiant de l'offre est encodé en base64 dans le paramètre « e » (p1=www.apec.fr&p2=180040416W…). */
function apecTarget(href: string): string | null {
  const e = href.match(/^https?:\/\/[^/]*diffusion\.apec\.fr\/[^#]*[?&]e=([\w-]+)/)?.[1];
  const id = e && Buffer.from(e, "base64url").toString("latin1").match(/[?&]p2=(\d{6,}[A-Z])(?![A-Z0-9])/)?.[1];
  return id ? `https://www.apec.fr/candidat/recherche-emploi.html/emploi/detail-offre/${id}` : null;
}

interface Card {
  source: string;
  id: string;
  url: string;
  lines: string[];
}

const FOOTER = /^(voir (l.offre|toutes|plus|les offres)|gérer (mes|les) alertes|modifier l.alerte|cordialement|nouvelles offres d.emploi issues|à très vite|\d+ offres?$|offre n°)/i;

/** Découpe l'e-mail en fiches : du premier lien d'une offre jusqu'au lien d'une autre offre, en lignes de texte. */
function splitCards(html: string): Card[] {
  const cards = new Map<string, Card>();
  let current: Card | null = null;
  const body = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "");
  for (const m of body.matchAll(/<a\b[^>]*?\bhref=(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>|<[^>]+>|[^<]+/g)) {
    const token = m[0];
    if (token.startsWith("<")) {
      const raw = m[1] ?? m[2] ?? m[3];
      if (!raw || raw === "#") continue;
      const decoded = decodeEntities(raw);
      const href = apecTarget(decoded) ?? unwrapTracking(decoded);
      const p = LINK_PATTERNS.map((x) => ({ x, hit: href.match(x.re) })).find((r) => r.hit);
      if (!p?.hit) {
        current = null; // lien hors offre : fin de la fiche
        continue;
      }
      const id = p.hit.slice(1).join("/");
      const key = `${p.x.source}:${id}`;
      current = cards.get(key) ?? { source: p.x.source, id, url: p.x.canonical(p.hit), lines: [] };
      cards.set(key, current);
      continue;
    }
    const text = strip(token).replace(/[\u034f\u00ad\u200b-\u200f\ufeff]/g, "").trim();
    if (!text || !current) continue;
    if (FOOTER.test(text)) {
      // « Voir l'offre » peut précéder le titre ou suivre la fiche : dans les deux cas ce n'est pas une donnée.
      if (current.lines.length) current = null;
      continue;
    }
    if (current.lines.length < 30) current.lines.push(text);
  }
  return [...cards.values()];
}

const CONTRACT = /^(cdi|cdd|stage|alternance|freelance|franchise|ind[ée]pendant|mission d.int[ée]rim|int[ée]rim|contrat|profession lib[ée]rale|saisonnier)\b/i;

/** Lieu en fin de ligne : « Rouen - 76 » (Apec, HelloWork) ou « 76 - Rouen » (France Travail). */
function deptPlace(line: string): { city: string; dept: string } | null {
  const a = line.match(/^(.{2,60}?)\s+-\s+(\d{2,3}|2A|2B)$/);
  if (a) return { city: a[1].trim(), dept: a[2] };
  const b = line.match(/^(\d{2,3}|2A|2B)\s+-\s+(.{2,60})$/);
  return b ? { city: b[2].trim(), dept: b[1] } : null;
}

/** Lieu LinkedIn : « Rouen, Normandie, France (Hybride) », « Rouen et périphérie », « France (À distance) ». */
function linkedinPlace(raw: string): { city: string | null; remote: string | null } {
  const mode = raw.match(/\(([^)]*)\)\s*$/)?.[1] ?? "";
  const remote = /distance|remote/i.test(mode) ? "Télétravail total" : /hybrid/i.test(mode) ? "Télétravail hybride" : /site/i.test(mode) ? "Présentiel" : null;
  const city = raw.replace(/\s*\([^)]*\)\s*$/, "").split(",")[0].replace(/\s+et p[ée]riph[ée]rie$/i, "").trim();
  return { city: /^(france|)$/i.test(city) ? null : city, remote };
}

/** Lit les fiches d'offres d'un e-mail : titre, puis entreprise, lieu, contrat et salaire quand ils sont affichés. */
export function parseByLinks(mail: AlertEmail): RawJob[] {
  const jobs: RawJob[] = [];
  for (const card of splitCards(mail.html ?? "")) {
    const [title, ...rest] = card.lines;
    if (!title || title.length < 4 || title.length > 200 || /^(voir|postuler|candidater|découvrir)/i.test(title)) continue;
    const job = baseJob(card.source, card.id, card.url, title);
    if (card.source === "linkedin") {
      const at = rest[0]?.lastIndexOf(" · ") ?? -1;
      if (at > 0) {
        job.company = rest[0].slice(0, at).trim();
        const place = linkedinPlace(rest[0].slice(at + 3));
        job.city = place.city;
        job.remoteRaw = place.remote;
      }
    } else {
      const placeAt = rest.findIndex((l) => deptPlace(l));
      const place = placeAt >= 0 ? deptPlace(rest[placeAt]) : null;
      // « 76 - Seine-Maritime » : seul le département est connu.
      job.city = place && !/^(seine-maritime|eure|calvados|orne|manche)$/i.test(place.city) ? place.city : null;
      job.postalCode = place?.dept ?? null;
      const contract = rest.find((l) => CONTRACT.test(l));
      job.contractRaw = contract?.replace(/\s*•\s*$/, "") ?? null;
      const company = rest[0];
      if (company && company !== contract && placeAt !== 0 && !/€/.test(company)) job.company = company.replace(/\s*-\s*$/, "").trim() || null;
      const missions = rest.findIndex((l) => /^vos missions/i.test(l));
      if (missions >= 0) job.description = rest.slice(missions).join(" ").replace(/^vos missions\s*/i, "") || null;
    }
    job.salaryRaw = rest.find((l) => /\d.*€/.test(l) && l.length < 80) ?? null;
    job.extra = { fromEmail: true, departement: job.postalCode };
    jobs.push(job);
  }
  return jobs;
}

/**
 * Même suggestion, lue dans la version texte de l'e-mail. Bloc régulier juste avant « Voir l'emploi: <lien> » :
 * intitulé, entreprise, lieu, puis « Salaire: … », « Type de poste: … », « Environnement de travail: … ».
 */
export function parseIndeedMatchText(mail: AlertEmail): RawJob[] {
  const lines = (mail.text ?? "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim());
  const linkAt = lines.findIndex((l) => /^voir l['’]emploi\s*:/i.test(l));
  if (linkAt < 1) return [];
  const url = [lines[linkAt], lines[linkAt + 1] ?? ""].join(" ").match(/https:\/\/[\w.-]*indeed\.com\/\S+/)?.[0];
  // Des blocs annexes (« Avantages: » suivi d'une liste) peuvent s'intercaler avant le lien.
  const block = lines
    .slice(0, linkAt)
    .join("\n")
    .split(/\n{2,}/)
    .map((b) => b.split("\n").filter(Boolean))
    .filter((b) => b.length && !/:$/.test(b[0]))
    .at(-1) ?? [];
  const field = (name: RegExp) => block.slice(1).find((l) => name.test(l))?.replace(/^[^:]*:\s*/, "") ?? null;
  const head = block.slice(1).filter((l) => !/^(salaire|type de poste|environnement de travail|horaires?|avantages)\b[^:]*:/i.test(l));
  // Sans entreprise ET lieu identifiables, on préfère conserver l'e-mail que deviner.
  if (!url || !block[0] || head.length !== 2) return [];
  const [company, placeRaw] = head;
  const zip = placeRaw.match(/^(\d{5})\s+(.+)$/);
  const place = zip ? { city: zip[2], dept: zip[1] } : splitPlace(placeRaw);
  const job = baseJob("indeed", `mail-${hash(`${block[0]}|${company}|${place.city}`)}`, url, block[0]);
  job.company = company;
  job.city = place.city;
  job.postalCode = place.dept;
  job.salaryRaw = field(/^salaire/i);
  job.contractRaw = field(/^type de poste/i);
  job.remoteRaw = field(/^environnement de travail/i);
  if (!zip) applyIndeedPlace(job, placeRaw);
  job.extra = { fromEmail: true, departement: place.dept };
  return [job];
}

/** Suggestion Indeed (match.indeed.com) : une seule offre par e-mail, « Entreprise · 76000 Rouen » sous le titre. */
export function parseIndeedMatch(mail: AlertEmail): RawJob[] {
  const body = (mail.html ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "");
  for (const a of body.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const title = strip(a[2]);
    if (title.length < 4 || !/indeed\.com/.test(a[1])) continue;
    const lines = body.slice(a.index + a[0].length).split(/<[^>]+>/).map(strip).filter(Boolean).slice(0, 60);
    const at = lines[0]?.lastIndexOf(" · ") ?? -1;
    if (at <= 0) return []; // le premier lien avec texte doit être l'offre
    const placeRaw = lines[0].slice(at + 3).trim();
    const zip = placeRaw.match(/^(\d{5})\s+(.+)$/);
    const place = zip ? { city: zip[2], dept: zip[1] } : splitPlace(placeRaw);
    const company = lines[0].slice(0, at).trim();
    const remoteOnly = /^télétravail$/i.test(placeRaw);
    const job = baseJob("indeed", `mail-${hash(`${title}|${company}|${place.city}`)}`, decodeEntities(a[1]), title);
    job.company = company;
    job.city = remoteOnly ? null : place.city;
    job.postalCode = place.dept;
    job.salaryRaw = lines.slice(1, 4).find((l) => /\d.*€/.test(l)) ?? null;
    const details = lines.slice(1);
    job.contractRaw = details.find((l) => CONTRACT.test(l) && l.length < 40) ?? null;
    job.remoteRaw = remoteOnly ? "Télétravail total" : (details.find((l) => /^(en présentiel|télétravail|hybride|travail hybride)/i.test(l) && l.length < 40) ?? null);
    const start = details.findIndex((l) => /^aperçu de la description/i.test(l));
    const end = details.findIndex((l) => /^afficher la description/i.test(l));
    if (start >= 0) job.description = details.slice(start + 1, end > start ? end : start + 2).join(" ") || null;
    job.extra = { fromEmail: true, departement: place.dept };
    return [job];
  }
  return [];
}

const firstNonEmpty = (a: RawJob[], b: () => RawJob[]) => (a.length ? a : b());

/** Choisit le lecteur selon l'expéditeur. Retourne null si l'e-mail n'est pas une alerte reconnue. */
export function parseAlertEmail(received: AlertEmail): ParsedAlert | null {
  const mail = unforward(received);
  if (!isAlertSender(mail.from)) return null;
  if (/jobalert\.indeed\.com/i.test(mail.from)) return { parser: "indeed", jobs: parseIndeed(mail) };
  if (/match\.indeed\.com/i.test(mail.from)) return { parser: "indeed-suggestion", jobs: firstNonEmpty(parseIndeedMatch(mail), () => parseIndeedMatchText(mail)) };
  return { parser: "liens", jobs: parseByLinks(mail) };
}

export function mailText(mail: AlertEmail): string {
  return mail.text ?? htmlToText(mail.html) ?? "";
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { geocodeCity } from "../src/lib/geo/geocode";
import { normalizeJob } from "../src/lib/normalize/job";
import { emailConnector } from "../src/lib/sources/email/connector";
import type { Mailbox } from "../src/lib/sources/email/mailbox";
import { isAlertSender, parseAlertEmail, parseByLinks, parseIndeed, relativeToDate, unforward, unwrapTracking } from "../src/lib/sources/email/parsers";
import { PoliteHttp } from "../src/lib/sources/http";
import { dispatchConfigured, dispatchSync } from "../src/lib/sync/dispatch";
import { renderDigest } from "../src/lib/notify/digest";

const REF = new Date("2026-11-17T10:30:00Z");
const indeedHtml = readFileSync(new URL("./fixtures/indeed-alert.html", import.meta.url), "utf8");
const mail = (over: Partial<Parameters<typeof parseAlertEmail>[0]> & { uid?: number }) => ({
  uid: 1,
  from: "donotreply@jobalert.indeed.com",
  subject: "Alerte",
  html: indeedHtml,
  text: null,
  date: REF,
  ...over,
});

describe("e-mails d'alerte : Indeed (e-mail réel anonymisé)", () => {
  const jobs = parseIndeed(mail({}));
  it("lit les 10 offres avec entreprise, lieu, salaire et extrait", () => {
    assert.equal(jobs.length, 10);
    const vt = jobs.find((j) => j.company === "VERT-TIGES")!;
    assert.equal(vt.title, "Développeur(se) Web & Projets Digitaux (H/F)");
    assert.equal(vt.city, "Épreville");
    assert.equal(vt.postalCode, "76");
    assert.equal(vt.salaryRaw, "De 25 000 € à 30 000 € par an");
    assert.ok(vt.description!.startsWith("VERT-TIGES* est une PME"));
    assert.equal(vt.publishedAt, new Date(REF.getTime() - 2 * 86_400_000).toISOString());
    assert.equal(vt.descriptionPartial, true);
    assert.match(vt.url, /^https:\/\/engage\.indeed\.com/);
  });
  it("identifiant stable (même offre dans deux e-mails = même identifiant)", () => {
    assert.deepEqual(parseIndeed(mail({})).map((j) => j.sourceJobId), jobs.map((j) => j.sourceJobId));
    assert.equal(new Set(jobs.map((j) => j.sourceJobId)).size, jobs.length);
  });
  it("les offres passent la normalisation (salaire, contrat écarté par le score)", () => {
    const n = normalizeJob(jobs.find((j) => j.company === "VERT-TIGES")!, { rouenRadiusKm: 30, caenRadiusKm: 25 });
    assert.equal(n.salary?.annualMin, 25000);
  });
});

describe("e-mails d'alerte : Indeed, alerte quotidienne (e-mail réel anonymisé du 25/11/2026)", () => {
  const daily = readFileSync(new URL("./fixtures/indeed-alert-daily.html", import.meta.url), "utf8");
  const jobs = parseIndeed(mail({ html: daily, date: new Date("2026-11-25T15:34:37Z") }));
  it("lit les 18 offres", () => {
    assert.equal(jobs.length, 18);
  });
  it("utilise l'identifiant Indeed (jk) et un lien propre quand il existe", () => {
    const matmut = jobs.find((j) => j.company === "Matmut")!;
    assert.equal(matmut.sourceJobId, "8d6c1c67501023ce");
    assert.equal(matmut.url, "https://fr.indeed.com/viewjob?jk=8d6c1c67501023ce");
    assert.equal(matmut.city, "Rouen");
    assert.equal(matmut.postalCode, "76");
    assert.equal(matmut.salaryRaw, "À partir de 27 500 € par an");
  });
  it("offre sponsorisée sans identifiant : identifiant stable calculé", () => {
    const orisha = jobs.find((j) => j.company === "Orisha")!;
    assert.match(orisha.sourceJobId, /^mail-[0-9a-f]{16}$/);
  });
  it("lieu « Télétravail » seul = 100 % à distance ; « Télétravail à Rouen » = hybride à Rouen ; identifiant inchangé", () => {
    const one = (place: string) =>
      parseIndeed(mail({ html: `<h2><a class="strong-text-link" href="https://x.indeed.com/a">Growth Marketer fictif</a></h2><p>Fictive</p><p>${place}</p><p>il y a 1 jour</p>` }))[0];
    const full = one("Télétravail");
    assert.deepEqual([full.city, normalizeJob(full, { rouenRadiusKm: 30, caenRadiusKm: 25 }).zone], [null, "teletravail"]);
    const hybrid = one("Télétravail à Rouen (76)");
    assert.deepEqual([hybrid.city, hybrid.postalCode, normalizeJob(hybrid, { rouenRadiusKm: 30, caenRadiusKm: 25 }).remote], ["Rouen", "76", "hybride"]);
    assert.notEqual(full.sourceJobId, hybrid.sourceJobId);
  });
  it("aucun extrait ne reprend le pied de page du mail", () => {
    assert.ok(jobs.every((j) => !/ne partagez pas/i.test(j.description ?? "")));
  });
});

describe("e-mails d'alerte : Apec, LinkedIn, France Travail, suggestion Indeed (e-mails réels anonymisés, décembre 2026)", () => {
  const fixture = (n: string) => readFileSync(new URL(`./fixtures/${n}.html`, import.meta.url), "utf8");
  const read = (from: string, file: string) => parseAlertEmail(mail({ from, html: fixture(file) }))!.jobs;

  it("Apec : identifiant décodé depuis le lien, entreprise, lieu et contrat", () => {
    const jobs = read("offres@diffusion.apec.fr", "apec-alert");
    assert.equal(jobs.length, 10);
    const j = jobs.find((x) => x.sourceJobId === "180040416W")!;
    assert.deepEqual(
      [j.source, j.title, j.company, j.city, j.postalCode, j.contractRaw],
      ["apec", "RESPONSABLE ADMINISTRATION DES VENTES F/H", "Randstad Professional", "Gonfreville-l'Orcher", "76", "Mission d'intérim"],
    );
    assert.equal(j.url, "https://www.apec.fr/candidat/recherche-emploi.html/emploi/detail-offre/180040416W");
    assert.ok(jobs.every((x) => x.company && x.city && x.contractRaw));
  });
  it("LinkedIn : « Entreprise · Lieu (mode) » sous le titre", () => {
    const jobs = read("jobalerts-noreply@linkedin.com", "linkedin-alert");
    assert.equal(jobs.length, 5);
    assert.deepEqual([jobs[0].sourceJobId, jobs[0].company, jobs[0].city], ["4503101681", "Cooperl", "Hérouville-Saint-Clair"]);
    assert.equal(jobs.find((x) => x.company === "Dune")!.remoteRaw, "Télétravail total");
    assert.equal(jobs.find((x) => x.company === "Pyroalliance")!.remoteRaw, "Présentiel");
  });
  it("France Travail : « 76 - Rouen », contrat et extrait ; courriers administratifs jamais lus", () => {
    const jobs = read("nepasrepondre@offre.francetravail.fr", "francetravail-alert");
    assert.equal(jobs.length, 3);
    assert.deepEqual([jobs[0].company, jobs[0].city, jobs[0].postalCode, jobs[0].contractRaw], ["Bras Droit des Dirigeants", "Rouen", "76", "Franchise"]);
    assert.match(jobs[0].description!, /^Selon vos expertises/);
    assert.equal(parseAlertEmail(mail({ from: "nepasrepondre@message.francetravail.fr" })), null);
  });
  it("suggestion Indeed (match.indeed.com)", () => {
    const [j, ...others] = read("donotreply@match.indeed.com", "indeed-match");
    assert.equal(others.length, 0);
    assert.deepEqual([j.company, j.city, j.postalCode, j.contractRaw, j.salaryRaw], ["Repar'stores", "Montpellier", "34070", "CDI", "À partir de 30 000 € par an"]);
    assert.match(j.description!, /Génération de leads/);
  });
  it("suggestion Indeed illisible en HTML : lue dans la version texte", () => {
    const text = (block: string) => `Bonjour,\n\nVotre parcours pourrait correspondre. Envoyez votre candidature.\n\n${block}\n\nVoir l'emploi: https://cts.indeed.com/v3/abc/def\nPostuler maintenant: https://cts.indeed.com/v3/abc/ghi\n\nNon: https://cts.indeed.com/v3/zzz\n`;
    const one = (block: string) => parseAlertEmail(mail({ from: "donotreply@match.indeed.com", html: "<p>autre mise en page</p>", text: text(block) }))!.jobs;
    const [a] = one("Consultant Formateur H/F\nEXEMPLE CONSEIL\nMont-Saint-Aignan (76)\nType de poste: CDI, Temps plein");
    assert.deepEqual([a.title, a.company, a.city, a.postalCode, a.contractRaw, a.salaryRaw, a.url], ["Consultant Formateur H/F", "EXEMPLE CONSEIL", "Mont-Saint-Aignan", "76", "CDI, Temps plein", null, "https://cts.indeed.com/v3/abc/def"]);
    const [b] = one("Media Buyer - FREELANCE - Télétravail\nEXEMPLE\nTélétravail\nSalaire: 50 000 € par mois\nType de poste: Indépendant / freelance, Temps partiel\nEnvironnement de travail: Télétravail");
    const n = normalizeJob(b, { rouenRadiusKm: 30, caenRadiusKm: 25 });
    assert.deepEqual([b.city, b.salaryRaw, n.contract, n.remote, n.zone], [null, "50 000 € par mois", "FREELANCE", "total", "teletravail"]);
    const [c] = one("Business Developer (H/F)\nEXEMPLE\n76000 Rouen\nSalaire: À partir de 30 000 € par an\nType de poste: Temps plein, CDI\nEnvironnement de travail: En présentiel\n\nAvantages:\n  - Prise en charge du transport quotidien\n  - RTT");
    assert.deepEqual([c.title, c.company, c.city, c.postalCode, c.remoteRaw], ["Business Developer (H/F)", "EXEMPLE", "Rouen", "76000", "En présentiel"]);
    assert.deepEqual(one("Titre seul\nLieu ou entreprise ?"), []); // ambigu : e-mail conservé, rien d'inventé
  });
  it("aucune date de publication inventée quand l'e-mail n'en donne pas", () => {
    assert.ok(read("offres@diffusion.apec.fr", "apec-alert").every((j) => j.publishedAt === null));
  });
  it("alerte réexpédiée par ma boîte Outlook : mêmes offres que l'original", () => {
    const tr = mail({ from: "yassinefawzi@hotmail.fr", subject: "TR : 10 offres Apec du 23/12/2026", html: fixture("apec-alert-tr") });
    assert.equal(unforward(tr).from, "offres@diffusion.apec.fr");
    const id = (x: { sourceJobId: string; title: string; city: string | null }) => [x.sourceJobId, x.title, x.city];
    assert.deepEqual(parseAlertEmail(tr)!.jobs.map(id), read("offres@diffusion.apec.fr", "apec-alert").map(id));
  });
  it("réexpédition : autre expéditeur ou e-mail personnel ignorés", () => {
    const html = fixture("apec-alert-tr");
    assert.equal(parseAlertEmail(mail({ from: "inconnu@exemple.fr", subject: "TR : offres", html })), null);
    assert.equal(parseAlertEmail(mail({ from: "yassinefawzi@hotmail.fr", subject: "Bonjour", html })), null);
    const perso = "<div>De : Banque &lt;contact@banque.exemple&gt; Envoyé : lundi</div>";
    assert.equal(parseAlertEmail(mail({ from: "yassinefawzi@hotmail.fr", subject: "TR : relevé", html: perso })), null);
  });
  it("HelloWork : fiche avec entreprise, lieu et contrat (e-mail fictif, attributs sans guillemets)", () => {
    const b64 = Buffer.from("moi@exemple.fr https://www.hellowork.com/fr-fr/emplois/12345678.html").toString("base64url");
    const html = `<a class=x href="https://emails.hellowork.com/clic/a/1/b/${b64}">Chargé CRM H/F</a><td>Fictive</td><a href=#>Mont-Saint-Aignan - 76</a><a href=#>CDI</a><a href="https://emails.hellowork.com/clic/a/2/b/${b64}">Voir l’offre</a>`;
    const [j] = parseAlertEmail(mail({ from: "notification@emails.hellowork.com", html }))!.jobs;
    assert.deepEqual([j.sourceJobId, j.title, j.company, j.city, j.postalCode, j.contractRaw], ["12345678", "Chargé CRM H/F", "Fictive", "Mont-Saint-Aignan", "76", "CDI"]);
  });
});

describe("e-mails d'alerte : utilitaires", () => {
  it("dates relatives", () => {
    assert.equal(relativeToDate("Publié à l'instant", REF), REF.toISOString());
    assert.equal(relativeToDate("il y a 3 heures", REF), new Date(REF.getTime() - 3 * 3_600_000).toISOString());
    assert.equal(relativeToDate("bientôt", REF), null);
  });
  it("retrouve l'URL réelle cachée dans un lien de suivi (base64)", () => {
    const target = "moi@exemple.fr🪢https://www.hellowork.com/fr-fr/emplois/12345678.html?utm_source=alerte";
    const b64 = Buffer.from(target).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    assert.equal(unwrapTracking(`https://emails.hellowork.com/clic/abc/1/def/${b64}`), "https://www.hellowork.com/fr-fr/emplois/12345678.html?utm_source=alerte");
    assert.equal(unwrapTracking("https://exemple.fr/r?url=https%3A%2F%2Fwww.linkedin.com%2Fjobs%2Fview%2F42"), "https://www.linkedin.com/jobs/view/42");
  });
  it("expéditeurs autorisés uniquement", () => {
    assert.ok(isAlertSender("Indeed <donotreply@jobalert.indeed.com>"));
    assert.ok(isAlertSender("jobalerts-noreply@linkedin.com"));
    assert.ok(!isAlertSender("newsletter@aliexpress.com"));
    assert.equal(parseAlertEmail(mail({ from: "promo@temu.com" })), null);
  });
  it("lecture par liens (e-mail fictif LinkedIn / WTTJ / France Travail)", () => {
    const html = `
      <a href="https://www.linkedin.com/comm/jobs/view/4012345678?trk=eml"><img alt=""></a>
      <a href="https://www.linkedin.com/comm/jobs/view/4012345678?trk=eml">Chargé de projet CRM (fictif)</a>
      <a href="https://www.linkedin.com/comm/jobs/view/4012345678?trk=eml">Voir l'offre</a>
      <a href="https://www.welcometothejungle.com/fr/companies/exemple/jobs/growth-marketer_rouen?utm=x">Growth Marketer (fictif)</a>
      <a href="https://candidat.francetravail.fr/offres/recherche/detail/201ABCD">Chef de projet digital (fictif)</a>
      <a href="https://www.linkedin.com/jobs/">Toutes les offres</a>`;
    const jobs = parseByLinks({ from: "jobalerts-noreply@linkedin.com", subject: "", html, text: null, date: REF });
    assert.deepEqual(
      jobs.map((j) => [j.source, j.sourceJobId, j.title]),
      [
        ["linkedin", "4012345678", "Chargé de projet CRM (fictif)"],
        ["wttj", "exemple/growth-marketer_rouen", "Growth Marketer (fictif)"],
        ["francetravail", "201ABCD", "Chef de projet digital (fictif)"],
      ],
    );
    assert.equal(jobs[0].url, "https://www.linkedin.com/jobs/view/4012345678");
  });
});

describe("connecteur e-mail : corbeille seulement après enregistrement", () => {
  function fakeBox(mails: ReturnType<typeof mail>[]) {
    const state = { trashed: [] as number[], closed: false };
    const box: Mailbox = {
      fetchAlerts: async () => mails,
      trash: async (uids) => {
        state.trashed.push(...uids);
        return uids.length;
      },
      close: async () => {
        state.closed = true;
      },
    };
    return { box, state };
  }
  const env = { GMAIL_USER: "x", GMAIL_APP_PASSWORD: "y" };
  const ctx = { http: new PoliteHttp(), queries: [], maxAgeDays: 7, knownIds: new Set<string>(), log: () => {} };

  it("non configuré : indisponible", () => {
    assert.match(emailConnector({}).unavailableReason()!, /GMAIL_USER/);
  });
  it("met à la corbeille les e-mails entièrement enregistrés, garde les autres", async () => {
    const empty = mail({ uid: 3, from: "jobalerts-noreply@linkedin.com", html: "<p>Rien</p>", subject: "Vide" });
    const { box, state } = fakeBox([mail({ uid: 1 }), mail({ uid: 2, html: indeedHtml.replace("VERT-TIGES", "AUTRE") }), empty]);
    const res = await emailConnector(env, async () => box).fetch(ctx);
    assert.equal(res.jobs.length, 20);
    assert.equal(res.warnings.length, 1); // e-mail sans offre conservé et signalé
    const failedKey = `indeed:${res.jobs.find((j) => j.company === "AUTRE")!.sourceJobId}`;
    const n = await res.commit!(new Set([failedKey]));
    assert.equal(n, 1);
    assert.deepEqual(state.trashed, [1]);
    assert.equal(state.closed, true);
  });
});

describe("géocodage avec département (« Eu (76) »)", () => {
  it("ajoute le département à la requête et garde la bonne commune", async () => {
    let asked = "";
    const fakeFetch = (async (url: string) => {
      asked = url;
      return Response.json({
        features: [
          { geometry: { coordinates: [1.0, 45.0] }, properties: { label: "Eu ailleurs", postcode: "33000" } },
          { geometry: { coordinates: [1.42, 50.04] }, properties: { label: "Eu", postcode: "76260" } },
        ],
      });
    }) as unknown as typeof fetch;
    const mem = new Map();
    const p = await geocodeCity("Eu", "76", { get: async (k) => mem.get(k), set: async (k, point) => void mem.set(k, { point }) }, fakeFetch);
    assert.deepEqual(p, { lat: 50.04, lon: 1.42 });
    assert.match(decodeURIComponent(asked), /q=Eu\+76|q=Eu 76/);
  });
});

describe("déclenchement manuel et résumé", () => {
  it("lancement GitHub : non configuré puis appel correct", async () => {
    assert.equal(dispatchConfigured({}), false);
    let call: { url: string; init: RequestInit } | null = null;
    const r = await dispatchSync({ GITHUB_DISPATCH_TOKEN: "t", GITHUB_REPOSITORY: "moi/jobradar" }, (async (url: string, init: RequestInit) => {
      call = { url, init };
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch);
    assert.equal(r.ok, true);
    assert.equal(call!.url, "https://api.github.com/repos/moi/jobradar/actions/workflows/sync.yml/dispatches");
    assert.equal((call!.init.headers as Record<string, string>).Authorization, "Bearer t");
  });
  it("résumé : contenu et échappement HTML", () => {
    const d = renderDigest(
      [{ id: "1", title: "Chargé <CRM>", company: "Fictive", city: "Rouen", zone: "rouen", distance_km: 2, contract: "CDI", contract_months: null, salary: null, score: 88, summary: "Missions alignées", url: "https://ex.fr/1" }],
      "https://jobradar.example",
    );
    assert.match(d.subject, /1 nouvelle offre/);
    assert.ok(d.html.includes("Chargé &lt;CRM&gt;"));
    assert.ok(d.text.includes("https://jobradar.example/offres/1"));
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeSalary } from "../src/lib/normalize/salary";
import { DEFAULT_PREFERENCES } from "../src/lib/scoring/preferences";
import { categoryFor, requiredYears, scoreJob, type ScoreInput } from "../src/lib/scoring/score";

const NOW = new Date("2026-11-17T08:00:00Z");
const base: ScoreInput = {
  title: "Chargé de marketing digital",
  company: "Exemple SAS",
  description:
    "Rattaché(e) au responsable marketing, vous pilotez l'acquisition : campagnes Google Ads et Meta Ads, SEO, landing pages. Vous mettez en place des automatisations (Make, Zapier) et suivez les KPI dans le CRM HubSpot. Poste ouvert aux profils juniors. ".repeat(4),
  descriptionPartial: false,
  contract: "CDI",
  contractMonths: null,
  remote: "hybride",
  zone: "rouen",
  distanceKm: 6,
  salary: normalizeSalary({ raw: "De 34 000 € à 38 000 € par an" }),
  publishedAt: new Date("2026-11-16T08:00:00Z"),
  firstSeenAt: new Date("2026-11-16T09:00:00Z"),
};

describe("scoring", () => {
  it("offre idéale : score élevé, recommandation Postuler, explications", () => {
    const r = scoreJob(base, DEFAULT_PREFERENCES, NOW);
    assert.ok(r.score >= 85, `score ${r.score}`);
    assert.equal(r.recommendation, "Postuler");
    assert.equal(r.family, "A");
    assert.equal(r.subscores.length, 5);
    assert.ok(r.ownedSkills.some((s) => s.label === "HubSpot"));
    assert.ok(r.pros.length > 0);
    assert.equal(r.confidence, "élevée");
  });

  it("est déterministe", () => {
    assert.deepEqual(scoreJob(base, DEFAULT_PREFERENCES, NOW), scoreJob(base, DEFAULT_PREFERENCES, NOW));
  });

  it("la somme des sous-scores correspond au score", () => {
    const r = scoreJob(base, DEFAULT_PREFERENCES, NOW);
    const sum = r.subscores.reduce((a, s) => a + s.points, 0);
    assert.equal(r.score, Math.round(sum));
  });

  it("salaire non communiqué : contribution neutre signalée, pas zéro", () => {
    const r = scoreJob({ ...base, salary: null }, DEFAULT_PREFERENCES, NOW);
    const sal = r.subscores.find((s) => s.key === "salary")!;
    assert.equal(sal.neutral, true);
    assert.ok(sal.points > 0 && sal.points < sal.max);
  });

  it("salaire sous le minimum : obstacle", () => {
    const r = scoreJob({ ...base, salary: normalizeSalary({ raw: "24 000 € par an" }) }, DEFAULT_PREFERENCES, NOW);
    assert.ok(r.obstacles.some((o) => /minimum/.test(o)));
  });

  it("exclusions dures : stage, alternance, commercial, hors zone", () => {
    assert.match(scoreJob({ ...base, contract: "STAGE" }, DEFAULT_PREFERENCES, NOW).excluded!, /stage/);
    assert.match(scoreJob({ ...base, contract: "ALTERNANCE" }, DEFAULT_PREFERENCES, NOW).excluded!, /alternance/);
    assert.equal(scoreJob({ ...base, title: "Commercial B to B" }, DEFAULT_PREFERENCES, NOW).excluded, "Trop commercial");
    assert.equal(scoreJob({ ...base, title: "Chef des ventes" }, DEFAULT_PREFERENCES, NOW).excluded, "Trop commercial");
    assert.equal(scoreJob({ ...base, title: "Développeur full stack" }, DEFAULT_PREFERENCES, NOW).excluded, "Trop technique");
    assert.equal(scoreJob({ ...base, title: "Administrateur Endpoints & Workplace" }, DEFAULT_PREFERENCES, NOW).excluded, "Trop technique");
    assert.equal(scoreJob({ ...base, title: "Automaticien" }, DEFAULT_PREFERENCES, NOW).excluded, "Trop technique");
    assert.equal(scoreJob({ ...base, title: "Responsable d'équipe logistique junior" }, DEFAULT_PREFERENCES, NOW).excluded, "Métier hors cible");
    assert.equal(scoreJob({ ...base, title: "Administrateur CRM" }, DEFAULT_PREFERENCES, NOW).excluded, null);
    const far = scoreJob({ ...base, zone: "autre", distanceKm: 80, remote: "aucun" }, DEFAULT_PREFERENCES, NOW);
    assert.equal(far.excluded, "Hors zone");
    assert.ok(far.score <= 25);
    assert.equal(far.recommendation, "Ignorer");
  });

  it("salaire publié sous le minimum : jamais « Postuler »", () => {
    const r = scoreJob({ ...base, salary: normalizeSalary({ raw: "26 400 € par an" }) }, DEFAULT_PREFERENCES, NOW);
    assert.notEqual(r.recommendation, "Postuler");
  });

  it("intitulé d'ingénieur : obstacle signalé", () => {
    const r = scoreJob({ ...base, title: "Ingénieur chef de projet" }, DEFAULT_PREFERENCES, NOW);
    assert.ok(r.obstacles.some((o) => /ingénieur/.test(o)));
  });

  it("entreprise exclue", () => {
    const r = scoreJob(base, { ...DEFAULT_PREFERENCES, excludedCompanies: ["Exemple"] }, NOW);
    assert.equal(r.excluded, "Entreprise exclue");
  });

  it("plus de 4 ans d'expérience exigés : pénalité importante", () => {
    const senior = scoreJob({ ...base, description: `${base.description} Vous justifiez de 6 ans d'expérience minimum.`.replace(/Poste ouvert aux profils juniors\. /g, "") }, DEFAULT_PREFERENCES, NOW);
    const exp = senior.subscores.find((s) => s.key === "experience")!;
    assert.ok(exp.points <= 5);
    assert.ok(senior.obstacles.some((o) => /6 ans/.test(o)));
  });

  it("Bac+5 demandé : pénalité sans exclusion", () => {
    const r = scoreJob({ ...base, description: `${base.description} Diplômé(e) d'un Bac+5 en école de commerce.` }, DEFAULT_PREFERENCES, NOW);
    assert.equal(r.excluded, null);
    assert.ok(r.obstacles.some((o) => /Bac\+5/.test(o)));
  });

  it("forte part commerciale : pénalité sur les missions", () => {
    const sales = scoreJob(
      { ...base, title: "Chargé de marketing", description: "Prospection, développement du portefeuille clients, négociation, closing, atteinte des objectifs commerciaux, vente, rendez-vous clients. ".repeat(2) },
      DEFAULT_PREFERENCES,
      NOW,
    );
    assert.ok(sales.cons.some((c) => /commerciale/.test(c)));
  });

  it("reconversion : un titre différent mais des missions d'outillage reste pertinent (famille hors marketing)", () => {
    const r = scoreJob(
      { ...base, title: "Chargé de mission", description: "Vous accompagnez le déploiement des outils métiers, l'automatisation des processus internes et l'amélioration des process. Analyse des besoins, cahier des charges, gestion de projet." },
      DEFAULT_PREFERENCES,
      NOW,
    );
    assert.ok(r.family !== null && r.family !== "A", `famille ${r.family}`);
    assert.ok(r.transferable.length > 0);
  });

  it("fraîcheur : une offre ancienne perd des points", () => {
    const old = scoreJob({ ...base, publishedAt: new Date("2026-09-01T00:00:00Z") }, DEFAULT_PREFERENCES, NOW);
    assert.ok(old.subscores.find((s) => s.key === "freshness")!.points < 2);
  });

  it("pondération configurable", () => {
    const prefs = { ...DEFAULT_PREFERENCES, weights: { missions: 50, experience: 20, location: 20, salary: 0, freshness: 10 } };
    const r = scoreJob(base, prefs, NOW);
    assert.equal(r.subscores.find((s) => s.key === "salary")!.max, 0);
  });

  it("années d'expérience extraites", () => {
    assert.equal(requiredYears("vous avez 3 ans d experience minimum"), 3);
    assert.equal(requiredYears("experience de 5 ans sur un poste similaire"), 5);
    assert.equal(requiredYears("2 a 4 ans d experience"), 2);
    assert.equal(requiredYears("aucune mention"), null);
  });

  it("catégories", () => {
    assert.equal(categoryFor(90), "Excellent match");
    assert.equal(categoryFor(72), "Bonne opportunité");
    assert.equal(categoryFor(60), "Ambitieuse ou à vérifier");
    assert.equal(categoryFor(30), "Peu pertinent");
  });

  it("freelance : les vraies missions passent, les offres à la commission et franchises sont écartées", () => {
    const f = (title: string, over: Partial<ScoreInput> = {}) =>
      scoreJob({ ...base, contract: "FREELANCE", zone: "teletravail", remote: "total", distanceKm: null, description: null, salary: null, title, ...over }, DEFAULT_PREFERENCES, NOW);
    for (const t of [
      "Media Buyer : gestion de comptes publicitaires Meta et Google Ads (freelance)",
      "Consultant.e en transformation digitale (FREELANCE/INDEPENDANT.E)",
      "Consultant senior en stratégie de communication digitale — Indépendant",
      "Formateur ou formatrice indépendant(e) en IA générative et automatisation",
      "Digital Performance Manager — SEO/GEO & données produit (freelance)",
      "Chef·fe de projet freelance",
    ])
      assert.equal(f(t).excluded, null, t);
    for (const t of [
      "Agent commercial indépendant multicartes",
      "Conseiller en gestion de patrimoine CDI / indépendant",
      "Conseiller immobilier indépendant – Des acheteurs vous attendent",
      "Consultant immobilier indépendant",
      "Courtier en énergie B2B – Indépendant",
      "Mandataire en Assurances",
      "SDR / Cold caller - Freelance",
      "Appointment Setter Freelance",
      "Chargé·e de prospection freelance",
      "Téléprospecteur / Téléprospectrice indépendant(e) (BtoB)",
      "Téléconseiller indépendant",
      "Prise de rendez-vous par téléphone - Indépendant",
      "Ambassadeur / Ambassadrice indépendant(e)",
      "Responsable d'agence d'intérim indépendant",
      "Consultant en recrutement indépendant",
    ])
      assert.ok(f(t).excluded, t);
    assert.match(f("Directeur communication et marketing digital", { contractRaw: "Franchise" }).excluded!, /Franchise/);
    assert.equal(f("Chef de projet CRM", { zone: "autre", remote: "aucun" }).excluded, "Hors zone");
    assert.equal(f("Chef de projet CRM", { zone: "autre", remote: "hybride" }).excluded, null);
  });

  it("freelance : tarif comparé au tarif journalier visé, jamais au minimum salarié", () => {
    const f = scoreJob({ ...base, contract: "FREELANCE", salary: normalizeSalary({ raw: "100 € par jour" }) }, DEFAULT_PREFERENCES, NOW);
    assert.ok(f.obstacles.some((o) => /250 € par jour/.test(o)));
    assert.notEqual(f.recommendation, "Postuler");
    const points = (rawSalary: string) => {
      const s = scoreJob({ ...base, contract: "FREELANCE", salary: normalizeSalary({ raw: rawSalary }) }, DEFAULT_PREFERENCES, NOW).subscores.find((x) => x.key === "salary")!;
      return [s.points, !!s.neutral];
    };
    assert.deepEqual(points("De 550 € à 600 € par jour"), [15, false]);
    assert.deepEqual(points("50 € de l’heure"), [15, false]); // 350 € sur 7 h
    assert.deepEqual(points("260 € par jour"), [11.3, false]);
    assert.deepEqual(points("225 € par jour"), [6, false]);
    assert.deepEqual(points("De 750 € à 2 250 € par mois"), [9, true]); // forfait : jours inconnus
    // Les règles freelance ne débordent pas sur les offres salariées.
    assert.equal(scoreJob({ ...base, title: "Chargé de marketing assurances" }, DEFAULT_PREFERENCES, NOW).excluded, null);
  });
});

describe("Caen et Paris : 2 jours sur place maximum", () => {
  const at = (zone: "caen" | "paris", remote: ScoreInput["remote"], extra = "") =>
    scoreJob({ ...base, zone, remote, distanceKm: 5, description: `${base.description} ${extra}` }, DEFAULT_PREFERENCES, NOW);
  for (const zone of ["caen", "paris"] as const) {
    it(`${zone} : 3 jours de télétravail accepté, 2 jours refusé, sur place refusé`, () => {
      const ok = at(zone, "hybride", "3 jours de télétravail par semaine.");
      assert.equal(ok.excluded, null);
      assert.notEqual(ok.recommendation, "À vérifier");
      assert.match(at(zone, "hybride", "2 jours de télétravail par semaine.").excluded!, /3 jours sur place/);
      assert.match(at(zone, "aucun").excluded!, /sur place/);
    });
    it(`${zone} : hybride sans nombre de jours, gardée mais à vérifier et moins bien notée`, () => {
      const r = at(zone, "hybride");
      assert.equal(r.excluded, null);
      assert.equal(r.recommendation, "À vérifier");
      assert.ok(r.score < at(zone, "hybride", "3 jours de télétravail par semaine.").score);
    });
  }
  it("télétravail non mentionné : écartée à Paris, à vérifier à Caen", () => {
    assert.match(at("paris", "inconnu").excluded!, /aucun télétravail/);
    assert.equal(at("caen", "inconnu").excluded, null);
  });
  it("Rouen : aucune limite de présence", () => {
    assert.equal(scoreJob({ ...base, remote: "aucun", description: `${base.description} 5 jours sur site.` }, DEFAULT_PREFERENCES, NOW).excluded, null);
  });
  it("sans description : score sous 70 tant que l'annonce n'est pas lue", () => {
    const r = scoreJob({ ...base, description: null }, DEFAULT_PREFERENCES, NOW);
    assert.ok(r.score < 70);
    assert.equal(r.recommendation, "À vérifier");
  });
});

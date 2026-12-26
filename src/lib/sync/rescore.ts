import type postgres from "postgres";
import { computeZone, detectRemote } from "../normalize/job";
import { normalizeSalary } from "../normalize/salary";
import type { Preferences } from "../scoring/preferences";
import { scoreJob, type ScoreResult } from "../scoring/score";
import type { Contract, RawJob, Remote, Salary, Zone } from "../types";

interface Row {
  id: string;
  title: string;
  company: string | null;
  description: string | null;
  description_partial: boolean;
  contract: Contract;
  contract_months: number | null;
  remote: Remote;
  zone: Zone;
  lat: number | null;
  lon: number | null;
  distance_km: number | null;
  salary: Salary | null;
  published_at: Date | null;
  first_seen_at: Date;
  contract_raw: string | null;
  remote_raw: string | null;
  raw_salary: { salaryRaw: string | null; salaryStructured: RawJob["salaryStructured"] } | null;
}

const BATCH = 100;

/** Recalcule le score de toutes les offres non expirées (après une synchro ou un changement de préférences). */
export async function rescoreAll(sql: postgres.Sql, prefs: Preferences, opts: { onlyFreelance?: boolean; onlyId?: string } = {}): Promise<number> {
  const rows = await sql<Row[]>`
    select id, title, company, description, description_partial, contract, contract_months, remote, zone, lat, lon,
      distance_km, salary, published_at, first_seen_at,
      (select string_agg(s.raw->>'contractRaw', ' ') from job_sources s where s.job_id = jobs.id) as contract_raw,
      (select s.raw->>'remoteRaw' from job_sources s where s.job_id = jobs.id and s.raw->>'remoteRaw' is not null order by s.first_seen_at limit 1) as remote_raw,
      (select jsonb_build_object('salaryRaw', s.raw->'salaryRaw', 'salaryStructured', s.raw->'salaryStructured')
         from job_sources s where s.job_id = jobs.id and (s.raw->'salaryStructured' <> 'null'::jsonb or s.raw->'salaryRaw' <> 'null'::jsonb)
         order by s.first_seen_at limit 1) as raw_salary
    from jobs where ${opts.onlyId ? sql`id = ${opts.onlyId}` : sql`(availability <> 'expiree' or score is null)`} ${opts.onlyFreelance ? sql`and contract = 'FREELANCE'` : sql``}`;
  const settings = { rouenRadiusKm: prefs.rouenRadiusKm, caenRadiusKm: prefs.caenRadiusKm, parisRadiusKm: prefs.parisRadiusKm };
  const updates: { id: string; salary: Salary | null; remote: Remote; zone: Zone; distance_km: number | null; score: number; details: ScoreResult }[] = [];
  for (const r of rows) {
    // Salaire recalculé depuis les données brutes conservées : une correction du code profite aux offres existantes.
    if (r.raw_salary) {
      const salary = normalizeSalary({ raw: r.raw_salary.salaryRaw, structured: r.raw_salary.salaryStructured });
      r.salary = salary;
    }
    // Télétravail relu dans l'annonce : utile après une correction du code ou une annonce collée à la main.
    if (r.remote !== "total") {
      const remote = detectRemote(r.remote_raw, r.title, r.description);
      if (remote !== "inconnu" || r.remote === "aucun") r.remote = remote;
    }
    let zone = r.zone;
    let distanceKm = r.distance_km;
    if (r.lat !== null && r.lon !== null) {
      const z = computeZone({ lat: r.lat, lon: r.lon }, r.remote, settings);
      zone = z.zone;
      distanceKm = z.distanceKm !== null ? Math.round(z.distanceKm * 10) / 10 : null;
    } else if (r.remote === "total") zone = "teletravail";
    const score = scoreJob(
      {
        title: r.title,
        company: r.company,
        description: r.description,
        descriptionPartial: r.description_partial,
        contract: r.contract,
        contractMonths: r.contract_months,
        contractRaw: r.contract_raw,
        remote: r.remote,
        zone,
        distanceKm,
        salary: r.salary,
        publishedAt: r.published_at,
        firstSeenAt: r.first_seen_at,
      },
      prefs,
    );
    updates.push({ id: r.id, salary: r.salary, remote: r.remote, zone, distance_km: distanceKm, score: score.score, details: score });
  }
  // Écriture par lots : une requête par offre prenait plusieurs minutes à distance.
  // updated_at n'est pas touché : il date la dernière action de l'utilisateur ou de la collecte.
  for (let i = 0; i < updates.length; i += BATCH) {
    await sql`
      update jobs j set salary = nullif(u.salary, 'null'::jsonb), remote = u.remote, zone = u.zone, distance_km = u.distance_km, score = u.score, score_details = u.details, scored_at = now()
      from jsonb_to_recordset(${sql.json(updates.slice(i, i + BATCH) as unknown as postgres.JSONValue)}::jsonb)
        as u(id uuid, salary jsonb, remote text, zone text, distance_km double precision, score integer, details jsonb)
      where j.id = u.id`;
  }
  return rows.length;
}

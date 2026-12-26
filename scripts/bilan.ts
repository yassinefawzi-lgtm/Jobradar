import "./env";
import { closeDb, db } from "../src/lib/db/client";

/** Bilan par source, en lecture seule : ce qui est enregistré, écarté (et pourquoi), visible, et avec quel score. */
async function main() {
  const sql = db();
  const base = sql`from jobs j join job_sources s on s.job_id = j.id`;
  // Région seulement (jamais l'adresse complète) : l'application doit tourner à côté de la base.
  console.log(`Région de la base : ${process.env.DATABASE_URL?.match(/@[^/]*?\b([a-z]{2}-[a-z]+-\d)\b/)?.[1] ?? "non visible dans l'adresse"}`);
  console.log(`Profil utilisé : ${(await sql`select 1 from settings where key = 'facts_yaml'`).length ? "version modifiée dans l'app" : "fichier du dépôt"}`);
  console.log("Offres freelance");
  console.table([...(await sql`select j.score, left(j.title, 70) as titre, left(j.company, 25) as entreprise, j.city as ville, j.zone, j.remote, j.salary->>'raw' as remuneration, j.score_details->>'excluded' as motif,
      (select string_agg(distinct s.source, ',') from job_sources s where s.job_id = j.id) as sources, (select left(s.raw->>'contractRaw', 40) from job_sources s where s.job_id = j.id limit 1) as contrat_lu
      from jobs j where j.contract = 'FREELANCE' order by j.score desc, j.title limit 120`)]);
  console.log("Par source");
  console.table(
    [...(await sql`select s.source, count(*)::int as total,
        count(*) filter (where j.score_details->>'excluded' is not null)::int as ecartees,
        count(*) filter (where j.score_details->>'excluded' is null and j.availability <> 'expiree')::int as visibles,
        count(*) filter (where j.score_details->>'excluded' is null and j.score >= 65)::int as score_65,
        count(*) filter (where j.score_details->>'excluded' is null and j.score between 55 and 64)::int as score_55_64,
        round(avg(j.score) filter (where j.score_details->>'excluded' is null))::int as score_moyen,
        count(*) filter (where j.company is null)::int as sans_entreprise,
        count(*) filter (where j.zone = 'inconnue')::int as lieu_inconnu,
        round(avg(length(coalesce(j.description, ''))) filter (where j.score_details->>'excluded' is null))::int as description_moy,
        count(*) filter (where j.first_seen_at > now() - interval '7 days')::int as sept_jours
      ${base} group by 1 order by 2 desc`)],
  );
  console.log("Motifs d'écartement");
  console.table([...(await sql`select s.source, j.score_details->>'excluded' as motif, count(*)::int as n ${base}
      where j.score_details->>'excluded' is not null group by 1, 2 having count(*) >= 3 order by 1, 3 desc`)]);
  console.log("Par zone (offres non expirées)");
  console.table([...(await sql`select j.zone, count(*)::int as total, count(*) filter (where j.score_details->>'excluded' is null)::int as visibles,
      count(*) filter (where j.score_details->>'excluded' is null and j.score >= 70)::int as score_70,
      count(*) filter (where j.score_details->>'excluded' like '%jours sur place%')::int as trop_de_presence,
      count(*) filter (where j.score_details->>'excluded' like '%: 3 jours sur place%')::int as dont_3_jours,
      count(*) filter (where j.first_seen_at > now() - interval '24 hours')::int as nouvelles_24h
      from jobs j where j.availability <> 'expiree' and j.contract <> 'FREELANCE' group by 1 order by 2 desc`)]);
  console.log("Meilleures offres reçues par e-mail (hors HelloWork)");
  console.table([...(await sql`select s.source, j.score, left(j.title, 60) as titre, left(j.company, 25) as entreprise, j.city as ville, j.zone, length(coalesce(j.description, '')) as descr ${base}
      where s.source <> 'hellowork' and j.score_details->>'excluded' is null and j.availability <> 'expiree' order by j.score desc limit 45`)]);
  console.log("Rang dans la liste « Offres »");
  console.table([...(await sql`with r as (select id, row_number() over (order by score desc nulls last, coalesce(published_at, first_seen_at) desc) as rang from jobs
        where score_details->>'excluded' is null and status <> 'ignoree' and availability <> 'expiree')
      select s.source, count(*) filter (where rang <= 30)::int as top30, count(*) filter (where rang <= 200)::int as top200, count(*)::int as total
      from r join job_sources s on s.job_id = r.id group by 1 order by 4 desc`)]);
  console.log("Expirées encore dans la liste, par source");
  console.table([...(await sql`select s.source, j.availability, count(*)::int as n ${base} where j.score_details->>'excluded' is null and j.status <> 'ignoree' group by 1, 2 order by 1, 3 desc`)]);
  console.log("Lieux non reconnus (e-mails)");
  console.table([...(await sql`select s.source, j.city as ville, j.postal_code as cp, j.remote, count(*)::int as n, count(*) filter (where j.score_details->>'excluded' is null)::int as non_ecartees ${base}
      where s.source <> 'hellowork' and j.zone = 'inconnue' group by 1, 2, 3, 4 order by 5 desc limit 30`)]);
  console.log("Compétences reconnues quand la famille est lue dans l'intitulé");
  console.table([...(await sql`select case when length(coalesce(j.description, '')) >= 800 then 'annonce complète' when j.description is null then 'sans description' else 'extrait' end as texte,
      count(*)::int as n, percentile_cont(0.5) within group (order by jsonb_array_length(j.score_details->'ownedSkills')) as competences_mediane
      from jobs j where j.score_details->>'excluded' is null and j.score_details->>'family' is not null group by 1`)]);
}
main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(closeDb);

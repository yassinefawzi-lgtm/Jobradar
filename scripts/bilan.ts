import "./env";
import { closeDb, db } from "../src/lib/db/client";

/** Bilan par source, en lecture seule : ce qui est enregistré, écarté (et pourquoi), visible, et avec quel score. */
async function main() {
  const sql = db();
  const base = sql`from jobs j join job_sources s on s.job_id = j.id`;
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
  console.log("Meilleures offres reçues par e-mail (hors HelloWork)");
  console.table([...(await sql`select s.source, j.score, left(j.title, 60) as titre, left(j.company, 25) as entreprise, j.city as ville, j.zone, length(coalesce(j.description, '')) as descr ${base}
      where s.source <> 'hellowork' and j.score_details->>'excluded' is null and j.availability <> 'expiree' order by j.score desc limit 45`)]);
  console.log("Rang dans la liste « Offres »");
  console.table([...(await sql`with r as (select id, row_number() over (order by score desc nulls last, coalesce(published_at, first_seen_at) desc) as rang from jobs
        where score_details->>'excluded' is null and status <> 'ignoree')
      select s.source, count(*) filter (where rang <= 30)::int as top30, count(*) filter (where rang <= 200)::int as top200, count(*)::int as total
      from r join job_sources s on s.job_id = r.id group by 1 order by 4 desc`)]);
}
main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(closeDb);

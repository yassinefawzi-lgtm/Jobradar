import { db } from "@/lib/db/client";
import { countBySource, countJobs, listJobs, parseFilters } from "@/lib/db/jobs";
import { OffersView } from "./offers-view";
import { EmptyState, JobCard } from "./ui";

const PAGE_SIZE = 30;
const MAX = 600;

/** Liste filtrable commune aux onglets Offres et Freelance. */
export async function OffersList({ params, freelance = false }: { params: Record<string, string | string[] | undefined>; freelance?: boolean }) {
  const filters = parseFilters({ ...params, track: undefined });
  const f = { ...filters, track: freelance ? ("freelance" as const) : ("emploi" as const) };
  const limit = Math.min(MAX, Math.max(PAGE_SIZE, Number(params.n) || PAGE_SIZE));
  const [jobs, sources, total] = await Promise.all([listJobs(db(), f, limit), countBySource(db(), f), countJobs(db(), f)]);
  return (
    <OffersView basePath={freelance ? "/freelance" : "/offres"} freelance={freelance} filters={filters} sources={sources} total={Math.min(total, MAX)} shown={jobs.length} pageSize={PAGE_SIZE}>
      {jobs.length ? jobs.map((job) => <JobCard key={job.id} job={job} />) : <EmptyState title={freelance ? "Aucune mission dans cette vue." : "Aucune offre dans cette vue."}>Change de vue ou efface les filtres.</EmptyState>}
    </OffersView>
  );
}

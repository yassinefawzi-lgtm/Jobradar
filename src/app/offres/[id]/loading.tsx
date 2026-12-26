export default function Loading() {
  return (
    <main className="mx-auto max-w-5xl space-y-4" aria-busy="true" aria-label="Chargement">
      <div className="skeleton h-9 w-28" />
      <div className="skeleton h-20" />
      <div className="skeleton h-40" />
      <div className="skeleton h-80" />
    </main>
  );
}

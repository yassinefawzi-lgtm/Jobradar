"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="card mx-auto mt-8 max-w-md space-y-3 p-6 text-center">
      <h1 className="text-lg font-semibold">Cette page n&apos;a pas pu se charger</h1>
      <p className="text-sm text-text-2">Souvent une coupure passagère de la base de données. Tes données ne sont pas touchées.</p>
      <button className="btn btn-primary" onClick={reset}>
        Réessayer
      </button>
    </main>
  );
}

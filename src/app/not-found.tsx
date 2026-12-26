import Link from "next/link";

export default function NotFound() {
  return (
    <main className="card mx-auto mt-8 max-w-md space-y-3 p-6 text-center">
      <h1 className="text-lg font-semibold">Page introuvable</h1>
      <p className="text-sm text-text-2">Cette offre n&apos;existe pas ou plus.</p>
      <Link href="/offres" className="btn btn-primary">
        Voir les offres
      </Link>
    </main>
  );
}

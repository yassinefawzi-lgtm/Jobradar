import type { Metadata } from "next";
import { OffersList } from "@/components/offers-page";

export const metadata: Metadata = { title: "Offres" };
export const dynamic = "force-dynamic";

export default async function OffersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Offres</h1>
      <OffersList params={await searchParams} />
    </main>
  );
}

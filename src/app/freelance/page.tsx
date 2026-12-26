import type { Metadata } from "next";
import { OffersList } from "@/components/offers-page";

export const metadata: Metadata = { title: "Freelance" };
export const dynamic = "force-dynamic";

export default async function FreelancePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <main className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-2xl font-semibold">Freelance</h1>
        <p className="text-sm text-text-2">Vraies missions seulement : vente à la commission, mandats et franchises sont dans « Écartées ».</p>
      </header>
      <OffersList params={await searchParams} freelance />
    </main>
  );
}

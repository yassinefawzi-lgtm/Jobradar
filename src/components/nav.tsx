"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { logout } from "@/app/actions";
import { visit } from "./nav-memory";

const MAIN = [
  { href: "/", label: "Aujourd'hui", icon: "M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.5 1.5M7.1 16.9l-1.5 1.5m12.8 0-1.5-1.5M7.1 7.1 5.6 5.6M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" },
  { href: "/offres", label: "Offres", icon: "M4 8h16v11H4zM9 8V5h6v3M4 13h16" },
  { href: "/freelance", label: "Freelance", icon: "M4 6h16v10H4zM2 19h20M9 11l2 2 4-4" },
  { href: "/candidatures", label: "Candidatures", icon: "m4 12 16-8-6 16-3-7z" },
];
const SIDE = [
  { href: "/profil", label: "Profil" },
  { href: "/diagnostic", label: "Synchro" },
];

function Tracker() {
  const path = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => visit(query ? `${path}?${query}` : path), [path, query]);
  return null;
}

export function Nav() {
  const path = usePathname();
  if (path === "/connexion") return null;
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
  const textLink = (l: { href: string; label: string }) => (
    <Link
      key={l.href}
      href={l.href}
      aria-current={active(l.href) ? "page" : undefined}
      className={`rounded-lg px-2.5 py-2 text-sm ${active(l.href) ? "bg-surface-2 font-medium" : "text-text-2 hover:text-text"}`}
    >
      {l.label}
    </Link>
  );
  return (
    <>
      <Suspense>
        <Tracker />
      </Suspense>
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <Link href="/" className="font-semibold">
            JobRadar
          </Link>
          <nav className="hidden gap-1 sm:flex" aria-label="Navigation principale">
            {MAIN.map(textLink)}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <nav className="flex gap-1" aria-label="Réglages">
              {SIDE.map(textLink)}
            </nav>
            <form action={logout}>
              <button className="rounded-lg px-2.5 py-2 text-sm text-muted hover:text-text">Quitter</button>
            </form>
          </div>
        </div>
      </header>
      <nav
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] sm:hidden"
        aria-label="Navigation mobile"
      >
        {MAIN.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active(l.href) ? "page" : undefined}
            className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs ${active(l.href) ? "font-semibold text-accent" : "text-text-2"}`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={l.icon} />
            </svg>
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

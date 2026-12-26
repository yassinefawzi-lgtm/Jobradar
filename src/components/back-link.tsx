"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { cameFromList, lastList, listLabel } from "./nav-memory";

const subscribe = () => () => {};

export function useBackToList() {
  const router = useRouter();
  return () => (cameFromList() ? router.back() : router.push(lastList()));
}

export function BackLink() {
  const back = useBackToList();
  const href = useSyncExternalStore(subscribe, lastList, () => "/offres");
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        back();
      }}
      className="inline-flex min-h-9 items-center text-sm text-accent hover:underline"
    >
      ← {listLabel(href)}
    </Link>
  );
}

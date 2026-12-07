"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useTransition } from "react";

/** Next value per address-bar key; empty or undefined removes the key. */
export type UrlFilterUpdate = Readonly<Record<string, string | undefined>>;

/**
 * Writes table filters to the address bar so the server list and its cards narrow together.
 * Every other param (search, sort, page size) is kept; the page goes back to 1.
 */
export function useUrlFilterParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const apply = useCallback(
    (next: UrlFilterUpdate) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("page");
      for (const [key, value] of Object.entries(next)) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      const query = params.toString();
      startTransition(() => {
        router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
      });
    },
    [pathname, router, searchParams],
  );

  return { apply, pending };
}

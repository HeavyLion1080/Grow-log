"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useReturnToSpot } from "./home-spot";
import { useHomeHref } from "./home-view-memory";

// A tall tap area, so it's easy to hit with gloves on or one hand.
export const navLinkClass = "inline-flex min-h-11 items-center text-sm underline";

/**
 * The Home button at the top of every page but home and unlock (T76). The app added to an
 * iPhone's home screen has no back button, so this is the way home. `app/home-link.test.ts`
 * fails if a page leaves it out. It goes back to the view Home was last on (T182a), and
 * from a batch opened on Home, to that batch (T184).
 */
export function HomeLink() {
  const href = useHomeHref();
  const returnToSpot = useReturnToSpot();
  return (
    <Link href={href} onClick={returnToSpot} className={navLinkClass}>
      Home
    </Link>
  );
}

/** Home and a link back to another page (or `back`, a link of its own), far enough apart for a thumb. */
export function HomeAndBack(props: { href: string; children: ReactNode } | { back: ReactNode }) {
  return (
    <nav aria-label="Page links" className="flex flex-wrap gap-x-6">
      <HomeLink />
      {"back" in props ? (
        props.back
      ) : (
        <Link href={props.href} className={navLinkClass}>
          {props.children}
        </Link>
      )}
    </nav>
  );
}

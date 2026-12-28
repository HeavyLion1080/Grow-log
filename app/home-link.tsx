"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { forgetListView } from "./batches/list-link";
import { useReturnToSpot } from "./home-spot";
import { useHomeHref } from "./home-view-memory";
import { Popup } from "./popup";
import { RefreshButton } from "./refresh-button";
import { tapLinkClass } from "./tap-size";

/** The ones used most in the grow room first. Setup and Import are under Settings. */
const PAGES = [
  ["/today", "Today"],
  ["/batches", "Batches"],
  ["/rooms", "Rooms"],
  ["/weigh", "Weights and heights"],
  ["/photos", "Photos"],
  ["/notes", "Notes"],
  ["/strains", "Strains"],
  ["/phenos/keepers", "Keepers"],
  ["/hunts", "Pheno hunts"],
  ["/breeding", "Breeding"],
  ["/runs", "Runs"],
  ["/schedules", "Schedules"],
  ["/programs", "Feeding and IPM"],
  ["/recipes", "Recipes"],
  ["/settings", "Settings"],
] as const;

/**
 * The Home button, and next to it every other page (T303), at the top of every page but home
 * and unlock (T76). The app added to an iPhone's home screen has no back button, so this is
 * the way home. `app/home-link.test.ts` fails if a page leaves it out. It goes back to the
 * view Home was last on (T182a), and from a batch opened on Home, to that batch (T184).
 */
export function HomeLink() {
  const href = useHomeHref();
  const returnToSpot = useReturnToSpot();
  return (
    <div className="flex items-center gap-x-6">
      <Link href={href} onClick={returnToSpot} className={`${tapLinkClass} text-sm`}>
        Home
      </Link>
      <PagesMenu />
      <RefreshButton />
    </div>
  );
}

/** Every page, one tap away. A batch opened after it doesn't lead back to an old filter of the list. */
function PagesMenu() {
  return (
    <Popup label="Pages" title="Pages" onPick={forgetListView} className="text-left text-sm underline">
      {/* A page with an ID in its link is drawn before its path is known, so the mark comes after. */}
      <Suspense fallback={<PageLinks />}>
        <MarkedPageLinks />
      </Suspense>
    </Popup>
  );
}

function MarkedPageLinks() {
  return <PageLinks path={usePathname()} />;
}

function PageLinks({ path }: { path?: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4">
      {PAGES.map(([href, name]) => (
        <li key={href}>
          <Link
            href={href}
            aria-current={path === href ? "page" : undefined}
            className={`${tapLinkClass} w-full ${path === href ? "font-medium no-underline!" : ""}`}
          >
            {name}
          </Link>
        </li>
      ))}
    </ul>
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
        <Link href={props.href} className={`${tapLinkClass} text-sm`}>
          {props.children}
        </Link>
      )}
    </nav>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";

// A tall tap area, so it's easy to hit with gloves on or one hand.
export const navLinkClass = "inline-flex min-h-11 items-center text-sm underline";

/**
 * The Home button at the top of every page but home and unlock (T76). The app added to an
 * iPhone's home screen has no back button, so this is the way home. `app/home-link.test.ts`
 * fails if a page leaves it out.
 */
export function HomeLink() {
  return (
    <Link href="/" className={navLinkClass}>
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

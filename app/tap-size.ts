/**
 * A link's tap area, at least 44 px tall (T209), Apple's smallest comfortable tap size, so it's
 * easy to hit with gloves on or one hand. Buttons get theirs from `app/globals.css`, but a link is
 * inline, so every `<Link>` and `<a>` uses this; `app/tap-size.test.ts` fails if one doesn't.
 * Kept out of the "use client" files, so server pages read it as a string.
 */
export const tapLinkClass = "inline-flex min-h-11 max-w-full items-center underline";

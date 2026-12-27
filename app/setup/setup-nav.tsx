"use client";

import Link from "next/link";
import { useState, type MouseEvent } from "react";
import { tapLinkClass } from "../tap-size";
import { stillTyped } from "../typed-forms";

/** The boxes React controls always look untouched to `stillTyped`: a pop's count and Add phenos' numbers. */
const hasTypedCount = (form: HTMLFormElement) =>
  [...form.querySelectorAll<HTMLInputElement>("input[name=count], input[name=numbers]")].some(
    (box) => box.value.trim() !== "",
  );

/**
 * Back and on to the next step. It asks first if a form on the page holds typing that wasn't
 * saved, e.g. a room typed in but not added. `key` it by step, so the question goes with it.
 */
export function SetupNav({ back, next }: { back: string; next?: { href: string; label: string } }) {
  const [askedHref, setAskedHref] = useState<string>();
  const check = (href: string) => (e: MouseEvent) => {
    // Only this page's forms: Next keeps the last pages that were left, hidden, with their typing.
    const forms = [...(e.currentTarget.closest("main")?.querySelectorAll("form") ?? [])];
    if (stillTyped(forms).length === 0 && !forms.some(hasTypedCount)) return;
    e.preventDefault();
    setAskedHref(href);
  };
  return (
    <div className="flex flex-col gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
      {askedHref && (
        <div role="alert" className="flex flex-col text-amber-700 dark:text-amber-500">
          <p>What you typed isn&apos;t added yet. Add it first, or go on without it.</p>
          <Link href={askedHref} className={tapLinkClass}>
            Go on without it
          </Link>
        </div>
      )}
      <nav aria-label="Setup" className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link href={back} onClick={check(back)} className={tapLinkClass}>
          Back
        </Link>
        {next && (
          <Link href={next.href} onClick={check(next.href)} className={`${tapLinkClass} font-medium`}>
            {next.label}
          </Link>
        )}
      </nav>
    </div>
  );
}

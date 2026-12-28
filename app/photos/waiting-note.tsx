"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { tapLinkClass } from "@/app/tap-size";
import { countWaiting } from "./waiting";

/** Says on Today that photos still wait on this device (T319), so none are forgotten. */
export function WaitingPhotos() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    countWaiting().then(setCount, () => {});
  }, []);
  if (count === 0) return null;
  return (
    <p>
      {count === 1 ? "1 photo is" : `${count} photos are`} only on this device, not saved yet.{" "}
      <Link href="/photos" className={tapLinkClass}>Sort and send</Link>
    </p>
  );
}

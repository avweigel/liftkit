"use client";

import { useEffect, useState } from "react";

// a hairline horizon with the sun on it. the sun's place is the time of
// day: the left end is 4 am, when the alarm goes, the right end is 10 pm.
// it moves while the app is open, slowly enough that you only notice
// when you come back to it.
const DAY_START = 4;
const DAY_END = 22;

function position(d: Date): number {
  const h = d.getHours() + d.getMinutes() / 60;
  return Math.max(0, Math.min(1, (h - DAY_START) / (DAY_END - DAY_START)));
}

export function Horizon({ className = "" }: { className?: string }) {
  // the server doesn't know the phone's clock, so the sun starts at the
  // left and slides into place after mount
  const [at, setAt] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAt(position(new Date()));
    const id = setInterval(() => setAt(position(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className={`horizon ${className}`} aria-hidden>
      <span className="horizon-sun" style={{ left: `${4 + at * 92}%` }} />
    </div>
  );
}

"use client";

import * as React from "react";

/** Current unix time in seconds, ticking every second until it reaches `until`. */
export function useNowSeconds(until = Infinity) {
  const [now, setNow] = React.useState(() => Math.floor(Date.now() / 1000));
  const reached = now >= until;
  React.useEffect(() => {
    if (reached) return;
    const t = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [reached]);
  return now;
}

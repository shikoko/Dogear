import { useCallback, useState } from "react";

/** How far a job is, from 0 to 1. Installers don't say, so it slows down towards 0.92 at about their pace. */
export function useProgress() {
  const [done, setDone] = useState(0);
  const run = useCallback(async (size: number, job: () => Promise<void>) => {
    const expected = 2500 + size / 8000;
    const started = performance.now();
    setDone(0);
    const timer = setInterval(() => setDone(0.92 * (1 - Math.exp((-3 * (performance.now() - started)) / expected))), 80);
    try {
      await job();
    } finally {
      clearInterval(timer);
    }
    setDone(1);
    // Long enough to be seen.
    await new Promise((resolve) => setTimeout(resolve, 450));
  }, []);
  return { done, run };
}

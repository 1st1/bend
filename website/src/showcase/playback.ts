import { useEffect, useRef } from "react";

export type Playback = {
  signal: AbortSignal;
  reduced: boolean;
  wait(ms: number): Promise<void>;
};

// One owner for interruption, including unmount and starting a second run.
export function usePlayback() {
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  return async (perform: (play: Playback) => Promise<void>) => {
    current.current?.abort();
    const run = new AbortController(),
      { signal } = run;
    current.current = run;
    const stop = () => run.abort();
    window.addEventListener("pointerdown", stop, { signal, capture: true });
    window.addEventListener("keydown", stop, { signal, capture: true });
    window.addEventListener("blur", stop, { signal });
    window.addEventListener("resize", stop, { signal });
    document.addEventListener("visibilitychange", stop, { signal });
    function wait(ms: number) {
      signal.throwIfAborted();
      return new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          signal.removeEventListener("abort", cancel);
          resolve();
        }, ms);
        function cancel() {
          clearTimeout(timer);
          reject(signal.reason);
        }
        signal.addEventListener("abort", cancel, { once: true });
      });
    }
    try {
      await perform({
        signal,
        wait,
        reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
    } catch (error) {
      if (!signal.aborted) throw error;
    } finally {
      run.abort();
      if (current.current === run) current.current = null;
    }
  };
}

export async function typeText(
  play: Playback,
  text: string,
  write: (value: string) => void,
) {
  if (play.reduced) {
    write(text);
    return;
  }
  let value = "";
  for (const char of text) {
    if (value)
      await play.wait(value.endsWith("/") ? 155 : 58 + (value.length % 3) * 17);
    value += char;
    write(value);
  }
}

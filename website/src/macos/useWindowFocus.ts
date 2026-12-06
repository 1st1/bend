import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

export function useWindowFocus(shell: RefObject<HTMLElement | null>) {
  const [windowKey, setWindowKey] = useState(() => !document.hidden);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setWindowKey(document.hasFocus() && !document.hidden),
      );
    };
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  useLayoutEffect(() => {
    const root = shell.current!;
    const focus = () => {
      if (
        document.activeElement !== document.body &&
        !document.activeElement?.contains(root)
      )
        return;
      root.dataset.initialFocus = "";
      root.focus({ preventScroll: true });
    };
    focus();
    // Fragment navigation can reset focus after React mounts (notably Firefox).
    let frame = 0;
    const afterNavigation = () => {
      cancelAnimationFrame(frame);
      if (document.getElementById(location.hash.slice(1))?.contains(root))
        frame = requestAnimationFrame(focus);
    };
    window.addEventListener("pageshow", afterNavigation);
    window.addEventListener("hashchange", afterNavigation);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pageshow", afterNavigation);
      window.removeEventListener("hashchange", afterNavigation);
    };
  }, []);
  return windowKey;
}

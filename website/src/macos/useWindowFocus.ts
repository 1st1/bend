import { useLayoutEffect, type RefObject } from "react";

// DOM focus is only for keyboard input; the window server owns key appearance.
export function useWindowFocus(shell: RefObject<HTMLElement | null>, initiallyKey:boolean) {
  useLayoutEffect(() => {
    const root = shell.current!;
    const focus = () => {
      if (
        document.activeElement !== document.body &&
        !document.activeElement?.contains(root)
      )
        return;
      root.focus({ preventScroll: true });
    };
    if(initiallyKey)focus();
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
}

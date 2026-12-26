import { useEffect } from "react";

/** The landing text in index.html belongs to the signed-out home page only. */
export function useLandingVisibility(inApp: boolean) {
  useEffect(() => {
    document.documentElement.classList.toggle("no-landing", inApp);
  }, [inApp]);
}

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

export default function SmoothScroll() {
  useEffect(() => {
    const lenis = new Lenis({
      autoRaf: true,
      smoothWheel: true,
      lerp: 0.1,
    });

    // Clean up when React unmounts this component.
    return () => {
      lenis.destroy();
    };
  }, []);

  return null;
}
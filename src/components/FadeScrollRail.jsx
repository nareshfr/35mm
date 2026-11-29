import { useCallback, useEffect, useRef, useState } from "react";

const MASK_BOTH =
  "linear-gradient(to right, transparent 0%, black 7%, black 88%, transparent 100%)";
const MASK_RIGHT =
  "linear-gradient(to right, black 0%, black 88%, transparent 100%)";
const MASK_LEFT =
  "linear-gradient(to right, transparent 0%, black 7%, black 100%)";

/**
 * Reusable horizontal scroll container that dynamically applies CSS mask-image
 * left/right edge fades based on live scroll position and container width.
 */
export default function FadeScrollRail({
  children,
  className = "",
  onRailNode = null,
  style,
  ...rest
}) {
  const localRef = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const setRefs = useCallback(
    (node) => {
      localRef.current = node;
      onRailNode?.(node);
    },
    [onRailNode]
  );

  const updateEdges = useCallback(() => {
    const el = localRef.current;
    if (!el) return;
    const { scrollLeft, clientWidth, scrollWidth } = el;
    const canLeft = scrollLeft > 2;
    const canRight = scrollLeft + clientWidth < scrollWidth - 2;
    setEdges((prev) =>
      prev.left === canLeft && prev.right === canRight
        ? prev
        : { left: canLeft, right: canRight }
    );
  }, []);

  useEffect(() => {
    const el = localRef.current;
    if (!el) return undefined;

    const rafId = requestAnimationFrame(updateEdges);
    el.addEventListener("scroll", updateEdges, { passive: true });
    window.addEventListener("resize", updateEdges);

    let ro = null;
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(updateEdges);
      ro.observe(el);
    }

    let mo = null;
    if (typeof MutationObserver === "function") {
      mo = new MutationObserver(updateEdges);
      mo.observe(el, { childList: true });
    }

    return () => {
      cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", updateEdges);
      window.removeEventListener("resize", updateEdges);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [updateEdges]);

  const maskValue =
    edges.left && edges.right
      ? MASK_BOTH
      : edges.right
      ? MASK_RIGHT
      : edges.left
      ? MASK_LEFT
      : "none";

  return (
    <div
      ref={setRefs}
      className={className}
      style={{
        ...style,
        maskImage: maskValue,
        WebkitMaskImage: maskValue,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}

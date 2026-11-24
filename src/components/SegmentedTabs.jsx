import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";

/**
 * Reusable SegmentedTabs with spring-sliding active pill indicator
 * Physics match dock: transition: transform 320ms cubic-bezier(0.34, 1.35, 0.64, 1), width 320ms cubic-bezier(0.34, 1.35, 0.64, 1)
 */
export default function SegmentedTabs({
  options = [],
  value,
  active,
  onChange,
  className = "",
  containerClassName = "",
  itemClassName = "",
  pillClassName = "",
  pillStyle,
  size = "md", // 'xs' | 'sm' | 'md' | 'lg'
  fullWidth = false,
  ariaLabel = "Segmented tabs",
}) {
  const containerRef = useRef(null);
  const itemRefs = useRef({});
  const [indicator, setIndicator] = useState(null);

  // Support both 'value' and 'active' prop aliases
  const activeValue = value !== undefined ? value : active;

  // Normalized options
  const items = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === "string" || typeof opt === "number") {
        return { id: String(opt), label: String(opt) };
      }
      return {
        id: String(opt.id ?? opt.value ?? opt.label),
        label: opt.label ?? opt.name ?? opt.id ?? opt.value,
        icon: opt.icon,
        badge: opt.badge,
        disabled: Boolean(opt.disabled),
      };
    });
  }, [options]);

  // Reduced motion preference
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window !== "undefined") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Measure active element relative to container
  const updateIndicator = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const currentId = String(activeValue);
    const activeEl = itemRefs.current[currentId];
    if (!activeEl) {
      setIndicator(null);
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeEl.getBoundingClientRect();

    setIndicator({
      left: activeRect.left - containerRect.left + container.scrollLeft,
      top: activeRect.top - containerRect.top + container.scrollTop,
      width: activeRect.width,
      height: activeRect.height,
    });
  }, [activeValue]);

  useLayoutEffect(() => {
    updateIndicator();
  }, [updateIndicator, items]);

  useEffect(() => {
    const handleResize = () => updateIndicator();
    window.addEventListener("resize", handleResize);

    const container = containerRef.current;
    if (container) {
      container.addEventListener("scroll", handleResize, { passive: true });
    }

    let ro;
    if (typeof ResizeObserver !== "undefined" && container) {
      ro = new ResizeObserver(() => updateIndicator());
      ro.observe(container);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      if (container) {
        container.removeEventListener("scroll", handleResize);
      }
      if (ro) ro.disconnect();
    };
  }, [updateIndicator]);

  // Size variations
  const sizeClasses = useMemo(() => {
    switch (size) {
      case "xs":
        return "px-2.5 py-0.5 text-[11px]";
      case "sm":
        return "px-3 py-1 text-xs";
      case "lg":
        return "px-5 py-2.5 text-sm sm:text-base";
      case "md":
      default:
        return "px-3.5 py-1.5 text-xs sm:px-5 sm:py-2 sm:text-sm";
    }
  }, [size]);

  const iconSizeClasses = useMemo(() => {
    switch (size) {
      case "xs":
      case "sm":
        return "h-3 w-3";
      case "lg":
        return "h-4 w-4 sm:h-5 sm:w-5";
      case "md":
      default:
        return "h-3.5 w-3.5 sm:h-4 sm:w-4";
    }
  }, [size]);

  return (
    <nav
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex items-center gap-1 rounded-full border border-[var(--mv-border)] bg-[var(--mv-card)]/90 backdrop-blur-md p-1 shadow-none overflow-x-auto no-scrollbar scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${
        fullWidth ? "w-full justify-stretch" : "w-fit max-w-full"
      } ${containerClassName} ${className}`}
    >
      {/* Sliding Active Pill Indicator */}
      {indicator && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-0 select-none overflow-hidden"
          style={{
            transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
            width: `${indicator.width}px`,
            height: `${indicator.height}px`,
            transition: reducedMotion
              ? "none"
              : "transform 320ms cubic-bezier(0.34, 1.35, 0.64, 1), width 320ms cubic-bezier(0.34, 1.35, 0.64, 1), height 320ms cubic-bezier(0.34, 1.35, 0.64, 1)",
          }}
        >
          <div
            className={`h-full w-full rounded-full shadow-xs border border-white/15 dark:border-white/10 ${pillClassName}`}
            style={{
              background: pillStyle?.background || "var(--mv-active-bg, var(--mv-accent))",
              ...pillStyle,
            }}
          />
        </div>
      )}

      {/* Tab Buttons */}
      {items.map((item) => {
        const isActive = String(activeValue) === item.id;
        const Icon = item.icon;

        return (
          <button
            key={item.id}
            ref={(el) => {
              if (el) itemRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={typeof item.label === "string" ? item.label : item.id}
            disabled={item.disabled}
            onClick={() => {
              if (onChange && !item.disabled) {
                onChange(item.id);
              }
            }}
            className={`relative z-10 shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full whitespace-nowrap transition-colors duration-200 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--mv-accent)] cursor-pointer select-none ${
              fullWidth ? "flex-1" : ""
            } ${sizeClasses} ${
              isActive
                ? "text-[var(--mv-active-text)] font-semibold"
                : "text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:bg-black/5 dark:hover:bg-white/5 font-medium"
            } ${itemClassName} ${isActive && !indicator ? "shadow-xs" : ""}`}
            style={
              isActive && !indicator
                ? {
                    background:
                      pillStyle?.background || "var(--mv-active-bg, var(--mv-accent))",
                  }
                : undefined
            }
          >
            {Icon && <Icon className={iconSizeClasses} aria-hidden="true" />}
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge !== null && (
              <span className="ml-1 text-[10px] opacity-80 tabular-nums">
                ({item.badge})
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

export { SegmentedTabs };

const OBVIOUSLY_WIDE_FONT =
  '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif';

/**
 * Tactile 3D monochrome satin-embossed 35MM brand wordmark (single-line across mobile & desktop).
 * Keeps depth cast shadow strictly between `3` (front) and `5` (back),
 * while overlapping the second `M` onto the first `M`'s right stem (-ml-[0.34em])
 * so both fuse into a single shared stem with zero gap.
 */
export default function BrandLogo({
  forceDark = false,
  sizeClass = "text-[16px] md:text-[18px] lg:text-[20px]",
  className = "",
}) {
  const satinGradient = forceDark
    ? "bg-gradient-to-b from-[#ffffff] via-[#e4e2dd] to-[#a8a29e]"
    : "bg-gradient-to-b from-[#3f3f46] via-[#18181b] to-[#09090b] dark:from-[#ffffff] dark:via-[#e4e2dd] dark:to-[#a8a29e]";

  // Zero net horizontal box shift so overlap values act directly on glyph advance
  const baseGlyph = `inline-block relative bg-clip-text text-transparent px-[0.07em] py-[0.05em] -mx-[0.07em] select-none transition-all duration-300 ${satinGradient}`;

  // Depth cast shadow strictly separating `3` (in front) over `5` (behind) in dark mode only
  const threeOverlapShadow = forceDark
    ? "drop-shadow-[2px_1px_3px_rgba(0,0,0,0.85)]"
    : "dark:drop-shadow-[2px_1px_3px_rgba(0,0,0,0.85)]";

  const groundedShadow = forceDark
    ? "drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
    : "dark:drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]";

  const fontStyle = {
    fontFamily: OBVIOUSLY_WIDE_FONT,
    fontWeight: 900,
    fontStyle: "italic",
  };

  return (
    <span
      aria-label="35MM"
      style={fontStyle}
      className={`group inline-flex select-none overflow-visible transition-all duration-300 hover:drop-shadow-[0_0_8px_rgba(225,29,72,0.35)] ${groundedShadow} ${className}`}
    >
      <span
        className={`inline-flex items-baseline leading-none tracking-[-0.03em] whitespace-nowrap overflow-visible pr-1 ${sizeClass}`}
      >
        <span className="inline-flex items-baseline -mr-[0.06em]">
          <span className={`${baseGlyph} z-30 -mr-[0.16em] ${threeOverlapShadow}`}>
            3
          </span>
          <span className={`${baseGlyph} z-20`}>5</span>
        </span>
        <span className="inline-flex items-baseline z-10">
          <span className={baseGlyph}>M</span>
          <span className={`${baseGlyph} -ml-[0.34em]`}>M</span>
        </span>
      </span>
    </span>
  );
}

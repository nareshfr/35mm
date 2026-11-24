import { useState, useMemo } from "react";
import { ArrowRight } from "lucide-react";
import GalaxyIcon from "./GalaxyIcon";

/**
 * 35mm Film-Emulsion Palette for Chord Genres
 */
const GENRE_COLORS = [
  { stroke: "#6366f1", fill: "#818cf8", light: "rgba(129, 140, 248, 0.28)" }, // Sci-Fi (Indigo)
  { stroke: "#e11d48", fill: "#f43f5e", light: "rgba(244, 63, 94, 0.28)" },   // Drama (Amaranth/Rose)
  { stroke: "#0284c7", fill: "#38bdf8", light: "rgba(56, 189, 248, 0.28)" },   // Mystery (Cyan)
  { stroke: "#9333ea", fill: "#c084fc", light: "rgba(192, 132, 252, 0.28)" },  // Cyberpunk/Fantasy (Purple)
  { stroke: "#d97706", fill: "#fbbf24", light: "rgba(251, 191, 36, 0.28)" },   // Action/Adventure (Amber)
  { stroke: "#059669", fill: "#34d399", light: "rgba(52, 211, 153, 0.28)" },   // Animation (Emerald)
  { stroke: "#ea580c", fill: "#fb923c", light: "rgba(251, 146, 60, 0.28)" },   // Crime/Thriller (Orange)
  { stroke: "#64748b", fill: "#94a3b8", light: "rgba(148, 163, 184, 0.28)" },  // Other (Slate)
];

/**
 * Pure SVG Chord & Ribbon Math Engine
 */
function computeChordLayout(matrix, options = {}) {
  const {
    padAngle = 0.045,
    outerRadius = 196,
    innerRadius = 182,
    ribbonRadius = 176,
  } = options;

  const N = matrix.length;
  if (N === 0) return { groups: [], chords: [] };

  // Calculate row sums & total matrix weight
  const rowSums = matrix.map((row) => row.reduce((sum, v) => sum + v, 0));
  const totalWeight = rowSums.reduce((sum, v) => sum + v, 0);

  if (totalWeight === 0) return { groups: [], chords: [] };

  const totalPad = N * padAngle;
  const availableAngle = Math.PI * 2 - totalPad;

  // Build outer arc groups
  let currentAngle = -Math.PI / 2; // start at top (12 o'clock)
  const groups = [];
  const subAngles = Array.from({ length: N }, () => new Array(N));

  for (let i = 0; i < N; i++) {
    const rowSum = rowSums[i];
    const span = (rowSum / totalWeight) * availableAngle;
    const startAngle = currentAngle;
    const endAngle = startAngle + span;

    groups.push({
      index: i,
      startAngle,
      endAngle,
      value: rowSum,
    });

    // Subdivide arc space across target connections j
    let currentSub = startAngle;
    for (let j = 0; j < N; j++) {
      const weight = matrix[i][j];
      const subSpan = rowSum > 0 ? (weight / rowSum) * span : 0;
      subAngles[i][j] = {
        start: currentSub,
        end: currentSub + subSpan,
      };
      currentSub += subSpan;
    }

    currentAngle = endAngle + padAngle;
  }

  // Build inner ribbons (chords)
  const chords = [];
  for (let i = 0; i < N; i++) {
    for (let j = i; j < N; j++) {
      const weight = matrix[i][j];
      if (weight <= 0) continue;

      const sourceSub = subAngles[i][j];
      const targetSub = subAngles[j][i];

      chords.push({
        source: i,
        target: j,
        weight,
        sourceStart: sourceSub.start,
        sourceEnd: sourceSub.end,
        targetStart: targetSub.start,
        targetEnd: targetSub.end,
        isSelf: i === j,
      });
    }
  }

  return {
    groups,
    chords,
    outerRadius,
    innerRadius,
    ribbonRadius,
  };
}

/**
 * Generate SVG Path for Outer Ring Arc
 */
function createArcPath(startAngle, endAngle, innerRadius, outerRadius) {
  const p1 = { x: outerRadius * Math.cos(startAngle), y: outerRadius * Math.sin(startAngle) };
  const p2 = { x: outerRadius * Math.cos(endAngle), y: outerRadius * Math.sin(endAngle) };
  const p3 = { x: innerRadius * Math.cos(endAngle), y: innerRadius * Math.sin(endAngle) };
  const p4 = { x: innerRadius * Math.cos(startAngle), y: innerRadius * Math.sin(startAngle) };
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;

  return `M ${p1.x} ${p1.y} A ${outerRadius} ${outerRadius} 0 ${largeArc} 1 ${p2.x} ${p2.y} L ${p3.x} ${p3.y} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${p4.x} ${p4.y} Z`;
}

/**
 * Generate SVG Path for Inner Ribbon (Chord)
 */
function createRibbonPath(chord, r) {
  const { sourceStart, sourceEnd, targetStart, targetEnd, isSelf } = chord;

  const s0 = { x: r * Math.cos(sourceStart), y: r * Math.sin(sourceStart) };
  const s1 = { x: r * Math.cos(sourceEnd), y: r * Math.sin(sourceEnd) };
  const sLarge = sourceEnd - sourceStart > Math.PI ? 1 : 0;

  if (isSelf) {
    // Teardrop loop towards center for single-genre titles
    const mid = (sourceStart + sourceEnd) / 2;
    const loopRadius = r * 0.44;
    const cx = loopRadius * Math.cos(mid);
    const cy = loopRadius * Math.sin(mid);

    return `M ${s0.x} ${s0.y} A ${r} ${r} 0 ${sLarge} 1 ${s1.x} ${s1.y} Q ${cx} ${cy} ${s0.x} ${s0.y} Z`;
  }

  const t0 = { x: r * Math.cos(targetStart), y: r * Math.sin(targetStart) };
  const t1 = { x: r * Math.cos(targetEnd), y: r * Math.sin(targetEnd) };
  const tLarge = targetEnd - targetStart > Math.PI ? 1 : 0;

  // D3 Ribbon formula: smooth quadratic Bezier crossing through origin (0, 0)
  return `M ${s0.x} ${s0.y} A ${r} ${r} 0 ${sLarge} 1 ${s1.x} ${s1.y} Q 0 0 ${t0.x} ${t0.y} A ${r} ${r} 0 ${tLarge} 1 ${t1.x} ${t1.y} Q 0 0 ${s0.x} ${s0.y} Z`;
}

export default function TasteChordDiagram({ chordData, onExplore, onSelectGenre }) {
  const [hoveredArc, setHoveredArc] = useState(null);
  const [hoveredChord, setHoveredChord] = useState(null);

  const { genres, matrix, genreStats, rawPairs } = chordData || {};

  // Compute geometry
  const layout = useMemo(() => {
    if (!matrix || matrix.length < 2) return null;
    return computeChordLayout(matrix, {
      outerRadius: 188,
      innerRadius: 174,
      ribbonRadius: 168,
      padAngle: 0.045,
    });
  }, [matrix]);

  // Get sample titles for hovered chord pairing
  const sampleTitles = useMemo(() => {
    if (!hoveredChord || !rawPairs) return [];
    const { source, target } = hoveredChord;
    const matches = rawPairs.filter(
      (p) =>
        (p.source === source && p.target === target) ||
        (p.source === target && p.target === source)
    );
    return Array.from(new Set(matches.map((m) => m.title))).slice(0, 3);
  }, [hoveredChord, rawPairs]);

  // Empty state if insufficient data
  if (!layout || !genres || genres.length < 2) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--mv-border)] bg-[var(--mv-bg)] p-10 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--mv-accent-bg)] text-[var(--mv-accent-deep)]">
          <GalaxyIcon className="h-6 w-6" />
        </div>
        <h4 className="mt-4 text-sm font-bold text-[var(--mv-text)]">
          Not Enough Taste Data Yet
        </h4>
        <p className="mt-1.5 max-w-sm text-xs text-[var(--mv-muted)]">
          Watch and log at least 2 titles across different genres in your Library to generate your interactive Taste DNA Chord Diagram.
        </p>
        {onExplore && (
          <button
            type="button"
            onClick={onExplore}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--mv-accent)] px-4 py-2 text-xs font-semibold text-[var(--mv-active-text)] shadow-sm hover:opacity-90 transition-all"
          >
            <span>Explore Library</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  const { groups, chords, innerRadius, outerRadius, ribbonRadius } = layout;

  // Active inspector info
  const activeArcInfo = hoveredArc !== null ? genreStats?.[hoveredArc] : null;
  const activeChordInfo = hoveredChord !== null ? hoveredChord : null;

  return (
    <div className="relative flex flex-col items-center w-full">
      {/* SVG Canvas */}
      <div className="relative w-full max-w-[300px] sm:max-w-[420px] mx-auto aspect-square overflow-visible">
        <svg
          viewBox="-330 -330 660 660"
          className="h-full w-full select-none overflow-visible"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            {/* Ambient center radial glow */}
            <radialGradient id="centerGlow" cx="0" cy="0" r="1">
              <stop offset="0%" stopColor="var(--mv-accent-deep)" stopOpacity="0.08" />
              <stop offset="60%" stopColor="var(--mv-accent)" stopOpacity="0.02" />
              <stop offset="100%" stopColor="transparent" stopOpacity="0" />
            </radialGradient>

            {/* Linear gradients for ribbons */}
            {chords.map((chord) => {
              const srcColor = GENRE_COLORS[chord.source % GENRE_COLORS.length];
              const tgtColor = GENRE_COLORS[chord.target % GENRE_COLORS.length];
              const gradId = `ribbonGrad-${chord.source}-${chord.target}`;
              return (
                <linearGradient
                  key={gradId}
                  id={gradId}
                  gradientUnits="userSpaceOnUse"
                  x1={ribbonRadius * Math.cos(chord.sourceStart)}
                  y1={ribbonRadius * Math.sin(chord.sourceStart)}
                  x2={ribbonRadius * Math.cos(chord.targetStart)}
                  y2={ribbonRadius * Math.sin(chord.targetStart)}
                >
                  <stop offset="0%" stopColor={srcColor.fill} stopOpacity="0.85" />
                  <stop offset="100%" stopColor={tgtColor.fill} stopOpacity="0.85" />
                </linearGradient>
              );
            })}
          </defs>

          {/* Central subtle backdrop circle */}
          <circle cx="0" cy="0" r={ribbonRadius} fill="url(#centerGlow)" pointerEvents="none" />
          <circle
            cx="0"
            cy="0"
            r={ribbonRadius}
            fill="none"
            stroke="var(--mv-border)"
            strokeWidth="0.75"
            strokeDasharray="3 3"
            opacity="0.35"
          />

          {/* Inner Ribbons (Chords) */}
          <g className="chords-layer">
            {chords.map((chord, idx) => {
              const srcColor = GENRE_COLORS[chord.source % GENRE_COLORS.length];
              const isHovered =
                hoveredChord?.source === chord.source &&
                hoveredChord?.target === chord.target;

              const isConnectedToArc =
                hoveredArc !== null &&
                (chord.source === hoveredArc || chord.target === hoveredArc);

              let opacity = 0.28;
              if (hoveredChord !== null) {
                opacity = isHovered ? 0.9 : 0.04;
              } else if (hoveredArc !== null) {
                opacity = isConnectedToArc ? 0.8 : 0.04;
              }

              const path = createRibbonPath(chord, ribbonRadius);
              const gradId = `ribbonGrad-${chord.source}-${chord.target}`;

              return (
                <path
                  key={`chord-${chord.source}-${chord.target}-${idx}`}
                  d={path}
                  fill={chord.isSelf ? srcColor.fill : `url(#${gradId})`}
                  stroke={chord.isSelf ? srcColor.stroke : "rgba(255, 255, 255, 0.15)"}
                  strokeWidth={isHovered ? 1.5 : isConnectedToArc ? 1 : 0.5}
                  opacity={opacity}
                  className="cursor-pointer transition-all duration-200"
                  onMouseEnter={() => {
                    setHoveredChord(chord);
                    setHoveredArc(null);
                  }}
                  onMouseLeave={() => setHoveredChord(null)}
                />
              );
            })}
          </g>

          {/* Outer Ring Arcs */}
          <g className="arcs-layer">
            {groups.map((group) => {
              const color = GENRE_COLORS[group.index % GENRE_COLORS.length];
              const isHovered = hoveredArc === group.index;
              const isConnectedToHoveredChord =
                hoveredChord !== null &&
                (hoveredChord.source === group.index || hoveredChord.target === group.index);

              const isConnectedToHoveredArc =
                hoveredArc !== null &&
                matrix[hoveredArc][group.index] > 0;

              let arcOpacity = 0.95;
              if (hoveredArc !== null) {
                arcOpacity = isHovered ? 1 : isConnectedToHoveredArc ? 0.85 : 0.2;
              } else if (hoveredChord !== null) {
                arcOpacity = isConnectedToHoveredChord ? 1 : 0.2;
              }

              const arcPath = createArcPath(
                group.startAngle,
                group.endAngle,
                innerRadius,
                outerRadius
              );

              // Label placement
              const midAngle = (group.startAngle + group.endAngle) / 2;
              const labelRadius = outerRadius + 16;
              const lx = labelRadius * Math.cos(midAngle);
              const ly = labelRadius * Math.sin(midAngle);
              const textAnchor =
                Math.cos(midAngle) > 0.05
                  ? "start"
                  : Math.cos(midAngle) < -0.05
                  ? "end"
                  : "middle";

              const genreName = genres[group.index];
              const stat = genreStats?.[group.index];

              return (
                <g key={`group-${group.index}`}>
                  <path
                    d={arcPath}
                    fill={color.fill}
                    stroke={isHovered ? "#ffffff" : color.stroke}
                    strokeWidth={isHovered ? 2 : 1}
                    opacity={arcOpacity}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => {
                      setHoveredArc(group.index);
                      setHoveredChord(null);
                    }}
                    onMouseLeave={() => setHoveredArc(null)}
                  />

                  {/* Clean Genre Label */}
                  <g
                    transform={`translate(${lx}, ${ly})`}
                    className="cursor-pointer pointer-events-none transition-opacity duration-200"
                    style={{ opacity: arcOpacity }}
                  >
                    <text
                      textAnchor={textAnchor}
                      dominantBaseline="central"
                      className="text-[11px] font-bold fill-[var(--mv-text)]"
                    >
                      {genreName}
                    </text>
                    <text
                      textAnchor={textAnchor}
                      dy="13"
                      className="text-[9px] font-medium fill-[var(--mv-muted)]"
                    >
                      {stat ? `${stat.titlesCount} (${stat.percentage}%)` : ""}
                    </text>
                  </g>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Dynamic Center Inspector Card (Only visible on hover to leave ribbons unobstructed) */}
        {(activeArcInfo || activeChordInfo) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center animate-in fade-in duration-150">
            <div className="flex max-w-[160px] sm:max-w-[200px] flex-col items-center justify-center rounded-2xl border border-[var(--mv-border)] bg-[var(--mv-card)]/95 px-3 py-2 sm:px-3.5 sm:py-2.5 text-center shadow-xl backdrop-blur-md transition-all duration-200">
              {activeArcInfo ? (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                    Primary Genre
                  </span>
                  <span className="mt-0.5 text-xs font-bold text-[var(--mv-text)]">
                    {activeArcInfo.genre}
                  </span>
                  <span className="mt-1 text-[11px] font-semibold text-amber-400">
                    {activeArcInfo.titlesCount} titles ({activeArcInfo.percentage}%)
                  </span>
                  {activeArcInfo.topConnected.length > 0 && (
                    <span className="mt-1 line-clamp-1 text-[9px] text-[var(--mv-muted)]">
                      Pairs with: {activeArcInfo.topConnected[0].genre} ({activeArcInfo.topConnected[0].count})
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--mv-accent-deep)]">
                    Co-Occurrence
                  </span>
                  <span className="mt-0.5 text-xs font-bold text-[var(--mv-text)]">
                    {genres[activeChordInfo.source]}{" "}
                    {activeChordInfo.isSelf ? "(Single)" : `× ${genres[activeChordInfo.target]}`}
                  </span>
                  <span className="mt-1 text-[11px] font-semibold text-emerald-400">
                    {activeChordInfo.weight} {activeChordInfo.weight === 1 ? "shared title" : "shared titles"}
                  </span>
                  {sampleTitles.length > 0 && (
                    <span className="mt-1 line-clamp-1 text-[9px] text-[var(--mv-muted)]">
                      e.g. {sampleTitles.join(", ")}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Genre Filter & Co-occurrence Legend */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
        {genreStats?.map((item, idx) => {
          const color = GENRE_COLORS[idx % GENRE_COLORS.length];
          const isSelected = hoveredArc === idx;
          return (
            <button
              key={item.genre}
              type="button"
              onClick={() => onSelectGenre?.(item.genre)}
              onMouseEnter={() => setHoveredArc(idx)}
              onMouseLeave={() => setHoveredArc(null)}
              className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-semibold transition-all cursor-pointer ${
                isSelected
                  ? "border-white/40 bg-[var(--mv-accent-bg)] text-[var(--mv-text)] shadow-xs scale-105"
                  : "border-[var(--mv-border)] bg-[var(--mv-card)] text-[var(--mv-muted)] hover:text-[var(--mv-text)] hover:border-[var(--mv-accent)]/50"
              }`}
              title={`Explore ${item.genre} in 3D Galaxy`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: color.fill }}
              />
              <span>{item.genre}</span>
              <span className="text-[9px] sm:text-[10px] opacity-60 tabular-nums">{item.titlesCount}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

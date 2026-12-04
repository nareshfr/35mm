import { useState } from "react";

/**
 * Responsive SVG Dual-Layer Radar Chart
 *
 * Plots 6 normalized genre affinity vertices for the current user (Rose)
 * and the compared friend (Cyan). Includes hover tooltips and minimal legend.
 */
export default function FusionRadarChart({
  data = [],
  userName = "You",
  friendName = "Friend",
}) {
  const [hoveredIndex, setHoveredIndex] = useState(null);

  if (!Array.isArray(data) || data.length === 0) {
    return (
      <div className="flex h-72 w-full items-center justify-center text-xs text-[var(--mv-muted)]">
        Insufficient genre metrics for radar projection
      </div>
    );
  }

  const count = data.length;
  const size = 460;
  const center = size / 2;
  const radius = 162; // Scaled web ring radius (~25% increase)

  // Polar to Cartesian coordinate helper
  const getCoordinates = (index, valuePct) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const r = (radius * Math.max(0, Math.min(100, valuePct))) / 100;
    const x = center + r * Math.cos(angle);
    const y = center + r * Math.sin(angle);
    return { x, y, angle };
  };

  // Generate web background rings at 25%, 50%, 75%, 100%
  const levels = [0.25, 0.5, 0.75, 1.0];
  const ringPolygons = levels.map((lvl) => {
    return Array.from({ length: count }, (_, i) => {
      const { x, y } = getCoordinates(i, lvl * 100);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
  });

  // Calculate polygon points for User (Rose) and Friend (Cyan)
  const userPoints = data
    .map((item, i) => {
      const { x, y } = getCoordinates(i, item.userScore || 50);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const friendPoints = data
    .map((item, i) => {
      const { x, y } = getCoordinates(i, item.friendScore || 50);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const activeGenre = hoveredIndex !== null ? data[hoveredIndex] : null;

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[440px] sm:max-w-[480px] overflow-visible drop-shadow-sm"
      >
        <defs>
          {/* Gradients for polygons */}
          <radialGradient id="userRadarGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e11d48" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#be123c" stopOpacity="0.12" />
          </radialGradient>
          <radialGradient id="friendRadarGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.10" />
          </radialGradient>
        </defs>

        {/* 1. Background Grid Webs */}
        {ringPolygons.map((points, idx) => (
          <polygon
            key={`ring-${levels[idx]}`}
            points={points}
            fill="none"
            stroke="currentColor"
            className="text-stone-300 dark:text-white/10"
            strokeWidth="1"
            strokeDasharray={idx < 3 ? "3 3" : undefined}
          />
        ))}

        {/* 2. Axis lines from center to outer vertices */}
        {data.map((item, i) => {
          const outer = getCoordinates(i, 100);
          return (
            <line
              key={`axis-${item.genre}`}
              x1={center}
              y1={center}
              x2={outer.x}
              y2={outer.y}
              stroke="currentColor"
              className="text-stone-300 dark:text-white/10"
              strokeWidth="1"
            />
          );
        })}

        {/* 3. Friend Polygon (Cyan) */}
        <polygon
          points={friendPoints}
          fill="url(#friendRadarGrad)"
          stroke="#38bdf8"
          strokeWidth="2.2"
          strokeLinejoin="round"
          className="transition-all duration-300"
        />

        {/* 4. User Polygon (Crimson) */}
        <polygon
          points={userPoints}
          fill="url(#userRadarGrad)"
          stroke="#e11d48"
          strokeWidth="2.2"
          strokeLinejoin="round"
          className="transition-all duration-300"
        />

        {/* 5. Vertices Dots & Interactive Touch targets */}
        {data.map((item, i) => {
          const userPt = getCoordinates(i, item.userScore || 50);
          const friendPt = getCoordinates(i, item.friendScore || 50);
          const outerPt = getCoordinates(i, 115); // offset label coordinate
          const isHovered = hoveredIndex === i;

          return (
            <g
              key={`vertex-${item.genre}`}
              onMouseEnter={() => setHoveredIndex(i)}
              onMouseLeave={() => setHoveredIndex(null)}
              className="cursor-pointer group"
            >
              {/* Outer invisible hit zone */}
              <circle cx={outerPt.x} cy={outerPt.y} r={28} fill="transparent" />

              {/* Friend vertex dot */}
              <circle
                cx={friendPt.x}
                cy={friendPt.y}
                r={isHovered ? 5 : 3.5}
                fill="#38bdf8"
                className="transition-all duration-200"
              />

              {/* User vertex dot */}
              <circle
                cx={userPt.x}
                cy={userPt.y}
                r={isHovered ? 5.5 : 4}
                fill="#e11d48"
                className="transition-all duration-200"
              />

              {/* Outer Genre Label */}
              <text
                x={outerPt.x}
                y={outerPt.y + (outerPt.y > center ? 6 : -4)}
                textAnchor={
                  Math.abs(outerPt.x - center) < 15
                    ? "middle"
                    : outerPt.x > center
                      ? "start"
                      : "end"
                }
                className={`text-[11px] font-semibold transition-colors duration-150 ${
                  isHovered
                    ? "fill-[var(--mv-text)] font-bold"
                    : "fill-[var(--mv-muted)]"
                }`}
                style={{
                  fontFamily:
                    '"Helvetica Neue", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
                }}
              >
                {item.genre}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Floating Interactive Tooltip */}
      <div className="min-h-[28px] mt-1 text-center">
        {activeGenre ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--mv-border)] bg-[var(--mv-card)]/95 px-3.5 py-1 text-xs shadow-md backdrop-blur-md">
            <span className="font-bold text-[var(--mv-text)]">{activeGenre.genre}</span>
            <span className="h-2.5 w-px bg-[var(--mv-border)]" />
            <span className="text-[#e11d48] dark:text-[#fb7185] font-bold tabular-nums">
              {userName}: {activeGenre.userScore}%
            </span>
            <span className="text-[var(--mv-muted)]">·</span>
            <span className="text-sky-600 dark:text-[#38bdf8] font-bold tabular-nums">
              {friendName.split(" ")[0]}: {activeGenre.friendScore}%
            </span>
          </div>
        ) : (
          <span className="text-[11px] font-medium text-[var(--mv-muted)]">
            Hover vertices to inspect genre weights
          </span>
        )}
      </div>

      {/* Minimal Inline Legend */}
      <div className="mt-3 flex items-center justify-center gap-6 text-xs font-semibold">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#e11d48] ring-4 ring-[#e11d48]/20" />
          <span className="text-[var(--mv-text)]">{userName}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-sky-500 dark:bg-[#38bdf8] ring-4 ring-sky-500/20" />
          <span className="text-[var(--mv-text)]">{friendName}</span>
        </div>
      </div>
    </div>
  );
}

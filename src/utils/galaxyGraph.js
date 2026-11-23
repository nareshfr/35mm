/**
 * Taste Galaxy Graph Data Builder (3D Astronomical Constellations)
 *
 * Transforms 35mm Movies & Shows into an interactive 3D universe:
 * - Wide horizontal 3D ellipsoid (radiusX = 220, radiusY = 95, radiusZ = 110)
 * - 3D genre gravity anchors optimized for widescreen viewports
 * - Star node sizing (3.0px–6.5px) scaled by rating & favorites
 * - Sparse semantic neighbor links (clean geometric 3D mesh)
 */

export const TOP_GENRE_COLORS = {
  "Sci-Fi": {
    fill: "rgba(56, 189, 248, 0.18)",
    stroke: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.75)",
    glowHalf: "rgba(56, 189, 248, 0.25)",
  },
  "Drama": {
    fill: "rgba(244, 63, 94, 0.18)",
    stroke: "#f43f5e",
    glow: "rgba(244, 63, 94, 0.75)",
    glowHalf: "rgba(244, 63, 94, 0.25)",
  },
  "Mystery": {
    fill: "rgba(168, 85, 247, 0.18)",
    stroke: "#a855f7",
    glow: "rgba(168, 85, 247, 0.75)",
    glowHalf: "rgba(168, 85, 247, 0.25)",
  },
  "Crime": {
    fill: "rgba(250, 204, 21, 0.16)",
    stroke: "#facc15",
    glow: "rgba(250, 204, 21, 0.75)",
    glowHalf: "rgba(250, 204, 21, 0.22)",
  },
  "Animation": {
    fill: "rgba(52, 211, 153, 0.18)",
    stroke: "#34d399",
    glow: "rgba(52, 211, 153, 0.75)",
    glowHalf: "rgba(52, 211, 153, 0.25)",
  },
  "Thriller": {
    fill: "rgba(251, 146, 60, 0.18)",
    stroke: "#fb923c",
    glow: "rgba(251, 146, 60, 0.75)",
    glowHalf: "rgba(251, 146, 60, 0.25)",
  },
  "Action": {
    fill: "rgba(239, 68, 68, 0.18)",
    stroke: "#ef4444",
    glow: "rgba(239, 68, 68, 0.75)",
    glowHalf: "rgba(239, 68, 68, 0.25)",
  },
  "Adventure": {
    fill: "rgba(20, 184, 166, 0.18)",
    stroke: "#14b8a6",
    glow: "rgba(20, 184, 166, 0.75)",
    glowHalf: "rgba(20, 184, 166, 0.25)",
  },
  "Fantasy": {
    fill: "rgba(192, 132, 252, 0.18)",
    stroke: "#c084fc",
    glow: "rgba(192, 132, 252, 0.75)",
    glowHalf: "rgba(192, 132, 252, 0.25)",
  },
  "Comedy": {
    fill: "rgba(253, 224, 71, 0.18)",
    stroke: "#fde047",
    glow: "rgba(253, 224, 71, 0.75)",
    glowHalf: "rgba(253, 224, 71, 0.22)",
  },
};

function normalizeGenre(rawGenre) {
  if (!rawGenre || typeof rawGenre !== "string") return null;
  const g = rawGenre.trim();
  const lower = g.toLowerCase();

  if (lower.includes("sci-fi") || lower.includes("science fiction")) return "Sci-Fi";
  if (lower.includes("drama")) return "Drama";
  if (lower.includes("mystery")) return "Mystery";
  if (lower.includes("crime")) return "Crime";
  if (lower.includes("animation") || lower.includes("anime")) return "Animation";
  if (lower.includes("thriller")) return "Thriller";
  if (lower.includes("action")) return "Action";
  if (lower.includes("adventure")) return "Adventure";
  if (lower.includes("fantasy")) return "Fantasy";
  if (lower.includes("comedy")) return "Comedy";
  return g;
}

/**
 * Filter library items to Movies & Shows only, arrange genres on a wide horizontal 3D ellipsoid,
 * scale delicate star sizes, and build sparse 3D constellation links.
 */
export function buildGalaxyGraph(libraryItems = []) {
  // 1. Filter to Movies & Shows only (exclude Books & Manga)
  const filtered = libraryItems.filter((item) => {
    const cat = item.category || (item.mediaType === "show" ? "Shows" : "Movies");
    return cat === "Movies" || cat === "Shows";
  });

  // 2. Count genre frequencies
  const genreCounts = new Map();
  filtered.forEach((item) => {
    const rawList = Array.isArray(item.genres)
      ? item.genres
      : typeof item.genre === "string"
      ? item.genre.split(/[/,]/)
      : [];

    const normalizedSet = new Set();
    rawList.forEach((rg) => {
      const norm = normalizeGenre(rg);
      if (norm) normalizedSet.add(norm);
    });

    normalizedSet.forEach((genre) => {
      genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
    });
  });

  // Pick top 6-7 genres
  const sortedGenres = [...genreCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([g]) => g);

  // Fallback defaults if library is new
  const activeGenres =
    sortedGenres.length >= 3
      ? sortedGenres
      : ["Sci-Fi", "Drama", "Mystery", "Crime", "Animation", "Thriller", "Action"];

  // 3. Arrange Genre Gravity Anchors on a Wide Horizontal 3D Ellipsoid
  // radiusX = 220, radiusY = 95, radiusZ = 110
  const radiusX = 220;
  const radiusY = 95;
  const radiusZ = 110;

  const genreClusters = activeGenres.map((genre, idx) => {
    const angle = (idx / activeGenres.length) * 2 * Math.PI - Math.PI / 2;
    const x = radiusX * Math.cos(angle);
    const y = radiusY * Math.sin(angle);
    const z = radiusZ * Math.sin(angle * 2);

    const colorSpec = TOP_GENRE_COLORS[genre] || {
      fill: "rgba(148, 163, 184, 0.16)",
      stroke: "#94a3b8",
      glow: "rgba(148, 163, 184, 0.7)",
      glowHalf: "rgba(148, 163, 184, 0.22)",
    };

    return {
      id: genre,
      label: genre.toUpperCase(),
      x,
      y,
      z,
      count: genreCounts.get(genre) || 0,
      fill: colorSpec.fill,
      stroke: colorSpec.stroke,
      glow: colorSpec.glow,
      glowHalf: colorSpec.glowHalf,
    };
  });

  const clusterMap = new Map(genreClusters.map((c) => [c.id, c]));

  // 4. Build Nodes with star radius and 3D target coordinates
  const nodes = filtered.map((item) => {
    const type = item.category === "Shows" || item.mediaType === "show" ? "show" : "movie";
    const rawGenres = Array.isArray(item.genres)
      ? item.genres
      : typeof item.genre === "string"
      ? item.genre.split(/[/,]/)
      : [];

    const normGenres = [...new Set(rawGenres.map(normalizeGenre).filter(Boolean))];
    const rating = typeof item.rating === "number" ? item.rating : 4.5;
    const isFavorite = Boolean(item.favorite);

    // Delicate star radius: 3.0px to 6.5px scaled by rating
    const baseRadius = 3.0 + Math.max(0, (rating - 3.5) * 2.2);
    const starRadius =
      isFavorite || rating >= 4.9
        ? Math.max(baseRadius, 5.8)
        : Math.min(baseRadius, 5.2);
    const val = starRadius * 1.5;

    // Primary genre selection
    const primaryGenre =
      normGenres.find((g) => clusterMap.has(g)) || normGenres[0] || "Cinema";
    const colorSpec = TOP_GENRE_COLORS[primaryGenre] || {
      fill: "rgba(148, 163, 184, 0.16)",
      stroke: "#e2e8f0",
      glow: "rgba(225, 29, 72, 0.7)",
      glowHalf: "rgba(225, 29, 72, 0.22)",
    };

    // 3D Target attraction anchor for d3 forceX/forceY/forceZ
    const targetCluster = clusterMap.get(primaryGenre) || genreClusters[0];
    const targetX = targetCluster ? targetCluster.x : 0;
    const targetY = targetCluster ? targetCluster.y : 0;
    const targetZ = targetCluster ? targetCluster.z : 0;

    // Initial 3D position dispersed around target anchor
    const theta = Math.random() * 2 * Math.PI;
    const phi = (Math.random() - 0.5) * Math.PI;
    const dist = 18 + Math.random() * 42;
    const initX = targetX + dist * Math.cos(phi) * Math.cos(theta);
    const initY = targetY + dist * 0.7 * Math.sin(phi);
    const initZ = targetZ + dist * Math.cos(phi) * Math.sin(theta);

    return {
      id: String(item.id || item.slug || item.title),
      rawItem: item,
      title: item.title,
      type,
      genres: normGenres.length ? normGenres : ["Cinema"],
      primaryGenre,
      rating,
      status: item.status || "Planned",
      year: item.year || new Date().getFullYear(),
      poster: item.poster || null,
      favorite: isFavorite,
      val,
      starRadius,
      color: colorSpec.stroke,
      glow: colorSpec.glow,
      glowHalf: colorSpec.glowHalf,
      fill: colorSpec.fill,
      targetX,
      targetY,
      targetZ,
      x: initX,
      y: initY,
      z: initZ,
    };
  });

  // 5. Build Sparse Constellation Links (top 1-2 neighbors per node)
  const linkSet = new Set();
  const links = [];

  nodes.forEach((nodeA) => {
    const candidates = [];

    nodes.forEach((nodeB) => {
      if (nodeA.id === nodeB.id) return;

      // Calculate shared genres count
      let sharedCount = 0;
      nodeA.genres.forEach((g) => {
        if (nodeB.genres.includes(g)) sharedCount += 1;
      });

      // Bonus for same medium
      if (nodeA.type === nodeB.type) sharedCount += 0.3;

      if (sharedCount > 0.5) {
        candidates.push({ targetId: nodeB.id, score: sharedCount });
      }
    });

    // Pick top 1 or 2 closest neighbors
    candidates.sort((a, b) => b.score - a.score);
    const topNeighbors = candidates.slice(0, 2);

    topNeighbors.forEach((cand) => {
      const pairKey = [nodeA.id, cand.targetId].sort().join("---");
      if (!linkSet.has(pairKey)) {
        linkSet.add(pairKey);
        links.push({
          source: nodeA.id,
          target: cand.targetId,
          similarity: cand.score,
        });
      }
    });
  });

  return { nodes, links, genreClusters };
}

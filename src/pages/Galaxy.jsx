import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import ForceGraph3D from "react-force-graph-3d";
import * as THREE from "three";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { forceCollide, forceX, forceY, forceZ } from "d3-force-3d";
import { getLibrary, subscribeLibrary } from "../services/libraryStore";
import { openMediaDetail } from "../services/mediaDetails";

import { fetchGalaxyGraph } from "../services/tasteFusionEngine";
import CinemaLoader from "../components/CinemaLoader";

// Radial glow canvas texture cache: white center -> smooth ethereal aura decay
const glowTextureCache = new Map();

function hexToRgba(hex, alpha) {
  let c = (hex || "#38bdf8").replace("#", "");
  if (c.length === 3) {
    c = c.split("").map((x) => x + x).join("");
  }
  const num = parseInt(c, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getRadialGlowTexture(colorHex) {
  if (glowTextureCache.has(colorHex)) {
    return glowTextureCache.get(colorHex);
  }

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  // Ultra-smooth multi-stop celestial gradient: avoids harsh plateaus or giant opaque discs
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
  gradient.addColorStop(0.08, "rgba(255, 255, 255, 0.82)");
  gradient.addColorStop(0.18, hexToRgba(colorHex, 0.65));
  gradient.addColorStop(0.35, hexToRgba(colorHex, 0.32));
  gradient.addColorStop(0.55, hexToRgba(colorHex, 0.12));
  gradient.addColorStop(0.78, hexToRgba(colorHex, 0.03));
  gradient.addColorStop(1.0, "rgba(0, 0, 0, 0)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new THREE.CanvasTexture(canvas);
  glowTextureCache.set(colorHex, texture);
  return texture;
}

function disposeNodeEntry(entry) {
  if (!entry) return;
  entry.geometries?.forEach((geo) => geo?.dispose?.());
  entry.materials?.forEach((mat) => mat?.dispose?.());
  if (entry.c2dObj && entry.group) {
    entry.group.remove(entry.c2dObj);
  }
  if (entry.labelEl) {
    entry.labelEl.remove();
  }
}

export default function Galaxy({ initialGenre = null, onNavigate }) {
  const fgRef = useRef();
  const containerRef = useRef();
  const legendRef = useRef(null);

  // Memoize CSS2DRenderer so it is never recreated on re-renders
  const extraRenderers = useMemo(() => {
    const c2d = new CSS2DRenderer();
    if (c2d.domElement) {
      c2d.domElement.style.position = "absolute";
      c2d.domElement.style.top = "0px";
      c2d.domElement.style.left = "0px";
      c2d.domElement.style.pointerEvents = "none";
    }
    return [c2d];
  }, []);

  // Map to hold live Three.js materials & HTML label references for zero-jitter updates
  const nodeRefsMap = useRef(new Map());

  // Mouse Parallax & Camera refs
  const mouseRef = useRef({ x: 0, y: 0 }); // normalized -1 to +1
  const smoothMouseRef = useRef({ x: 0, y: 0 });
  const starFieldRef = useRef(null);
  const [readyGraph, setReadyGraph] = useState(null);

  // Drag & click disambiguation refs
  const dragDistanceRef = useRef(0);
  const dragStartPosRef = useRef({ x: 0, y: 0, z: 0 });
  const isDraggingRef = useRef(false);
  const lastReheatRef = useRef(0);
  const autoRotateBlockedRef = useRef(Boolean(initialGenre));

  const [graphData, setGraphData] = useState({ nodes: [], links: [], genreClusters: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [filterMedium, setFilterMedium] = useState("all"); // 'all' | 'movies' | 'shows'
  const [selectedGenre, setSelectedGenre] = useState(initialGenre);
  const [prevInitialGenre, setPrevInitialGenre] = useState(initialGenre);
  const [hoveredLegendGenre, setHoveredLegendGenre] = useState(null);
  const [hoveredNode, setHoveredNode] = useState(null);
  const [mobileLegendOpen, setMobileLegendOpen] = useState(false);
  const [dimensions, setDimensions] = useState({
    width: typeof window !== "undefined" ? window.innerWidth : 1200,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  });

  if (initialGenre !== prevInitialGenre) {
    setPrevInitialGenre(initialGenre);
    setSelectedGenre(initialGenre);
  }

  const visibleNodes = useMemo(() => graphData.nodes.filter((node) =>
    filterMedium === "all" || node.type + "s" === filterMedium
  ), [graphData.nodes, filterMedium]);

  const clusters = useMemo(() => {
    const counts = new Map();
    visibleNodes.forEach(({ primaryGenre }) => counts.set(primaryGenre, (counts.get(primaryGenre) || 0) + 1));
    const colors = new Map(graphData.genreClusters.map((cluster) => [cluster.id, cluster.stroke]));
    return [...counts].map(([id, count]) => ({ id, count, stroke: colors.get(id) || "#94a3b8" }))
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  }, [visibleNodes, graphData.genreClusters]);

  if (readyGraph === graphData && selectedGenre && !clusters.some((c) => c.id === selectedGenre)) {
    setSelectedGenre(null);
  }

  const activeGenre = selectedGenre || hoveredLegendGenre;

  // Lock body scroll while in the observatory
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Track container dimensions via ResizeObserver
  useEffect(() => {
    if (!containerRef.current) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setDimensions({ width, height });
        }
      }
    });
    ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, []);

  // A graph is ready only after both the library and graph requests finish.
  useEffect(() => {
    let request = 0;
    async function load() {
      const id = ++request;
      try {
        const items = await getLibrary({ requireLoaded: true });
        if (id !== request) return;
        const graph = await fetchGalaxyGraph(items);
        if (id !== request) return;
        setGraphData(graph);
        setLoadError(false);
      } catch {
        if (id === request) setLoadError(true);
      } finally {
        if (id === request) setLoading(false);
      }
    }
    load();
    const unsubscribe = subscribeLibrary(load);
    return () => {
      request++;
      unsubscribe();
    };
  }, [retry]);

  // Compute connected neighbors for focus illumination
  const neighborNodeIds = useMemo(() => {
    if (!hoveredNode) {
      return new Set();
    }
    const nIds = new Set([hoveredNode.id]);

    graphData.links.forEach((l) => {
      const sId = typeof l.source === "object" ? l.source.id : l.source;
      const tId = typeof l.target === "object" ? l.target.id : l.target;
      if (sId === hoveredNode.id) {
        nIds.add(tId);
      } else if (tId === hoveredNode.id) {
        nIds.add(sId);
      }
    });

    return nIds;
  }, [hoveredNode, graphData.links]);

  // Lightweight window mouse listener for 3D starfield parallax (zero React re-renders)
  useEffect(() => {
    const onMouseMove = (e) => {
      const normX = (e.clientX / window.innerWidth) * 2 - 1;
      const normY = (e.clientY / window.innerHeight) * 2 - 1;
      mouseRef.current = { x: normX, y: normY };
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMouseMove);
  }, []);

  const hasGraphNodes = !loading && !loadError && graphData.nodes.length > 0;

  // OrbitControls setup, canvas pointer-events guarantee, and background starfield dust
  useEffect(() => {
    if (!hasGraphNodes || !fgRef.current) return;
    const fg = fgRef.current;
    const controls = fg.controls();
    let handleOrbitStart = null;
    let handleOrbitEnd = null;

    if (controls) {
      controls.enableRotate = true;
      controls.enableZoom = true;
      controls.enablePan = true;
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.autoRotate = !autoRotateBlockedRef.current && !isDraggingRef.current;
      controls.autoRotateSpeed = 0.35;
      controls.rotateSpeed = 0.8;
      controls.zoomSpeed = 1.0;
      controls.panSpeed = 0.8;
      controls.minDistance = 80;
      controls.maxDistance = 900;

      handleOrbitStart = () => {
        controls.autoRotate = false;
      };
      handleOrbitEnd = () => {
        if (!autoRotateBlockedRef.current && !isDraggingRef.current) {
          controls.autoRotate = true;
        }
      };

      controls.addEventListener("start", handleOrbitStart);
      controls.addEventListener("end", handleOrbitEnd);
    }

    const renderer = fg.renderer();
    if (renderer?.domElement) {
      renderer.domElement.style.pointerEvents = "auto";
      renderer.domElement.setAttribute("data-lenis-prevent", "true");
    }

    const scene = fg.scene();
    let animId = null;
    let starsGeo = null;
    let starsMat = null;
    let starField = null;

    if (scene) {
      starsGeo = new THREE.BufferGeometry();
      const starCount = 450;
      const starPositions = new Float32Array(starCount * 3);

      for (let i = 0; i < starCount * 3; i += 3) {
        starPositions[i] = (Math.random() - 0.5) * 1600;
        starPositions[i + 1] = (Math.random() - 0.5) * 1100;
        starPositions[i + 2] = (Math.random() - 0.5) * 1400;
      }

      starsGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
      starsMat = new THREE.PointsMaterial({
        color: 0x94a3b8,
        size: 1.5,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      });

      starField = new THREE.Points(starsGeo, starsMat);
      scene.add(starField);
      starFieldRef.current = starField;

      // Continuous 60fps parallax loop: smoothly lerps and shifts starfield opposite to cursor
      const animateParallax = () => {
        smoothMouseRef.current.x += (mouseRef.current.x - smoothMouseRef.current.x) * 0.05;
        smoothMouseRef.current.y += (mouseRef.current.y - smoothMouseRef.current.y) * 0.05;

        if (starFieldRef.current) {
          starFieldRef.current.position.x = -smoothMouseRef.current.x * 35;
          starFieldRef.current.position.y = smoothMouseRef.current.y * 35;
          starFieldRef.current.rotation.y = -smoothMouseRef.current.x * 0.04;
          starFieldRef.current.rotation.x = smoothMouseRef.current.y * 0.04;
        }

        animId = requestAnimationFrame(animateParallax);
      };
      animId = requestAnimationFrame(animateParallax);
    }

    return () => {
      if (controls && handleOrbitStart && handleOrbitEnd) {
        controls.removeEventListener("start", handleOrbitStart);
        controls.removeEventListener("end", handleOrbitEnd);
      }
      if (animId) {
        cancelAnimationFrame(animId);
      }
      if (scene && starField) {
        scene.remove(starField);
      }
      starsGeo?.dispose();
      starsMat?.dispose();
      starFieldRef.current = null;
    };
  }, [hasGraphNodes]);

  // Pause auto-rotation when user interacts with a star or selects a genre
  useEffect(() => {
    autoRotateBlockedRef.current = Boolean(hoveredNode || selectedGenre);
    const controls = fgRef.current?.controls();
    if (!controls) return;
    controls.autoRotate = !autoRotateBlockedRef.current && !isDraggingRef.current;
  }, [hoveredNode, selectedGenre]);

  // Configure forces for the current graph.
  useEffect(() => {
    if (!fgRef.current || graphData.nodes.length === 0) return;
    const fg = fgRef.current;

    fg.d3Force("charge")?.strength(-240);
    fg.d3Force("link")?.distance(75);
    fg.d3Force(
      "collide",
      forceCollide((node) => (node.starRadius || 4) + 14).iterations(2)
    );

    // Pull nodes toward 3D genre constellation anchors on wide horizontal ellipsoid
    fg.d3Force("clusterX", forceX((node) => node.targetX || 0).strength(0.2));
    fg.d3Force("clusterY", forceY((node) => node.targetY || 0).strength(0.2));
    fg.d3Force("clusterZ", forceZ((node) => node.targetZ || 0).strength(0.2));

  }, [graphData]);

  // 2-Layer Glowing 3D Star + Clean Title-Only Label via CSS2DObject
  // Referentially stable (empty deps []) so hovering NEVER destroys/rebuilds 3D nodes
  const handleNodeThreeObject = useCallback((node) => {
    const group = new THREE.Group();

    // 1. Refined Star Core (delicate point: radius ~1.0 to 2.1 scaled by rating)
    const rating = Number(node.rating || 4.5);
    const coreRadius = Math.max(
      1.0,
      Math.min(2.1, 1.0 + (rating - 3.0) * 0.45 + (node.favorite ? 0.35 : 0))
    );
    const coreGeo = new THREE.SphereGeometry(coreRadius, 16, 16);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xffffff),
      transparent: true,
      opacity: 0.95,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    group.add(coreMesh);

    // 2. Smooth Celestial Bloom Halo (multi-stop radial gradient with soft falloff)
    const glowSize = Math.max(9, coreRadius * 6.0);
    const glowMat = new THREE.SpriteMaterial({
      map: getRadialGlowTexture(node.color || "#38bdf8"),
      color: new THREE.Color(node.color || "#38bdf8"),
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowSprite = new THREE.Sprite(glowMat);
    glowSprite.scale.set(glowSize, glowSize, 1);
    group.add(glowSprite);

    // 3. Invisible Hit Sphere (effortless hover & click hit detection)
    const hitGeo = new THREE.SphereGeometry(10, 8, 8);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    group.add(hitMesh);

    // 4. Optional hairline orbital ring for Shows
    let ringGeo = null;
    let showRingMat = null;
    if (node.type === "show") {
      const ringRadius = coreRadius + 1.6;
      ringGeo = new THREE.RingGeometry(ringRadius, ringRadius + 0.25, 32);
      showRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(node.color || "#38bdf8"),
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, showRingMat);
      group.add(ring);
    }

    // 5. Clean Title-Only HTML Node Label (CSS2DObject)
    const el = document.createElement("div");
    el.className = "galaxy-node-label";
    el.style.fontFamily =
      'Helvetica, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    el.style.fontSize = "11px";
    el.style.fontWeight = "500";
    el.style.color = "#f1f5f9";
    el.style.backgroundColor = "rgba(9, 9, 14, 0.72)";
    el.style.border = `1px solid ${
      node.color ? `${node.color}55` : "rgba(255, 255, 255, 0.15)"
    }`;
    el.style.borderRadius = "9999px";
    el.style.padding = "2px 8px";
    el.style.whiteSpace = "nowrap";
    el.style.display = "flex";
    el.style.alignItems = "center";
    el.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.5)";
    el.style.backdropFilter = "blur(8px)";
    el.style.webkitBackdropFilter = "blur(8px)";
    el.style.pointerEvents = "none";
    el.style.userSelect = "none";
    el.style.transition =
      "opacity 0.2s ease, border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease";

    // Clean Title-Only Label (NO ratings, NO badges)
    const titleSpan = document.createElement("span");
    titleSpan.textContent = node.title;
    el.appendChild(titleSpan);

    const c2dObj = new CSS2DObject(el);
    // Position cleanly below the glowing star
    c2dObj.position.set(0, -glowSize * 0.48 - 2, 0);
    group.add(c2dObj);

    const prevEntry = nodeRefsMap.current.get(node.id);
    if (prevEntry) {
      disposeNodeEntry(prevEntry);
    }

    // Store in nodeRefsMap for imperative, zero-jitter styling updates & unmount disposal
    nodeRefsMap.current.set(node.id, {
      coreMat,
      glowMat,
      showRingMat,
      labelEl: el,
      c2dObj,
      group,
      node,
      geometries: ringGeo ? [coreGeo, hitGeo, ringGeo] : [coreGeo, hitGeo],
      materials: showRingMat
        ? [coreMat, glowMat, hitMat, showRingMat]
        : [coreMat, glowMat, hitMat],
    });

    return group;
  }, []);

  // Prune disposed node resources when titles are removed from graphData
  useEffect(() => {
    const activeIds = new Set(graphData.nodes.map((n) => n.id));
    nodeRefsMap.current.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        disposeNodeEntry(entry);
        nodeRefsMap.current.delete(id);
      }
    });
  }, [graphData.nodes]);

  // Dispose Three.js geometries, materials, CSS2D DOM nodes, and glow textures on unmount
  useEffect(() => {
    const nodeRefs = nodeRefsMap.current;
    return () => {
      nodeRefs.forEach((entry) => disposeNodeEntry(entry));
      nodeRefs.clear();

      extraRenderers.forEach((renderer) => {
        if (renderer?.domElement) {
          renderer.domElement.replaceChildren();
          renderer.domElement.remove();
        }
      });

      glowTextureCache.forEach((texture) => texture?.dispose?.());
      glowTextureCache.clear();
    };
  }, [extraRenderers]);

  // Imperatively update node & link visual states with ZERO re-simulation or physics restarts
  useEffect(() => {
    nodeRefsMap.current.forEach(({ coreMat, glowMat, showRingMat, labelEl, group, node }) => {
      if (!coreMat || !glowMat || !labelEl || !group) return;

      const isMatchMedium = filterMedium === "all" || node.type + "s" === filterMedium;
      const isMatchGenre = !activeGenre || node.primaryGenre === activeGenre;

      const isHovered = hoveredNode?.id === node.id;
      const isNeighbor = neighborNodeIds.has(node.id);

      if (!isMatchMedium || !isMatchGenre) {
        coreMat.opacity = 0.12;
        glowMat.opacity = 0.08;
        if (showRingMat) showRingMat.opacity = 0.08;
        labelEl.style.opacity = "0.1";
        labelEl.style.borderColor = "transparent";
        group.scale.set(0.85, 0.85, 0.85);
      } else if (hoveredNode) {
        if (isHovered) {
          coreMat.color.set("#ffffff");
          coreMat.opacity = 1.0;
          glowMat.color.set("#f43f5e");
          glowMat.opacity = 1.0;
          if (showRingMat) {
            showRingMat.color.set("#f43f5e");
            showRingMat.opacity = 1.0;
          }
          labelEl.style.opacity = "1.0";
          labelEl.style.borderColor = "#f43f5e";
          labelEl.style.color = "#ffffff";
          labelEl.style.backgroundColor = "rgba(244, 63, 94, 0.32)";
          labelEl.style.boxShadow = "0 0 12px rgba(244, 63, 94, 0.4)";
          group.scale.set(1.22, 1.22, 1.22);
        } else if (isNeighbor) {
          coreMat.color.set("#ffffff");
          coreMat.opacity = 1.0;
          glowMat.color.set(node.color || "#38bdf8");
          glowMat.opacity = 0.95;
          if (showRingMat) {
            showRingMat.color.set(node.color || "#38bdf8");
            showRingMat.opacity = 0.8;
          }
          labelEl.style.opacity = "0.95";
          labelEl.style.borderColor = node.color || "rgba(255, 255, 255, 0.4)";
          labelEl.style.color = "#f1f5f9";
          labelEl.style.backgroundColor = "rgba(9, 9, 14, 0.85)";
          labelEl.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.4)";
          group.scale.set(1.05, 1.05, 1.05);
        } else {
          coreMat.opacity = 0.2;
          glowMat.opacity = 0.15;
          if (showRingMat) showRingMat.opacity = 0.15;
          labelEl.style.opacity = "0.15";
          labelEl.style.borderColor = "transparent";
          labelEl.style.backgroundColor = "rgba(9, 9, 14, 0.4)";
          labelEl.style.boxShadow = "none";
          group.scale.set(0.9, 0.9, 0.9);
        }
      } else if (activeGenre) {
        coreMat.color.set("#ffffff");
        coreMat.opacity = 1.0;
        glowMat.color.set(node.color || "#38bdf8");
        glowMat.opacity = 0.9;
        if (showRingMat) {
          showRingMat.color.set(node.color || "#38bdf8");
          showRingMat.opacity = 0.7;
        }
        labelEl.style.opacity = "1.0";
        labelEl.style.borderColor = node.color || "rgba(255, 255, 255, 0.4)";
        labelEl.style.color = "#f1f5f9";
        labelEl.style.backgroundColor = "rgba(9, 9, 14, 0.72)";
        labelEl.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.4)";
        group.scale.set(1.0, 1.0, 1.0);
      } else {
        coreMat.color.set("#ffffff");
        coreMat.opacity = 0.95;
        glowMat.color.set(node.color || "#38bdf8");
        glowMat.opacity = 0.75;
        if (showRingMat) {
          showRingMat.color.set(node.color || "#38bdf8");
          showRingMat.opacity = 0.5;
        }
        labelEl.style.opacity = "0.85";
        labelEl.style.borderColor = `${node.color || "#38bdf8"}44`;
        labelEl.style.color = "#f1f5f9";
        labelEl.style.backgroundColor = "rgba(9, 9, 14, 0.72)";
        labelEl.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.4)";
        group.scale.set(1.0, 1.0, 1.0);
      }
    });

  }, [hoveredNode, neighborNodeIds, activeGenre, filterMedium, readyGraph]);

  const highlightedIds = useMemo(() => new Set(visibleNodes
    .filter((node) => !activeGenre || node.primaryGenre === activeGenre)
    .map((node) => node.id)), [visibleNodes, activeGenre]);

  const linkColor = useCallback(({ source, target }) => {
    const from = source.id ?? source;
    const to = target.id ?? target;
    if (!highlightedIds.has(from) || !highlightedIds.has(to)) return "rgba(148,163,184,0.05)";
    if (hoveredNode && (from === hoveredNode.id || to === hoveredNode.id)) return "rgba(255,255,255,0.85)";
    return activeGenre ? "rgba(220,230,255,0.55)" : "rgba(200,215,255,0.22)";
  }, [activeGenre, highlightedIds, hoveredNode]);

  // Elastic drag handlers with spring-pull reheat throttled to ~60ms
  const handleNodeDragStart = useCallback((node) => {
    dragStartPosRef.current = { x: node.x, y: node.y, z: node.z };
    dragDistanceRef.current = 0;
  }, []);

  const handleNodeDrag = useCallback((node) => {
    node.fx = node.x;
    node.fy = node.y;
    node.fz = node.z;

    const dx = node.x - dragStartPosRef.current.x;
    const dy = node.y - dragStartPosRef.current.y;
    dragDistanceRef.current = Math.hypot(dx, dy);

    if (dragDistanceRef.current > 4) {
      isDraggingRef.current = true;
    }

    const now = performance.now();
    if (now - lastReheatRef.current > 60) {
      lastReheatRef.current = now;
      fgRef.current?.d3ReheatSimulation();
    }
  }, []);

  const handleNodeDragEnd = useCallback((node) => {
    node.fx = node.x;
    node.fy = node.y;
    node.fz = node.z;
    node.isPinned = true;

    setTimeout(() => {
      isDraggingRef.current = false;
      dragDistanceRef.current = 0;
    }, 80);
  }, []);

  const handleNodeClick = useCallback((node) => {
    if (!node || !fgRef.current) return;
    if (isDraggingRef.current || dragDistanceRef.current > 4) return;

    // Smooth camera flight towards clicked star
    const distance = 140;
    const currentDist = Math.hypot(node.x, node.y, node.z) || 1;
    const distRatio = 1 + distance / currentDist;

    fgRef.current.cameraPosition(
      {
        x: node.x * distRatio,
        y: node.y * distRatio + 15,
        z: node.z * distRatio,
      },
      { x: node.x, y: node.y, z: node.z },
      1000
    );

    if (node.rawItem) {
      openMediaDetail(node.rawItem);
    }
  }, []);

  const focusNodes = useCallback((genre) => {
    const fg = fgRef.current;
    if (!fg || readyGraph !== graphData) return;
    const nodes = genre ? visibleNodes.filter((node) => node.primaryGenre === genre) : visibleNodes;
    if (!nodes.length) return;
    const bounds = new THREE.Box3().setFromPoints(nodes);
    const center = bounds.getCenter(new THREE.Vector3());
    const camera = fg.camera();
    const direction = camera.getWorldDirection(new THREE.Vector3()).negate();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const { width, height } = dimensions;
    const sideInset = width >= 768 ? (legendRef.current?.offsetWidth || 150) + 24 : 28;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const horizontal = tanHalfFov * Math.max(width * 0.4, width - sideInset * 2) / height;
    const vertical = tanHalfFov * 0.76;
    const offset = new THREE.Vector3();
    let distance = 85;
    for (const node of nodes) {
      offset.copy(node).sub(center);
      const margin = (node.starRadius || 5) + 10;
      const fit = Math.max((Math.abs(offset.dot(right)) + margin) / horizontal,
        (Math.abs(offset.dot(up)) + margin) / vertical);
      distance = Math.max(distance, offset.dot(direction) + fit);
    }
    fg.controls().maxDistance = Math.max(900, distance * 1.5);
    fg.cameraPosition(center.clone().addScaledVector(direction, distance), center, 650);
  }, [visibleNodes, dimensions, graphData, readyGraph]);

  useEffect(() => {
    focusNodes(selectedGenre);
  }, [selectedGenre, focusNodes]);

  const zoomBy = (factor) => {
    const fg = fgRef.current;
    if (!fg) return;
    const { target } = fg.controls();
    const offset = fg.camera().position.clone().sub(target).multiplyScalar(factor);
    offset.clampLength(fg.controls().minDistance, fg.controls().maxDistance);
    fg.cameraPosition(offset.add(target), target.clone(), 300);
  };

  const handleSelectGenre = (genreId) => {
    setSelectedGenre((prev) => prev === genreId ? null : genreId);
    setHoveredLegendGenre(null);
    setHoveredNode(null);
    setMobileLegendOpen(false);
  };

  const totalTitles = graphData.nodes.length;
  const totalClusters = new Set(graphData.nodes.map((node) => node.primaryGenre)).size;
  const totalLinks = graphData.links.length;

  return (
    <div
      ref={containerRef}
      data-lenis-prevent="true"
      className="fixed inset-0 w-screen h-dvh z-10 pointer-events-auto overflow-hidden select-none bg-[#04050E]"
      style={{
        background: "radial-gradient(circle at 50% 50%, #07091a 0%, #03040b 100%)",
      }}
    >
      {hasGraphNodes && <>
      {/* Top-Left Branding / Stat Badge */}
      <div className="pointer-events-none absolute left-4 sm:left-24 top-4 sm:top-20 z-20 flex flex-col gap-1">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <div className="h-2 w-2 rounded-full bg-rose-500 animate-pulse shadow-[0_0_8px_#f43f5e]" />
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-white/90">
            Taste Galaxy
          </span>
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-mono font-medium text-white/60">
            3D ORBIT
          </span>
        </div>
        <p className="pointer-events-auto text-[11px] font-mono text-white/40">
          {totalTitles} Titles · {totalClusters} Clusters · {totalLinks} Constellations
        </p>
      </div>

      {/* Right-Side Genre Legend (Compact Pill on Mobile, Full Panel on Desktop) */}
      <div className="pointer-events-none fixed right-3 sm:right-6 top-16 md:top-1/2 md:-translate-y-1/2 z-20 flex flex-col items-end gap-1.5">
        {/* Mobile Toggle Pill (< md) */}
        <button
          type="button"
          onClick={() => setMobileLegendOpen((v) => !v)}
          className="pointer-events-auto flex md:hidden items-center gap-1.5 rounded-full border border-white/15 bg-black/80 px-3 py-1.5 text-xs font-semibold text-white/90 shadow-xl backdrop-blur-xl transition-all active:scale-95"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
          <span>{mobileLegendOpen ? "Legend ▴" : "Legend ▾"}</span>
          {selectedGenre && (
            <span className="rounded-full bg-rose-500/25 px-1.5 py-0.2 text-[9px] font-mono font-bold text-rose-300">
              1
            </span>
          )}
        </button>

        {/* Legend Content Card (Always visible on md+, toggled on mobile) */}
        <div
          ref={legendRef}
          className={`pointer-events-auto flex flex-col gap-1 rounded-2xl border border-white/10 bg-black/80 p-3 shadow-2xl backdrop-blur-xl min-w-[150px] max-h-[55vh] md:max-h-none overflow-y-auto no-scrollbar ${
            mobileLegendOpen ? "flex" : "hidden md:flex"
          }`}
        >
          {/* Header row with Constellations label and Reset button */}
          <div className="mb-1 flex items-center justify-between gap-4 px-1 text-[10px] font-mono uppercase tracking-wider text-white/40">
            <span>Constellations</span>
            {selectedGenre && (
              <button
                type="button"
                onClick={() => setSelectedGenre(null)}
                className="text-[10px] text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                title="Reset filter"
              >
                Reset
              </button>
            )}
          </div>

          {/* Genre list with glowing dot, label, tabular count, and inline × on active */}
          <div className="flex flex-col gap-0.5">
            {clusters.map((cluster) => {
              const isSelected = selectedGenre === cluster.id;
              const isHovered = hoveredLegendGenre === cluster.id;
              const isDimmed = activeGenre && activeGenre !== cluster.id;

              return (
                <button
                  key={cluster.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectGenre(cluster.id)}
                  onMouseEnter={() => setHoveredLegendGenre(cluster.id)}
                  onMouseLeave={() => setHoveredLegendGenre(null)}
                  className={`group flex items-center justify-between gap-3 rounded-lg px-2 py-1 text-xs transition-all cursor-pointer ${
                    isSelected
                      ? "border border-rose-500/60 bg-rose-500/20 text-white font-semibold shadow-[0_0_10px_rgba(244,63,94,0.3)]"
                      : isHovered
                      ? "border border-white/20 bg-white/10 text-white font-medium"
                      : isDimmed
                      ? "border border-transparent text-white/30 hover:text-white/60"
                      : "border border-transparent text-white/80 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full transition-transform group-hover:scale-125"
                      style={{
                        backgroundColor: cluster.stroke,
                        boxShadow:
                          isSelected || isHovered
                            ? `0 0 8px ${cluster.stroke}`
                            : "none",
                      }}
                    />
                    <span>{cluster.id}</span>
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span
                      className={
                        isSelected
                          ? "text-white/90"
                          : "text-white/40 group-hover:text-white/70"
                      }
                    >
                      {cluster.count}
                    </span>
                    {isSelected && (
                      <span
                        className="grid h-3.5 w-3.5 place-items-center rounded-full bg-white/20 text-[10px] leading-none text-white/90 hover:bg-white/30"
                        title="Clear filter"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectGenre(cluster.id);
                        }}
                      >
                        ×
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      </>}

      {/* Loading Overlay */}
      {loading && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <CinemaLoader context="galaxy" fullPage={false} />
        </div>
      )}

      {/* ForceGraph3D Canvas with extraRenderers for razor-sharp HTML node labels */}
      {hasGraphNodes && (
        <ForceGraph3D
          ref={fgRef}
          width={dimensions.width}
          height={dimensions.height}
          graphData={graphData}
          extraRenderers={extraRenderers}
          backgroundColor="rgba(0, 0, 0, 0)"
          controlType="orbit"
          enableNavigationControls={true}
          enablePointerInteraction={true}
          enableNodeDrag={true}
          d3VelocityDecay={0.3}
          d3AlphaDecay={0.02}
          warmupTicks={60}
          cooldownTicks={120}
          onEngineTick={() => { if (readyGraph !== graphData) setReadyGraph(graphData); }}
          onNodeDragStart={handleNodeDragStart}
          onNodeDrag={handleNodeDrag}
          onNodeDragEnd={handleNodeDragEnd}
          onNodeHover={(node) => setHoveredNode(node && highlightedIds.has(node.id) ? node : null)}
          onNodeClick={handleNodeClick}
          onBackgroundClick={() => {
            setHoveredNode(null);
            setSelectedGenre(null);
          }}
          nodeThreeObjectExtend={false}
          nodeThreeObject={handleNodeThreeObject}
          linkCurvature={0.2}
          linkOpacity={1}
          linkColor={linkColor}
          linkWidth={0.8}
        />
      )}

      {/* 0-Title Empty State Overlay */}
      {loadError && !loading && <div role="alert" className="absolute inset-0 grid place-content-center gap-3 text-center text-white">
        <p>Your galaxy couldn’t load.</p>
        <button type="button" className="underline" onClick={() => { setLoading(true); setRetry((n) => n + 1); }}>Try again</button>
      </div>}
      {!loading && !loadError && graphData.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-6">
          <div className="pointer-events-auto flex max-w-sm flex-col items-center gap-4 rounded-3xl border border-white/10 bg-black/75 px-7 py-8 text-center shadow-2xl backdrop-blur-xl">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#e11d48]/30 bg-[#e11d48]/15 shadow-[0_0_24px_rgba(225,29,72,0.28)]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#e11d48] shadow-[0_0_10px_#e11d48]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold tracking-tight text-white">
                Your Taste Galaxy is empty
              </h2>
              <p className="text-xs leading-relaxed text-white/65">
                Log movies or shows to map your 3D Taste Galaxy
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate?.("My Library")}
              className="rounded-full bg-[#e11d48] px-5 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(225,29,72,0.35)] transition-all hover:bg-[#be123c] active:scale-95 cursor-pointer"
            >
              Go to Library
            </button>
          </div>
        </div>
      )}

      {/* Bottom-Center Floating HUD */}
      {hasGraphNodes && <div className="pointer-events-none absolute bottom-24 md:bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 max-w-[calc(100vw-1.5rem)]">
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 rounded-2xl border border-white/10 bg-black/75 p-1 sm:p-1.5 shadow-2xl backdrop-blur-xl">
          {/* Medium Filter Toggle */}
          <div className="flex items-center rounded-xl bg-white/5 p-0.5 text-xs">
            {["all", "movies", "shows"].map((med) => (
              <button
                key={med}
                type="button"
                onClick={() => setFilterMedium(med)}
                className={`rounded-lg px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-medium capitalize transition-all ${
                  filterMedium === med
                    ? "bg-white/20 text-white shadow-sm"
                    : "text-white/50 hover:text-white/80"
                }`}
              >
                {med === "all" ? "All" : med === "movies" ? "Movies" : "Shows"}
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-white/10" />

          {/* Observatory Controls */}
          <button
            type="button"
            onClick={() => { setSelectedGenre(null); setHoveredLegendGenre(null); if (!selectedGenre) focusNodes(null); }}
            className="rounded-xl px-2 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium text-white/60 hover:bg-white/10 hover:text-white transition-colors"
            title="Center and fit galaxy"
          >
            Recenter
          </button>

          <div className="h-4 w-px bg-white/10" />

          {/* Zoom Controls */}
          <div className="flex items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={() => zoomBy(1.35)}
              className="grid h-6 w-6 sm:h-7 sm:w-7 place-items-center rounded-lg text-sm font-semibold text-white/60 hover:bg-white/10 hover:text-white transition-colors"
              title="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => zoomBy(0.75)}
              className="grid h-6 w-6 sm:h-7 sm:w-7 place-items-center rounded-lg text-sm font-semibold text-white/60 hover:bg-white/10 hover:text-white transition-colors"
              title="Zoom in"
            >
              +
            </button>
          </div>
        </div>
      </div>}

      {/* Floating HTML Glass Preview Card in Bottom-Left Corner */}
      {hoveredNode && (
        <div
          className="pointer-events-none fixed left-4 sm:left-24 bottom-32 md:bottom-6 z-20 flex items-center gap-3.5 rounded-2xl border border-white/10 bg-black/85 p-3 shadow-2xl backdrop-blur-xl animate-in fade-in slide-in-from-bottom-2 duration-150 max-w-[calc(100vw-2rem)] sm:max-w-[290px]"
        >
          {hoveredNode.poster ? (
            <img
              src={hoveredNode.poster}
              alt={hoveredNode.title}
              className="h-16 w-11 shrink-0 rounded-md object-cover shadow"
            />
          ) : (
            <div className="flex h-16 w-11 shrink-0 items-center justify-center rounded-md bg-white/5 text-xs text-white/50">
              ★
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-white/80">
                {hoveredNode.type === "show" ? "Show" : "Movie"}
              </span>
              <span className="text-xs text-white/40">{hoveredNode.year}</span>
              {hoveredNode.favorite && (
                <span className="text-xs text-rose-400" title="Favorite">
                  ♥
                </span>
              )}
            </div>
            <h4 className="mt-1 truncate text-sm font-semibold text-white">
              {hoveredNode.title}
            </h4>
            <div className="mt-1 flex items-center gap-2 text-xs text-white/60">
              <span className="font-medium text-amber-400">
                ★ {Number(hoveredNode.rating || 4.5).toFixed(1)}
              </span>
              <span>•</span>
              <span className="truncate text-white/50">
                {hoveredNode.primaryGenre}
              </span>
            </div>
            <p className="mt-1 text-[10px] text-white/40">
              Left-drag: Orbit · Right-drag: Pan · Click: Inspect
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

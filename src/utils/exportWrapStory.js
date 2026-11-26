/**
 * 35mm Wrap 1080×1920 Instagram Story Canvas PNG Exporter
 *
 * Indie-Zine & Editorial Cinema Aesthetics:
 * 1. Archive Grid (Viewfinder Crosshairs + Crimson Italic)
 * 2. Wandering Dusk (Atmospheric Blurred Backdrop + Pinyon Script)
 * 3. Editorial Zine (Asymmetric Vertical Side Type + High Contrast)
 *
 * Full CORS safety: loads posters with crossOrigin='anonymous' and
 * falls back to clean typographic cards so canvas.toDataURL() never throws.
 */

import { canvasToPngBlob, shareStoryCanvas } from "./shareStoryCanvas";

/**
 * Loads an image with CORS safety and timeout fallback
 */
function loadCorsImage(src) {
  return new Promise((resolve) => {
    if (!src || typeof src !== "string") {
      resolve(null);
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";

    const timer = setTimeout(() => {
      resolve(null);
    }, 4000);

    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };

    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };

    const delim = src.includes("?") ? "&" : "?";
    img.src = `${src}${delim}cors=1`;
  });
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Procedural subtle film grain
 */
function drawFilmGrain(ctx, width, height, opacity = 0.04) {
  try {
    const grainCanvas = document.createElement("canvas");
    grainCanvas.width = 256;
    grainCanvas.height = 256;
    const gCtx = grainCanvas.getContext("2d");
    if (!gCtx) return;

    const imgData = gCtx.createImageData(256, 256);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const val = Math.random() * 255;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = val * opacity;
    }
    gCtx.putImageData(imgData, 0, 0);

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const pattern = ctx.createPattern(grainCanvas, "repeat");
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  } catch {
    // Grain fallback silent
  }
}

/**
 * Fallback typographic card when an image fails CORS or is missing
 */
function drawTypographicFallback(ctx, x, y, w, h, title, genre, accentColor, bgFill = "#18161A") {
  ctx.save();
  roundedRect(ctx, x, y, w, h, 14);
  ctx.clip();

  ctx.fillStyle = bgFill;
  ctx.fillRect(x, y, w, h);

  const initial = (title || "M").charAt(0).toUpperCase();
  ctx.fillStyle = accentColor;
  ctx.font = "bold 64px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(initial, x + w / 2, y + h / 2 - 20);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 18px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
  const displayTitle = (title || "").length > 14 ? `${title.substring(0, 12)}...` : title;
  ctx.fillText(displayTitle, x + w / 2, y + h / 2 + 30);

  if (genre) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.font = "500 14px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
    ctx.fillText(genre, x + w / 2, y + h / 2 + 54);
  }

  ctx.restore();
}

/**
 * Main Story Exporter: renders 1080×1920 Canvas with Indie-Zine Aesthetics
 */
export async function exportWrapStory({
  wrapData,
  selectedTitles = [],
  template = "archive", // 'archive' | 'dusk' | 'zine'
  gridSize = 9, // 4 | 6 | 9
  showRating = false,
  mode = "download", // 'download' | 'share'
  returnBlob = false,
  title = "35mm Story",
}) {
  if (typeof document === "undefined") return false;

  // 1. Ensure editorial fonts are ready
  try {
    await document.fonts?.ready;
  } catch {
    // proceed
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  // Resolve target posters
  const rawList = selectedTitles.length > 0 ? selectedTitles : wrapData.topTitles || [];
  const targetPosters = rawList.slice(0, gridSize);

  // Preload images safely
  const loadedImages = await Promise.all(
    targetPosters.map((item) => loadCorsImage(item?.poster))
  );

  const periodYear = wrapData.year || 2026;
  const shortYear = String(periodYear).slice(-2);
  const monthNum = wrapData.month ? String(wrapData.month).padStart(2, "0") : "11";
  const userHandle = wrapData.user?.handle || "@curator";

  const OBVIOUSLY_FONT =
    '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif';
  const SANS_FONT =
    "'Helvetica Neue', -apple-system, BlinkMacSystemFont, Inter, sans-serif";
  const MONO_FONT = "'Space Mono', monospace";

  // Grid coordinates calculator
  let cols = 3;
  let rows = 3;
  if (gridSize === 4) {
    cols = 2;
    rows = 2;
  } else if (gridSize === 6) {
    cols = 3;
    rows = 2;
  }

  // Strict 8% optical horizontal rail (86px on 1080×1920) across ALL templates
  const MARGIN_X = 86;
  const TOP_Y = 124;
  const SAFE_GRID_TOP = 390;
  const SAFE_GRID_BOTTOM = 1520;
  const GRID_W = 1080 - MARGIN_X * 2;
  const GRID_GAP = 18;
  const posterW = (GRID_W - (cols - 1) * GRID_GAP) / cols;
  const posterH = Math.min(posterW * 1.44, (SAFE_GRID_BOTTOM - SAFE_GRID_TOP - (rows - 1) * GRID_GAP) / rows);
  const actualGridH = rows * posterH + (rows - 1) * GRID_GAP;
  const gridY = Math.round(SAFE_GRID_TOP + (SAFE_GRID_BOTTOM - SAFE_GRID_TOP - actualGridH) / 2);

  // -------------------------------------------------------------
  // TEMPLATE 1: ARCHIVE GRID (Subtle Viewfinder Rails + Crimson Display)
  // -------------------------------------------------------------
  if (template === "archive") {
    ctx.fillStyle = "#08080A";
    ctx.fillRect(0, 0, 1080, 1920);

    // Header aligned strictly to 8% rail
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#FB7185";
    ctx.font = `600 50px ${SANS_FONT}`;
    ctx.fillText("Amidst the", MARGIN_X, TOP_Y);

    const amidstWidth = ctx.measureText("Amidst the ").width;
    ctx.fillStyle = "#F4F2EE";
    ctx.font = `italic 900 50px ${OBVIOUSLY_FONT}`;
    ctx.fillText("2K26", MARGIN_X + amidstWidth + 8, TOP_Y);

    const line2 = wrapData.periodType === "monthly" ? "NOVEMBER ARCHIVE." : "FRAMES THAT STAYED.";
    ctx.fillStyle = "#F4F2EE";
    ctx.font = `700 72px ${SANS_FONT}`;
    ctx.fillText(line2, MARGIN_X, TOP_Y + 68);

    // Micro stamps row
    ctx.fillStyle = "rgba(244, 242, 238, 0.58)";
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillText(`2K26 · ${monthNum}/${shortYear} · ${userHandle.toUpperCase()}`, MARGIN_X, TOP_Y + 162);

    ctx.textAlign = "right";
    ctx.font = `italic 900 26px ${OBVIOUSLY_FONT}`;
    ctx.fillStyle = "#E11D48";
    ctx.fillText("→ 35MM", 1080 - MARGIN_X, TOP_Y + 158);

    // Ultra-subtle 1px viewfinder hairlines strictly along outer rails & inter-card gaps
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1;

    for (let r = 0; r <= rows; r++) {
      const hy = gridY + r * (posterH + GRID_GAP) - (r === 0 ? GRID_GAP / 2 : r === rows ? -GRID_GAP / 2 : GRID_GAP / 2);
      ctx.beginPath();
      ctx.moveTo(MARGIN_X - GRID_GAP / 2, hy);
      ctx.lineTo(1080 - MARGIN_X + GRID_GAP / 2, hy);
      ctx.stroke();
    }

    for (let c = 0; c <= cols; c++) {
      const vx = MARGIN_X + c * (posterW + GRID_GAP) - (c === 0 ? GRID_GAP / 2 : c === cols ? -GRID_GAP / 2 : GRID_GAP / 2);
      ctx.beginPath();
      ctx.moveTo(vx, gridY - GRID_GAP / 2);
      ctx.lineTo(vx, gridY + actualGridH + GRID_GAP / 2);
      ctx.stroke();
    }
    ctx.restore();

    // Draw Posters in Grid
    for (let i = 0; i < cols * rows; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const px = MARGIN_X + c * (posterW + GRID_GAP);
      const py = gridY + r * (posterH + GRID_GAP);
      const item = targetPosters[i];
      const img = loadedImages[i];

      if (item && img) {
        try {
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 10);
          ctx.clip();
          ctx.drawImage(img, px, py, posterW, posterH);

          if (showRating && item.rating) {
            ctx.fillStyle = "rgba(8, 8, 10, 0.78)";
            ctx.fillRect(px, py + posterH - 28, posterW, 28);
            ctx.fillStyle = "#FB7185";
            ctx.font = `700 14px ${SANS_FONT}`;
            ctx.textAlign = "right";
            ctx.fillText(`★ ${Number(item.rating).toFixed(1)}`, px + posterW - 8, py + posterH - 9);
          }
          ctx.restore();

          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 10);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } catch {
          drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E11D48");
        }
      } else if (item) {
        drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E11D48");
      } else {
        ctx.save();
        roundedRect(ctx, px, py, posterW, posterH, 10);
        ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
        ctx.fill();
        ctx.restore();
      }
    }

    // Viewfinder crosshair marks (+) at gap intersections only
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 1.5;
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const cx = MARGIN_X + c * (posterW + GRID_GAP) - GRID_GAP / 2;
        const cy = gridY + r * (posterH + GRID_GAP) - GRID_GAP / 2;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy);
        ctx.lineTo(cx + 8, cy);
        ctx.moveTo(cx, cy - 8);
        ctx.lineTo(cx, cy + 8);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Footer aligned strictly to 8% rail
    const footerY = 1610;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, footerY - 24);
    ctx.lineTo(1080 - MARGIN_X, footerY - 24);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#F4F2EE";
    ctx.font = `700 24px ${MONO_FONT}`;
    ctx.fillText(`${wrapData.totalLogged} TITLES · ${wrapData.estimatedHours}H · ${wrapData.topGenre.toUpperCase()}`, MARGIN_X, footerY);

    ctx.fillStyle = "rgba(244, 242, 238, 0.58)";
    ctx.font = `400 24px ${SANS_FONT}`;
    const quote = wrapData.highlightNote || "Stories curated and etched into memory.";
    ctx.fillText(`“${quote}”`, MARGIN_X, footerY + 46);

    ctx.fillStyle = "#F4F2EE";
    ctx.font = `italic 900 20px ${OBVIOUSLY_FONT}`;
    ctx.fillText("35MM", MARGIN_X, 1812);
    const mWidth = ctx.measureText("35MM").width;
    ctx.fillStyle = "rgba(244, 242, 238, 0.5)";
    ctx.font = `700 18px ${MONO_FONT}`;
    ctx.fillText(" · PERSONAL ARCHIVE", MARGIN_X + mWidth + 8, 1814);

    ctx.textAlign = "right";
    ctx.fillText("35MM.APP", 1080 - MARGIN_X, 1814);

    drawFilmGrain(ctx, 1080, 1920, 0.03);
  }

  // -------------------------------------------------------------
  // TEMPLATE 2: WANDERING DUSK (Atmospheric Blurred Backdrop + Clean Display Sans)
  // -------------------------------------------------------------
  else if (template === "dusk") {
    ctx.fillStyle = "#08080A";
    ctx.fillRect(0, 0, 1080, 1920);

    const heroPoster = loadedImages[0];
    if (heroPoster) {
      try {
        ctx.save();
        ctx.filter = "blur(40px) saturate(1.15)";
        ctx.globalAlpha = 0.35;
        ctx.drawImage(heroPoster, -80, -80, 1240, 2080);
        ctx.restore();
      } catch {
        // ignore
      }
    }

    const duskGrad = ctx.createLinearGradient(0, 0, 0, 1920);
    duskGrad.addColorStop(0, "rgba(36, 11, 26, 0.88)");
    duskGrad.addColorStop(0.42, "rgba(17, 8, 14, 0.94)");
    duskGrad.addColorStop(1, "rgba(8, 8, 10, 0.98)");
    ctx.fillStyle = duskGrad;
    ctx.fillRect(0, 0, 1080, 1920);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#FB7185";
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillText("THE", MARGIN_X, TOP_Y);

    const monthLower = (wrapData.periodType === "monthly" ? wrapData.periodLabel.split(" ")[0] : String(periodYear)).toLowerCase();
    ctx.fillStyle = "#F4F2EE";
    ctx.font = wrapData.periodType === "monthly" ? `700 76px ${SANS_FONT}` : `900 76px ${OBVIOUSLY_FONT}`;
    ctx.fillText(monthLower, MARGIN_X, TOP_Y + 34);
    ctx.fillStyle = "rgba(244, 242, 238, 0.82)";
    ctx.font = `700 72px ${SANS_FONT}`;
    ctx.fillText("archive.", MARGIN_X, TOP_Y + 114);

    ctx.textAlign = "right";
    ctx.fillStyle = "#F4F2EE";
    ctx.font = `italic 900 28px ${OBVIOUSLY_FONT}`;
    ctx.fillText("2K26", 1080 - MARGIN_X, TOP_Y + 36);
    ctx.fillStyle = "#FB7185";
    ctx.font = `700 18px ${MONO_FONT}`;
    ctx.fillText("→ 35MM", 1080 - MARGIN_X, TOP_Y + 76);

    for (let i = 0; i < cols * rows; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const px = MARGIN_X + c * (posterW + GRID_GAP);
      const py = gridY + r * (posterH + GRID_GAP);
      const item = targetPosters[i];
      const img = loadedImages[i];

      if (item && img) {
        try {
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 16);
          ctx.clip();
          ctx.drawImage(img, px, py, posterW, posterH);

          if (showRating && item.rating) {
            ctx.fillStyle = "rgba(8, 8, 10, 0.78)";
            ctx.fillRect(px, py + posterH - 28, posterW, 28);
            ctx.fillStyle = "#FB7185";
            ctx.font = `700 14px ${SANS_FONT}`;
            ctx.textAlign = "right";
            ctx.fillText(`★ ${Number(item.rating).toFixed(1)}`, px + posterW - 8, py + posterH - 9);
          }
          ctx.restore();

          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 16);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        } catch {
          drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#FB7185");
        }
      } else if (item) {
        drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#FB7185");
      } else {
        ctx.save();
        roundedRect(ctx, px, py, posterW, posterH, 16);
        ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
        ctx.fill();
        ctx.restore();
      }
    }

    const footerY = 1610;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#FB7185";
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillText(`${monthNum} / ${periodYear}`, MARGIN_X, footerY);

    ctx.fillStyle = "#F4F2EE";
    ctx.font = `500 28px ${SANS_FONT}`;
    ctx.fillText(`“${wrapData.totalLogged} stories watched & read, led by ${wrapData.topGenre.toLowerCase()}.”`, MARGIN_X, footerY + 38);

    ctx.fillStyle = "rgba(244, 242, 238, 0.58)";
    ctx.font = `700 18px ${MONO_FONT}`;
    ctx.fillText(`by @${wrapData.user?.handle?.replace(/^@/, "") || "curator"}`, MARGIN_X, 1814);

    ctx.textAlign = "right";
    ctx.fillStyle = "#F4F2EE";
    ctx.font = `italic 900 20px ${OBVIOUSLY_FONT}`;
    ctx.fillText("35MM", 1080 - MARGIN_X, 1812);

    drawFilmGrain(ctx, 1080, 1920, 0.035);
  }

  // -------------------------------------------------------------
  // TEMPLATE 3: EDITORIAL ZINE (Gutter Side Rail + Crimson Wash on 8% Grid)
  // -------------------------------------------------------------
  else {
    ctx.fillStyle = "#08080A";
    ctx.fillRect(0, 0, 1080, 1920);

    // Subtle crimson darkroom glow top-left
    const wash = ctx.createRadialGradient(240, 280, 30, 240, 280, 680);
    wash.addColorStop(0, "rgba(225, 29, 72, 0.16)");
    wash.addColorStop(1, "rgba(8, 8, 10, 0)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 1080, 1920);

    // Outer Left Gutter Metadata strictly at x=36 (48px clear of 8% rail x=86!)
    ctx.save();
    ctx.translate(42, 1380);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "rgba(244, 242, 238, 0.36)";
    ctx.font = `700 16px ${MONO_FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(`35MM ARCHIVE   ·   ${periodYear}   ·   ${userHandle.toUpperCase()}`, 0, 0);
    ctx.restore();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#E11D48";
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillText(`${shortYear} / ${monthNum}`, MARGIN_X, TOP_Y);

    ctx.textAlign = "right";
    ctx.fillStyle = "#F4F2EE";
    ctx.font = `italic 900 24px ${OBVIOUSLY_FONT}`;
    ctx.fillText("35MM", 1080 - MARGIN_X, TOP_Y - 2);

    ctx.textAlign = "left";
    ctx.fillStyle = "#F4F2EE";
    ctx.font = `700 72px ${SANS_FONT}`;
    ctx.fillText("frames that", MARGIN_X, TOP_Y + 38);

    ctx.fillText("stayed", MARGIN_X, TOP_Y + 116);
    const stayedW = ctx.measureText("stayed").width;
    ctx.fillStyle = "#FB7185";
    ctx.fillText(".", MARGIN_X + stayedW, TOP_Y + 116);

    for (let i = 0; i < cols * rows; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const px = MARGIN_X + c * (posterW + GRID_GAP);
      const py = gridY + r * (posterH + GRID_GAP);
      const item = targetPosters[i];
      const img = loadedImages[i];

      if (item && img) {
        try {
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 10);
          ctx.clip();
          ctx.drawImage(img, px, py, posterW, posterH);

          if (showRating && item.rating) {
            ctx.fillStyle = "rgba(8, 8, 10, 0.78)";
            ctx.fillRect(px, py + posterH - 26, posterW, 26);
            ctx.fillStyle = "#FB7185";
            ctx.font = `700 14px ${SANS_FONT}`;
            ctx.textAlign = "right";
            ctx.fillText(`★ ${Number(item.rating).toFixed(1)}`, px + posterW - 8, py + posterH - 8);
          }
          ctx.restore();

          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 10);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } catch {
          drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E11D48");
        }
      } else if (item) {
        drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E11D48");
      } else {
        ctx.save();
        roundedRect(ctx, px, py, posterW, posterH, 10);
        ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
        ctx.fill();
        ctx.restore();
      }
    }

    // High Contrast Stat Bar on strict 8% rail
    const footerY = 1610;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, footerY - 24);
    ctx.lineTo(1080 - MARGIN_X, footerY - 24);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#F4F2EE";
    ctx.font = `700 24px ${MONO_FONT}`;
    ctx.fillText(`TITLES ${wrapData.totalLogged} · ${wrapData.estimatedHours}H · ${wrapData.topGenre.toUpperCase()}`, MARGIN_X, footerY);

    ctx.fillStyle = "rgba(244, 242, 238, 0.58)";
    ctx.font = `400 24px ${SANS_FONT}`;
    ctx.fillText(`“${wrapData.highlightNote || "Stories curated and etched into memory."}”`, MARGIN_X, footerY + 46);

    ctx.fillStyle = "rgba(244, 242, 238, 0.5)";
    ctx.font = `700 18px ${MONO_FONT}`;
    ctx.fillText(userHandle.toUpperCase(), MARGIN_X, 1814);

    ctx.textAlign = "right";
    ctx.fillStyle = "#FB7185";
    ctx.fillText("35MM.APP", 1080 - MARGIN_X, 1814);

    drawFilmGrain(ctx, 1080, 1920, 0.035);
  }

  // -------------------------------------------------------------
  // TRIGGER NATIVE SHARE OR DIRECT DOWNLOAD
  // -------------------------------------------------------------
  try {
    const safeTitle = (wrapData.periodLabel || "2026-wrap")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const filename = `35mm-wrap-${safeTitle}-${template}.png`;

    if (returnBlob) {
      const blob = await canvasToPngBlob(canvas);
      const dataUrl = canvas.toDataURL("image/png");
      return { blob, dataUrl, filename };
    }

    return await shareStoryCanvas(canvas, filename, { mode, title });
  } catch (err) {
    console.warn("Export wrap failed:", err);
    return { method: "error" };
  }
}

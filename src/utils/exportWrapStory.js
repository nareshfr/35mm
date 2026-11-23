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
  const monthNum = wrapData.month ? String(wrapData.month).padStart(2, "0") : "11";
  const userHandle = wrapData.user?.handle || "@curator";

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

  // -------------------------------------------------------------
  // TEMPLATE 1: ARCHIVE GRID (Viewfinder Crosshairs + Crimson Italic)
  // -------------------------------------------------------------
  if (template === "archive") {
    // Background
    ctx.fillStyle = "#09090B";
    ctx.fillRect(0, 0, 1080, 1920);

    // Header Area
    const marginX = 64;
    const topY = 110;

    // Mixed-Type Headline: Crimson Italic + Tight Bold Sans
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    // "Amidst the"
    ctx.fillStyle = "#E11D48";
    ctx.font = "italic 76px 'Instrument Serif', Georgia, serif";
    ctx.fillText("Amidst", marginX, topY);

    const amidstWidth = ctx.measureText("Amidst ").width;
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 64px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
    ctx.fillText("the", marginX + amidstWidth, topY + 8);

    // Line 2: "2K26 Frames." (or "11/26 Archive.")
    const line2 = wrapData.periodType === "monthly" ? "November Archive." : "2K26 Frames.";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 78px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
    ctx.fillText(line2, marginX, topY + 76);

    // Micro stamps row
    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.font = "bold 18px 'Space Mono', monospace";
    ctx.fillText(`2K26 · ${monthNum} / 26 · ARCHIVE BY ${userHandle.toUpperCase()}`, marginX, topY + 168);

    // Right-aligned arrow glyph
    ctx.textAlign = "right";
    ctx.font = "bold 26px 'Space Mono', monospace";
    ctx.fillStyle = "#E11D48";
    ctx.fillText("→ 35MM", 1080 - marginX, topY + 164);

    // Grid Dimensions
    const gridY = 330;
    const gridW = 1080 - marginX * 2;
    const gap = 16;
    const posterW = (gridW - (cols - 1) * gap) / cols;
    const posterH = posterW * 1.34;

    // Draw Viewfinder Hairlines extending full canvas
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;

    // Horizontal hairlines through grid gaps
    for (let r = 0; r <= rows; r++) {
      const hy = gridY + r * (posterH + gap) - (r === 0 ? gap / 2 : r === rows ? -gap / 2 : gap / 2);
      ctx.beginPath();
      ctx.moveTo(0, hy);
      ctx.lineTo(1080, hy);
      ctx.stroke();
    }

    // Vertical hairlines through grid gaps
    for (let c = 0; c <= cols; c++) {
      const vx = marginX + c * (posterW + gap) - (c === 0 ? gap / 2 : c === cols ? -gap / 2 : gap / 2);
      ctx.beginPath();
      ctx.moveTo(vx, topY + 220);
      ctx.lineTo(vx, gridY + rows * (posterH + gap) + 40);
      ctx.stroke();
    }
    ctx.restore();

    // Draw Posters in Grid
    for (let i = 0; i < cols * rows; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const px = marginX + c * (posterW + gap);
      const py = gridY + r * (posterH + gap);
      const item = targetPosters[i];
      const img = loadedImages[i];

      if (item && img) {
        try {
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 8);
          ctx.clip();
          ctx.drawImage(img, px, py, posterW, posterH);

          // Bottom rating tag
          if (showRating && item.rating) {
            ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
            ctx.fillRect(px, py + posterH - 26, posterW, 26);
            ctx.fillStyle = "#FBBF24";
            ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
            ctx.textAlign = "right";
            ctx.fillText(`★ ${Number(item.rating).toFixed(1)}`, px + posterW - 8, py + posterH - 8);
          }
          ctx.restore();

          // Border ring
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 8);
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
        roundedRect(ctx, px, py, posterW, posterH, 8);
        ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
        ctx.fill();
        ctx.restore();
      }
    }

    // Viewfinder intersection crosshair marks (+)
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1.5;
    for (let r = 1; r < rows; r++) {
      for (let c = 1; c < cols; c++) {
        const cx = marginX + c * (posterW + gap) - gap / 2;
        const cy = gridY + r * (posterH + gap) - gap / 2;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy);
        ctx.lineTo(cx + 8, cy);
        ctx.moveTo(cx, cy - 8);
        ctx.lineTo(cx, cy + 8);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Bottom Stats & Micro-stamp
    const footerY = gridY + rows * (posterH + gap) + 48;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    // 1-line stats
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 28px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
    ctx.fillText(`${wrapData.totalLogged} TITLES · ${wrapData.estimatedHours}H · ${wrapData.topGenre.toUpperCase()}`, marginX, footerY);

    // Poetic highlight quote
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.font = "italic 26px 'Instrument Serif', Georgia, serif";
    const quote = wrapData.highlightNote || "Stories curated and etched into memory.";
    ctx.fillText(`"${quote}"`, marginX, footerY + 44);

    // Bottom bar
    ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
    ctx.font = "500 18px 'Space Mono', monospace";
    ctx.fillText("35MM · A PERSONAL ARCHIVE", marginX, 1850);

    ctx.textAlign = "right";
    ctx.fillText("35MM.APP", 1080 - marginX, 1850);

    drawFilmGrain(ctx, 1080, 1920, 0.03);
  }

  // -------------------------------------------------------------
  // TEMPLATE 2: WANDERING DUSK (Atmospheric Blurred Backdrop + Script/Sans)
  // -------------------------------------------------------------
  else if (template === "dusk") {
    // Background: Draw blurred #1 poster or deep dusky radial
    const heroPoster = loadedImages[0];
    if (heroPoster) {
      try {
        ctx.drawImage(heroPoster, -100, -100, 1280, 2120);
      } catch {
        // ignore
      }
    }

    // Warm dusk gradient overlay
    const duskGrad = ctx.createLinearGradient(0, 0, 0, 1920);
    duskGrad.addColorStop(0, "rgba(35, 12, 30, 0.92)");
    duskGrad.addColorStop(0.35, "rgba(22, 10, 24, 0.95)");
    duskGrad.addColorStop(1, "rgba(10, 8, 14, 0.98)");
    ctx.fillStyle = duskGrad;
    ctx.fillRect(0, 0, 1080, 1920);

    const marginX = 68;
    const topY = 110;

    // Expressive Calligraphic Lead Word ("The")
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#E5B4B4";
    ctx.font = "78px 'Pinyon Script', cursive";
    ctx.fillText("The", marginX, topY);

    // Tight stacked bold lowercase sans
    const monthLower = (wrapData.periodType === "monthly" ? wrapData.periodLabel.split(" ")[0] : "2026").toLowerCase();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 74px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
    ctx.fillText(monthLower, marginX, topY + 74);
    ctx.fillText("archive.", marginX, topY + 146);

    // Right-aligned Micro-label
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    ctx.font = "bold 20px 'Space Mono', monospace";
    ctx.fillText(`2K26`, 1080 - marginX, topY + 80);
    ctx.fillStyle = "#E5B4B4";
    ctx.font = "500 16px 'Space Mono', monospace";
    ctx.fillText("→ 35MM STORIES", 1080 - marginX, topY + 110);

    // Grid Dimensions
    const gridY = 380;
    const gridW = 1080 - marginX * 2;
    const gap = 18;
    const posterW = (gridW - (cols - 1) * gap) / cols;
    const posterH = posterW * 1.34;

    // Draw Posters with soft rounded corners and outer glow
    for (let i = 0; i < cols * rows; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const px = marginX + c * (posterW + gap);
      const py = gridY + r * (posterH + gap);
      const item = targetPosters[i];
      const img = loadedImages[i];

      if (item && img) {
        try {
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 16);
          ctx.clip();
          ctx.drawImage(img, px, py, posterW, posterH);

          if (showRating && item.rating) {
            ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
            ctx.fillRect(px, py + posterH - 28, posterW, 28);
            ctx.fillStyle = "#FBBF24";
            ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
            ctx.textAlign = "right";
            ctx.fillText(`★ ${Number(item.rating).toFixed(1)}`, px + posterW - 8, py + posterH - 9);
          }
          ctx.restore();

          // Border ring
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 16);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        } catch {
          drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E5B4B4");
        }
      } else if (item) {
        drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E5B4B4");
      } else {
        ctx.save();
        roundedRect(ctx, px, py, posterW, posterH, 16);
        ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
        ctx.fill();
        ctx.restore();
      }
    }

    // Bottom Anchor
    const footerY = gridY + rows * (posterH + gap) + 40;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    // Date stamp tag
    ctx.fillStyle = "#E5B4B4";
    ctx.font = "bold 18px 'Space Mono', monospace";
    ctx.fillText(`${monthNum} / ${periodYear}`, marginX, footerY);

    // Poetic stat line
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "500 28px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
    ctx.fillText(`"${wrapData.totalLogged} stories watched & read, led by ${wrapData.topGenre.toLowerCase()}."`, marginX, footerY + 36);

    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.font = "500 18px 'Space Mono', monospace";
    ctx.fillText(`archive by @${wrapData.user?.handle?.replace(/^@/, '') || 'curator'}`, marginX, footerY + 84);

    ctx.textAlign = "right";
    ctx.fillText("35MM.APP", 1080 - marginX, footerY + 84);

    drawFilmGrain(ctx, 1080, 1920, 0.04);
  }

  // -------------------------------------------------------------
  // TEMPLATE 3: EDITORIAL ZINE (Vertical Side Type + Projector Wash)
  // -------------------------------------------------------------
  else {
    // Dark editorial substrate
    ctx.fillStyle = "#0B0A0D";
    ctx.fillRect(0, 0, 1080, 1920);

    // Warm projector radial wash top-left
    const wash = ctx.createRadialGradient(240, 320, 40, 240, 320, 680);
    wash.addColorStop(0, "rgba(235, 175, 120, 0.12)");
    wash.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, 1080, 1920);

    // Rotated Vertical Side Metadata on Left Rail
    ctx.save();
    ctx.translate(60, 1050);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.font = "bold 18px 'Space Mono', monospace";
    ctx.textAlign = "left";
    ctx.fillText(`35MM ARCHIVE   ///   ${(wrapData.periodLabel || "2026").toUpperCase()}   ///   BY ${userHandle.toUpperCase()}`, 0, 0);
    ctx.restore();

    // Main Content Area shifted right of the vertical rail
    const contentX = 114;
    const topY = 110;

    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    // Date Micro Stamp
    ctx.fillStyle = "#E09F55";
    ctx.font = "bold 20px 'Space Mono', monospace";
    ctx.fillText(`26 / ${monthNum}`, contentX, topY);

    // Stacked bold lowercase headline
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 72px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
    ctx.fillText("frames that", contentX, topY + 36);

    ctx.fillText("stayed", contentX, topY + 114);
    const stayedW = ctx.measureText("stayed").width;
    ctx.fillStyle = "#E09F55";
    ctx.fillText(".", contentX + stayedW, topY + 114);

    // Grid Dimensions
    const gridY = 320;
    const gridW = 1080 - contentX - 54;
    const gap = 16;
    const posterW = (gridW - (cols - 1) * gap) / cols;
    const posterH = posterW * 1.34;

    for (let i = 0; i < cols * rows; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const px = contentX + c * (posterW + gap);
      const py = gridY + r * (posterH + gap);
      const item = targetPosters[i];
      const img = loadedImages[i];

      if (item && img) {
        try {
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 10);
          ctx.clip();
          ctx.drawImage(img, px, py, posterW, posterH);

          if (showRating && item.rating) {
            ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
            ctx.fillRect(px, py + posterH - 26, posterW, 26);
            ctx.fillStyle = "#FBBF24";
            ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Inter, sans-serif";
            ctx.textAlign = "right";
            ctx.fillText(`★ ${Number(item.rating).toFixed(1)}`, px + posterW - 8, py + posterH - 8);
          }
          ctx.restore();

          // Border ring
          ctx.save();
          roundedRect(ctx, px, py, posterW, posterH, 10);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        } catch {
          drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E09F55");
        }
      } else if (item) {
        drawTypographicFallback(ctx, px, py, posterW, posterH, item.title, item.category, "#E09F55");
      } else {
        ctx.save();
        roundedRect(ctx, px, py, posterW, posterH, 10);
        ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
        ctx.fill();
        ctx.restore();
      }
    }

    // High Contrast Stat Bar
    const footerY = gridY + rows * (posterH + gap) + 40;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 26px 'Space Mono', monospace";
    ctx.fillText(`TITLES ${wrapData.totalLogged}  HOURS ${wrapData.estimatedHours}H  ${wrapData.topGenre.toUpperCase()}`, contentX, footerY);

    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    ctx.font = "italic 24px 'Instrument Serif', Georgia, serif";
    ctx.fillText(`"${wrapData.highlightNote}"`, contentX, footerY + 44);

    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.font = "500 18px 'Space Mono', monospace";
    ctx.fillText("35MM.APP", contentX, 1850);

    drawFilmGrain(ctx, 1080, 1920, 0.035);
  }

  // -------------------------------------------------------------
  // TRIGGER DOWNLOAD OR RETURN BLOB
  // -------------------------------------------------------------
  try {
    const dataUrl = canvas.toDataURL("image/png");
    const safeTitle = (wrapData.periodLabel || "2026-wrap")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
    const filename = `35mm-wrap-${safeTitle}-${template}.png`;

    if (options.returnBlob) {
      return new Promise((resolve) => {
        canvas.toBlob((blob) => {
          resolve({ blob, dataUrl, filename });
        }, "image/png");
      });
    }

    const link = document.createElement("a");
    link.download = filename;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch (err) {
    console.warn("Export wrap failed:", err);
    return false;
  }
}

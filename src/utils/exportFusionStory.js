/**
 * 35mm Taste Fusion 1080×1920 Darkroom Blend Story PNG Exporter
 *
 * Single darkroom asymmetric canvas (#08080A) matching BlendStoryModal:
 * - Zero serif fonts: uses Obviously Wide (`35MM`, `{matchPct}%`), Helvetica Neue sans, Space Mono.
 * - Loads user avatars and real movie backdrop/still with `crossOrigin = 'anonymous'` + `?cors=1`
 *   so `toDataURL('image/png')` never taints or throws.
 */

import { shareStoryCanvas } from "./shareStoryCanvas";

const OBVIOUSLY_FONT =
  '"obviously-wide", "Obviously Wide", "Obviously Wide Super Italic", "obviously", sans-serif';
const UNBOUNDED_FONT = "'Unbounded', sans-serif";
const MONO_FONT = "'Space Mono', monospace";
const SANS_FONT =
  "'Helvetica Neue', -apple-system, BlinkMacSystemFont, Inter, sans-serif";

function loadCorsImage(src) {
  return new Promise((resolve) => {
    if (!src || typeof src !== "string") {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 4000);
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

function drawFilmGrain(ctx, width, height, opacity = 0.045) {
  try {
    const grain = document.createElement("canvas");
    grain.width = 256;
    grain.height = 256;
    const gCtx = grain.getContext("2d");
    if (!gCtx) return;
    const imgData = gCtx.createImageData(256, 256);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const val = Math.random() * 255;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = Math.round(val * opacity);
    }
    gCtx.putImageData(imgData, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const pat = ctx.createPattern(grain, "repeat");
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  } catch {
    // Grain fallback silent
  }
}

function drawCoverImage(ctx, img, x, y, w, h) {
  const imgRatio = img.width / (img.height || 1);
  const boxRatio = w / (h || 1);
  let drawW = w;
  let drawH = h;
  let drawX = x;
  let drawY = y;

  if (imgRatio > boxRatio) {
    drawH = h;
    drawW = h * imgRatio;
    drawX = x - (drawW - w) / 2;
  } else {
    drawW = w;
    drawH = w / (imgRatio || 1);
    drawY = y - (drawH - h) / 2;
  }
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function drawCircularAvatar(ctx, img, cx, cy, r, ringColor, fallbackLabel) {
  ctx.save();
  // Outer separator ring against dark background / overlap
  ctx.beginPath();
  ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = "#08080A";
  ctx.fill();

  // Clip circle
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  if (img) {
    drawCoverImage(ctx, img, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = "#18181D";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "#F5F3EF";
    ctx.font = `700 ${Math.round(r * 0.72)}px ${SANS_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((fallbackLabel || "U").charAt(0).toUpperCase(), cx, cy + 2);
  }
  ctx.restore();

  // Subtle tinted perimeter stroke
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

export async function exportFusionStory({
  matchPct = 82,
  userAName = "You",
  userBName = "Friend",
  userAAvatar = "",
  userBAvatar = "",
  sharedCount = 0,
  sharedTitle = "",
  stillUrl = "",
  formatLine = "",
  yearLabel = "2K26",
  mode = "download",
  title = "35mm Story",
}) {
  if (typeof document === "undefined") return false;

  try {
    await document.fonts?.ready;
  } catch {
    // proceed cleanly
  }

  const W = 1080;
  const H = 1920;
  const LEFT_X = 108; // strict 10% left margin

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  const [imgA, imgB, stillImg] = await Promise.all([
    loadCorsImage(userAAvatar),
    loadCorsImage(userBAvatar),
    loadCorsImage(stillUrl),
  ]);

  const aShort = String(userAName || "You").split(" ")[0];
  const bShort = String(userBName || "Friend").split(" ")[0];

  // 1. Matte darkroom black base (#08080A)
  ctx.fillStyle = "#08080A";
  ctx.fillRect(0, 0, W, H);

  // Soft ambient crimson radial glow behind blended PFPs
  const glow = ctx.createRadialGradient(210, 390, 20, 210, 390, 440);
  glow.addColorStop(0, "rgba(225, 29, 72, 0.22)");
  glow.addColorStop(0.55, "rgba(225, 29, 72, 0.07)");
  glow.addColorStop(1, "rgba(8, 8, 10, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 2. Right-bleeding real movie still (left: ~24% -> x=260, flush right: 1080)
  const stillX = 260;
  const stillY = 610;
  const stillW = W - stillX;
  const stillH = 680;

  ctx.save();
  ctx.beginPath();
  ctx.rect(stillX, stillY, stillW, stillH);
  ctx.clip();

  if (stillImg) {
    drawCoverImage(ctx, stillImg, stillX, stillY, stillW, stillH);
  } else {
    const fallbackGrad = ctx.createLinearGradient(stillX, stillY, W, stillY + stillH);
    fallbackGrad.addColorStop(0, "#141218");
    fallbackGrad.addColorStop(1, "#211018");
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(stillX, stillY, stillW, stillH);
  }

  // Left edge dark vignette blending seamlessly into #08080A
  const leftVignette = ctx.createLinearGradient(stillX, 0, stillX + 260, 0);
  leftVignette.addColorStop(0, "rgba(8, 8, 10, 0.96)");
  leftVignette.addColorStop(0.45, "rgba(8, 8, 10, 0.5)");
  leftVignette.addColorStop(1, "rgba(8, 8, 10, 0)");
  ctx.fillStyle = leftVignette;
  ctx.fillRect(stillX, stillY, stillW, stillH);

  // Top & bottom soft edge vignettes
  const topVignette = ctx.createLinearGradient(0, stillY, 0, stillY + 130);
  topVignette.addColorStop(0, "rgba(8, 8, 10, 0.92)");
  topVignette.addColorStop(1, "rgba(8, 8, 10, 0)");
  ctx.fillStyle = topVignette;
  ctx.fillRect(stillX, stillY, stillW, 130);

  const botVignette = ctx.createLinearGradient(0, stillY + stillH - 160, 0, stillY + stillH);
  botVignette.addColorStop(0, "rgba(8, 8, 10, 0)");
  botVignette.addColorStop(1, "rgba(8, 8, 10, 0.96)");
  ctx.fillStyle = botVignette;
  ctx.fillRect(stillX, stillY + stillH - 160, stillW, 160);

  drawFilmGrain(ctx, stillW, stillH, 0.045);
  ctx.restore();

  // Overall subtle 35mm darkroom grain
  drawFilmGrain(ctx, W, H, 0.038);

  // 3. Top Row (strictly aligned to 10% left margin)
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#F5F3EF";
  ctx.font = `italic 900 46px ${OBVIOUSLY_FONT}`;
  ctx.fillText("35MM", LEFT_X, 148);

  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  ctx.font = `700 21px ${MONO_FONT}`;
  ctx.fillText(`${yearLabel} / TASTE FUSION`, LEFT_X, 190);

  // 4. Blended Users Row (Spotify-Blend style overlapping PFPs + names + count)
  const avatarR = 52;
  const avatarCy = 376;
  const avatarAx = LEFT_X + avatarR;
  const avatarBx = avatarAx + 74;

  drawCircularAvatar(ctx, imgA, avatarAx, avatarCy, avatarR, "rgba(225, 29, 72, 0.85)", aShort);
  drawCircularAvatar(ctx, imgB, avatarBx, avatarCy, avatarR, "rgba(255, 255, 255, 0.85)", bShort);

  const labelX = avatarBx + avatarR + 34;
  ctx.textAlign = "left";
  ctx.fillStyle = "#F5F3EF";
  ctx.font = `700 40px ${SANS_FONT}`;
  ctx.fillText(`${aShort} × ${bShort}`, labelX, avatarCy + 2);

  if (Number(sharedCount) > 0) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillText(`${sharedCount} SHARED`, labelX, avatarCy + 36);
  }

  // 5. Bottom Hero Lockup (strictly aligned to exact same 10% left margin)
  if (Number(sharedCount) > 0 && sharedTitle) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillText("BROUGHT TOGETHER BY", LEFT_X, 1426);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `700 42px ${SANS_FONT}`;
    const cleanTitle =
      sharedTitle.length > 34 ? `${sharedTitle.slice(0, 32)}…` : sharedTitle;
    ctx.fillText(cleanTitle, LEFT_X, 1480);
  }

  // Massive Match % in Unbounded
  const pctStr = `${Math.round(Number(matchPct) || 0)}%`;
  ctx.fillStyle = "#F5F3EF";
  ctx.font = `700 176px ${UNBOUNDED_FONT}`;
  ctx.fillText(pctStr, LEFT_X, 1690);
  const pctW = ctx.measureText(pctStr).width;

  ctx.fillStyle = "#E11D48";
  ctx.font = `700 26px ${MONO_FONT}`;
  ctx.fillText("TASTE MATCH", LEFT_X + pctW + 26, 1682);

  // Razor-thin hairline + tiny Space Mono footer
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(LEFT_X, 1756);
  ctx.lineTo(W - LEFT_X, 1756);
  ctx.stroke();

  const footerItems = [];
  if (formatLine) footerItems.push(formatLine);
  footerItems.push("35MM.SOCIAL");
  ctx.fillStyle = "rgba(255, 255, 255, 0.52)";
  ctx.font = `700 22px ${MONO_FONT}`;
  ctx.fillText(footerItems.join(" · "), LEFT_X, 1812);

  try {
    const slugA = aShort.toLowerCase().replace(/[^a-z0-9]/g, "") || "you";
    const slugB = bShort.toLowerCase().replace(/[^a-z0-9]/g, "") || "friend";
    const filename = `35mm-blend-${slugA}-x-${slugB}.png`;
    return await shareStoryCanvas(canvas, filename, { mode, title });
  } catch (err) {
    console.warn("[exportFusionStory] Canvas export error:", err);
    return { method: "error" };
  }
}

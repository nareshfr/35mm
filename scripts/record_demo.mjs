#!/usr/bin/env node
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_ROOT = path.join(ROOT_DIR, 'demo_clips');
const BASE_URL = process.env.DEMO_BASE_URL || 'http://localhost:5173';

// ---------------------------------------------------------------------------
// CLI Parsing (--theme=dark|light, --scene=01..07)
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  let themeFilter = null;
  let sceneFilter = null;

  for (const arg of argv) {
    if (arg.startsWith('--theme=')) {
      const val = arg.split('=')[1]?.trim().toLowerCase();
      if (val === 'dark' || val === 'light') {
        themeFilter = val;
      } else {
        throw new Error(`Invalid --theme value "${val}". Expected dark or light.`);
      }
    } else if (arg.startsWith('--scene=')) {
      const raw = arg.split('=')[1]?.trim();
      const parts = raw
        .split(',')
        .map((s) => s.trim().padStart(2, '0'))
        .filter(Boolean);
      sceneFilter = new Set(parts);
    }
  }

  return {
    themes: themeFilter ? [themeFilter] : ['dark', 'light'],
    scenes: sceneFilter,
  };
}

// ---------------------------------------------------------------------------
// Cubic Ease-In-Out Cursor & Motion Helpers
// ---------------------------------------------------------------------------
function cubicEaseInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

async function installCursorOverlay(page) {
  await page.evaluate(() => {
    if (document.getElementById('mv-demo-cursor')) return;
    const dot = document.createElement('div');
    dot.id = 'mv-demo-cursor';
    dot.setAttribute('aria-hidden', 'true');
    dot.style.cssText = [
      'position:fixed',
      'left:-40px',
      'top:-40px',
      'width:16px',
      'height:16px',
      'margin-left:-8px',
      'margin-top:-8px',
      'border-radius:9999px',
      'background:rgba(255,255,255,0.88)',
      'border:1.5px solid rgba(15,12,18,0.55)',
      'box-shadow:0 4px 14px rgba(0,0,0,0.32),0 0 0 1px rgba(255,255,255,0.22)',
      'backdrop-filter:blur(4px)',
      'pointer-events:none',
      'z-index:2147483647',
      'transform:scale(1)',
      'transition:transform 120ms cubic-bezier(0.22,1,0.36,1),opacity 180ms ease',
    ].join(';');
    document.body.appendChild(dot);

    const setPos = (x, y) => {
      dot.style.left = `${x}px`;
      dot.style.top = `${y}px`;
    };

    window.addEventListener('pointermove', (e) => setPos(e.clientX, e.clientY), { passive: true, capture: true });
    window.addEventListener('mousemove', (e) => setPos(e.clientX, e.clientY), { passive: true, capture: true });
    window.addEventListener('pointerdown', () => {
      dot.style.transform = 'scale(0.76)';
    }, { passive: true, capture: true });
    window.addEventListener('pointerup', () => {
      dot.style.transform = 'scale(1)';
    }, { passive: true, capture: true });
  });
}

async function smoothMove(page, targetX, targetY, steps = 28) {
  if (!page.__cursor) {
    const vp = page.viewportSize() || { width: 1440, height: 900 };
    page.__cursor = { x: vp.width / 2, y: vp.height / 2 };
  }
  const startX = page.__cursor.x;
  const startY = page.__cursor.y;

  for (let i = 1; i <= steps; i++) {
    const k = cubicEaseInOut(i / steps);
    const x = startX + (targetX - startX) * k;
    const y = startY + (targetY - startY) * k;
    await page.mouse.move(x, y);
    await page.waitForTimeout(16);
  }
  page.__cursor = { x: targetX, y: targetY };
}

async function smoothDrag(page, from, to, steps = 42) {
  await smoothMove(page, from.x, from.y, Math.max(18, Math.round(steps * 0.6)));
  await page.waitForTimeout(120);
  await page.mouse.down();
  await page.waitForTimeout(80);

  for (let i = 1; i <= steps; i++) {
    const k = cubicEaseInOut(i / steps);
    const x = from.x + (to.x - from.x) * k;
    const y = from.y + (to.y - from.y) * k;
    await page.mouse.move(x, y);
    await page.waitForTimeout(16);
  }

  await page.waitForTimeout(100);
  await page.mouse.up();
  page.__cursor = { x: to.x, y: to.y };
}

async function smoothClick(page, locatorOrSelector, { postDelay = 600, steps = 28 } = {}) {
  const loc =
    typeof locatorOrSelector === 'string'
      ? page.locator(locatorOrSelector).first()
      : locatorOrSelector;
  await loc.waitFor({ state: 'visible', timeout: 8000 });
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  if (!box) throw new Error(`Missing boundingBox for click target`);
  const tx = box.x + box.width / 2;
  const ty = box.y + box.height / 2;
  await smoothMove(page, tx, ty, steps);
  await page.waitForTimeout(120);
  await page.mouse.down();
  await page.waitForTimeout(70);
  await page.mouse.up();
  await page.waitForTimeout(postDelay);
}

async function smoothHover(page, locatorOrSelector, { holdMs = 700, steps = 26 } = {}) {
  const loc =
    typeof locatorOrSelector === 'string'
      ? page.locator(locatorOrSelector).first()
      : locatorOrSelector;
  await loc.waitFor({ state: 'visible', timeout: 8000 });
  const box = await loc.boundingBox();
  if (!box) return;
  await smoothMove(page, box.x + box.width / 2, box.y + box.height / 2, steps);
  await page.waitForTimeout(holdMs);
}

async function smoothScrollContainer(page, selector, targetTop, durationMs = 900) {
  await page.evaluate(
    ({ sel, to, duration }) =>
      new Promise((resolve) => {
        const el = sel ? document.querySelector(sel) : document.scrollingElement || document.documentElement;
        if (!el) return resolve();
        const start = el.scrollTop;
        const delta = to - start;
        const t0 = performance.now();
        const tick = (now) => {
          const p = Math.min(1, (now - t0) / duration);
          const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          el.scrollTop = start + delta * eased;
          if (p < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
    { sel: selector, to: targetTop, duration: durationMs }
  );
}

async function waitForReady(page, { settleMs = 500, imageTimeoutMs = 4500 } = {}) {
  await page.evaluate(async (timeoutMs) => {
    try {
      await document.fonts?.ready;
    } catch {
      // ignore
    }

    const visibleImgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const rect = img.getBoundingClientRect();
      return img.offsetParent !== null && rect.width > 0 && rect.height > 0 && img.getAttribute('src');
    });

    await Promise.race([
      Promise.all(
        visibleImgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) return Promise.resolve();
          return new Promise((res) => {
            const done = () => res();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
          });
        })
      ),
      new Promise((res) => setTimeout(res, timeoutMs)),
    ]);
  }, imageTimeoutMs);

  await page.waitForTimeout(settleMs);
}

// ---------------------------------------------------------------------------
// Recording Harness
// ---------------------------------------------------------------------------
async function createRecordedContext(browser, { theme, mobile = false, authenticated = true, clipName }) {
  const tempDir = path.join(OUTPUT_ROOT, '.tmp', `${theme}-${clipName}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const size = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: 2,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: theme,
    recordVideo: { dir: tempDir, size },
  });

  await context.addInitScript(
    ({ activeTheme, isAuthed }) => {
      localStorage.setItem('mv-theme', activeTheme);
      localStorage.setItem('mv-font', 'helvetica');
      if (isAuthed) {
        sessionStorage.setItem('35mm-auth', 'true');
      } else {
        sessionStorage.removeItem('35mm-auth');
        localStorage.removeItem('35mm_auth_session');
      }
      const root = document.documentElement;
      root.setAttribute('data-theme', activeTheme);
      if (activeTheme === 'dark') root.classList.add('dark');
      else root.classList.remove('dark');
    },
    { activeTheme: theme, isAuthed: authenticated }
  );

  const page = await context.newPage();
  page.__cursor = { x: size.width / 2, y: size.height / 2 };

  return {
    context,
    page,
    async finalize() {
      const video = page.video();
      await context.close();
      const destDir = path.join(OUTPUT_ROOT, theme);
      fs.mkdirSync(destDir, { recursive: true });
      const destPath = path.join(destDir, `${clipName}.webm`);
      if (video) {
        const rawPath = await video.path();
        fs.copyFileSync(rawPath, destPath);
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
      const bytes = fs.existsSync(destPath) ? fs.statSync(destPath).size : 0;
      console.log(`Saved ${path.relative(ROOT_DIR, destPath)} (${(bytes / (1024 * 1024)).toFixed(2)} MB)`);
    },
  };
}

// ---------------------------------------------------------------------------
// 7 Showcase Scenes
// ---------------------------------------------------------------------------
const SCENES = [
  {
    id: '01',
    name: '01_auth_sphere',
    themes: ['dark'], // Strictly native dark mode
    mobile: false,
    authenticated: false,
    async run(page) {
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('canvas', { timeout: 8000 });
      await installCursorOverlay(page);
      await waitForReady(page, { settleMs: 1100 });

      // Two smooth sweeping orbital arcs across WebGL2 InfiniteMenu
      await smoothDrag(page, { x: 260, y: 470 }, { x: 640, y: 310 }, 42);
      await page.waitForTimeout(650);
      await smoothDrag(page, { x: 610, y: 390 }, { x: 240, y: 560 }, 42);
      await page.waitForTimeout(900);
    },
  },
  {
    id: '02',
    name: '02_home_drawer',
    themes: ['dark', 'light'],
    mobile: false,
    authenticated: true,
    async run(page) {
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await installCursorOverlay(page);
      // Capture CinemaSprite center-screen intro swoop (~1.5s full flight) + pause on 2026 Wrap & Continue Watching
      await page.waitForTimeout(2100);
      await waitForReady(page, { settleMs: 600 });

      // Gentle cursor glide across 2026 Wrap lockup
      const wrapHero = page.locator('text=Watch Reel').first();
      if (await wrapHero.isVisible().catch(() => false)) {
        await smoothMove(page, 340, 120, 26);
        await page.waitForTimeout(550);
      }

      // Click a TV Show card in Continue Watching & Reading
      const showCard = page
        .locator('.hidden.md\\:grid > div')
        .filter({ hasText: 'Shows' })
        .first();
      await smoothClick(page, showCard, { postDelay: 950 });
      await waitForReady(page, { settleMs: 500 });

      // Scroll smoothly inside MediaDetailDrawer to Seasons & Episodes
      const seasonTarget = page.locator('button[data-season]').first();
      if (await seasonTarget.isVisible().catch(() => false)) {
        const scrollTopTarget = await page.evaluate(() => {
          const drawerScroller = document.querySelector('[data-lenis-prevent].overflow-y-auto');
          const seasonEl = document.querySelector('button[data-season]');
          if (!drawerScroller || !seasonEl) return 460;
          const scrollerRect = drawerScroller.getBoundingClientRect();
          const seasonRect = seasonEl.getBoundingClientRect();
          return Math.max(0, drawerScroller.scrollTop + (seasonRect.top - scrollerRect.top) - 96);
        });
        await smoothScrollContainer(page, '[data-lenis-prevent].overflow-y-auto', scrollTopTarget, 950);
        await page.waitForTimeout(1000);
      }
    },
  },
  {
    id: '03',
    name: '03_library_reel',
    themes: ['dark', 'light'],
    mobile: false,
    authenticated: true,
    async run(page) {
      await page.goto(`${BASE_URL}/library`, { waitUntil: 'domcontentloaded' });
      await installCursorOverlay(page);
      await page.waitForSelector('button[role="tab"]:has-text("Reel")', { timeout: 8000 });
      await waitForReady(page, { settleMs: 700 });

      // Glide smoothly across In Progress / Planned FadeScrollRail cards
      await smoothMove(page, 280, 250, 28);
      await smoothMove(page, 820, 250, 32);
      await page.waitForTimeout(450);

      // Switch Completed shelf to Reel mode (FlexCarousel)
      const reelTab = page.locator('button[role="tab"]:has-text("Reel"):visible').first();
      await smoothClick(page, reelTab, { postDelay: 950 });
      await waitForReady(page, { settleMs: 600 });

      // Smoothly scroll slightly so FlexCarousel is centered nicely, then drag across it
      await smoothScrollContainer(page, null, 210, 700);
      await page.waitForTimeout(400);

      const reelCanvas = page.locator('.flex-carousel canvas, canvas').last();
      const box = await reelCanvas.boundingBox();
      const cy = box ? box.y + box.height * 0.52 : 560;
      const cx = box ? box.x + box.width * 0.5 : 740;

      await smoothDrag(page, { x: cx + 240, y: cy }, { x: cx - 220, y: cy }, 44);
      await page.waitForTimeout(550);
      await smoothDrag(page, { x: cx + 190, y: cy }, { x: cx - 180, y: cy }, 40);
      await page.waitForTimeout(800);
    },
  },
  {
    id: '04',
    name: '04_taste_galaxy',
    themes: ['dark'], // Strictly native dark mode
    mobile: false,
    authenticated: true,
    async run(page) {
      await page.goto(`${BASE_URL}/galaxy`, { waitUntil: 'domcontentloaded' });
      await installCursorOverlay(page);
      await page.waitForSelector('button[title="Center and fit galaxy"]', { timeout: 9000 });
      await waitForReady(page, { settleMs: 1800 });

      // Slow continuous cinematic orbit drag
      await smoothDrag(page, { x: 640, y: 470 }, { x: 960, y: 360 }, 56);
      await page.waitForTimeout(350);

      // Gentle zoom-in toward cluster
      const zoomIn = page.locator('button[title="Zoom in"]').first();
      if (await zoomIn.isVisible().catch(() => false)) {
        await smoothClick(page, zoomIn, { postDelay: 350, steps: 24 });
        await page.mouse.down();
        await page.waitForTimeout(60);
        await page.mouse.up();
        await page.waitForTimeout(600);
      }

      // Hover Drama then Sci-Fi in right-side CONSTELLATIONS panel
      const dramaBtn = page.locator('button:has-text("Drama"):visible').first();
      if (await dramaBtn.isVisible().catch(() => false)) {
        await smoothHover(page, dramaBtn, { holdMs: 900 });
      }
      const sciFiBtn = page.locator('button:has-text("Sci-Fi"):visible').first();
      if (await sciFiBtn.isVisible().catch(() => false)) {
        await smoothHover(page, sciFiBtn, { holdMs: 1000 });
      }
    },
  },
  {
    id: '05',
    name: '05_taste_fusion',
    themes: ['dark', 'light'],
    mobile: false,
    authenticated: true,
    async run(page) {
      await page.goto(`${BASE_URL}/fusion`, { waitUntil: 'domcontentloaded' });
      await installCursorOverlay(page);
      // Let Unbounded % count-up animation play cleanly + wait for Share Story enabled
      await page.waitForSelector('button:has-text("Share Story"):not([disabled])', { timeout: 8000 });
      await waitForReady(page, { settleMs: 1100 });

      await smoothClick(page, 'button:has-text("Share Story"):visible', { postDelay: 1000 });
      await waitForReady(page, { settleMs: 500 });

      // Tap Frame cycle button inside BlendStoryModal
      const frameBtn = page.locator('button:has-text("Frame"):visible').first();
      await smoothClick(page, frameBtn, { postDelay: 1200 });
    },
  },
  {
    id: '06',
    name: '06_wrap_and_sprite',
    themes: ['dark', 'light'],
    mobile: false,
    authenticated: true,
    async run(page) {
      await page.goto(`${BASE_URL}/wrap`, { waitUntil: 'domcontentloaded' });
      await installCursorOverlay(page);
      await page.waitForSelector('button:has-text("Collage"):visible', { timeout: 8000 });
      await waitForReady(page, { settleMs: 550 });

      await smoothClick(page, 'button:has-text("Yearly"):visible', { postDelay: 700 });
      await smoothClick(page, 'button:has-text("Collage"):visible', { postDelay: 1100 });
      await waitForReady(page, { settleMs: 500 });

      // Click top-bar Ask 35mm Sprite trigger
      const spriteTrigger = page.locator('button[data-sprite-trigger="true"]:visible').first();
      await smoothClick(page, spriteTrigger, { postDelay: 750 });

      const input = page.locator('input[aria-label="35mm command input"]:visible').first();
      await smoothClick(page, input, { postDelay: 250 });
      await input.pressSequentially('suggest 3 tense sci-fi movies', { delay: 45 });
      await page.waitForTimeout(250);
      await page.keyboard.press('Enter');

      // Capture CinemaSprite ThoughtLine spinner + wait for recommendation poster grid
      await page
        .waitForSelector('button[aria-label="Clear recommendations"]:visible', { timeout: 10000 })
        .catch(() => {});
      await waitForReady(page, { settleMs: 1400 });
      const recCards = page.locator('div.fixed.bottom-6 .grid.grid-cols-3 > div').first();
      if (await recCards.isVisible().catch(() => false)) {
        await smoothHover(page, recCards, { holdMs: 800, steps: 22 });
      }
    },
  },
  {
    id: '07',
    name: '07_mobile_showcase',
    themes: ['dark', 'light'],
    mobile: true,
    authenticated: true,
    async run(page) {
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await installCursorOverlay(page);
      await page.waitForTimeout(1900);
      await waitForReady(page, { settleMs: 600 });

      // Swipe mobile Continue Watching Carousel
      const mobileCarousel = page.locator('.carousel-viewport').first();
      const box = await mobileCarousel.boundingBox();
      if (box) {
        const y = box.y + box.height * 0.5;
        await smoothDrag(page, { x: 315, y }, { x: 75, y }, 34);
        await page.waitForTimeout(850);
      }

      // Tap elevated center crimson CinemaSprite on mobile dock so 5-slot dock morphs into chat bar
      const dockSpriteBtn = page.locator('button[aria-label="35mm Assistant Sprite (Cmd+J)"]:visible').first();
      await smoothClick(page, dockSpriteBtn, { postDelay: 1300, steps: 26 });
    },
  },
];

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
async function main() {
  const { themes, scenes } = parseArgs(process.argv.slice(2));
  const targetScenes = SCENES.filter((s) => !scenes || scenes.has(s.id));

  if (targetScenes.length === 0) {
    console.error('No matching scenes selected.');
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_ROOT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  try {
    for (const scene of targetScenes) {
      for (const theme of themes) {
        if (!scene.themes.includes(theme)) {
          continue;
        }
        console.log(`\n▶ Recording ${scene.name} [${theme}] (${scene.mobile ? '390×844' : '1440×900'} @2×)`);
        const session = await createRecordedContext(browser, {
          theme,
          mobile: scene.mobile,
          authenticated: scene.authenticated,
          clipName: scene.name,
        });
        try {
          await scene.run(session.page);
        } finally {
          await session.finalize();
        }
      }
    }
  } finally {
    fs.rmSync(path.join(OUTPUT_ROOT, '.tmp'), { recursive: true, force: true });
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

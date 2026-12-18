import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Aperture, ArrowUp, Check, Mic, MicOff, Plus, X } from "lucide-react";
import { executeAssistantCommand } from "../services/assistantService";
import { openMediaDetail } from "../services/mediaDetails";
import { saveLibraryItem } from "../services/libraryStore";
import ThoughtLine from "./ThoughtLine";

const FLOATING_SPRITE_SIZE = 58;
const FLOATING_SPRITE_SCALE = 0.44;
const DOCK_SPRITE_SIZE = 54;
const DOCK_SPRITE_SCALE = 0.42;

const HINT_CHIPS = [
  "Add LOST to watchlist",
  "Mark Stranger Things S2 done",
  "Suggest tense sci-fi",
];

// Core mass + 5 slightly asymmetric outer lobes (organic soot-sprite silhouette)
const LOBES = [
  { x: 1, y: 2, r: 30, p: 0.0 },
  { x: -5, y: -23, r: 22, p: 1.1 },
  { x: 22, y: -13, r: 19, p: 2.7 },
  { x: 23, y: 16, r: 20, p: 4.2 },
  { x: -18, y: 20, r: 22, p: 5.5 },
  { x: -24, y: -8, r: 18, p: 7.1 },
];

function isDocumentDark() {
  if (typeof document === "undefined") return true;
  const root = document.documentElement;
  return root.classList.contains("dark") || root.getAttribute("data-theme") === "dark";
}

function drawPill(ctx, x, y, w, h) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x - w / 2, y - h / 2, w, h, w / 2);
  } else {
    const r = w / 2;
    ctx.arc(x, y - h / 2 + r, r, Math.PI, Math.PI * 2);
    ctx.arc(x, y + h / 2 - r, r, 0, Math.PI);
    ctx.closePath();
  }
  ctx.fill();
}

export default function CinemaSprite({
  onNavigate,
  onOpenFusion,
  onOpenWrap,
  onOpenImport,
  variant = "floating",
  isCommandOpen: controlledOpen,
  onCommandOpenChange,
  summonSignal = 0,
}) {
  const isDock = variant === "dock";
  const spriteSize = isDock ? DOCK_SPRITE_SIZE : FLOATING_SPRITE_SIZE;
  const spriteScale = isDock ? DOCK_SPRITE_SCALE : FLOATING_SPRITE_SCALE;

  const containerRef = useRef(null);
  const chipsPortalRef = useRef(null);
  const restSlotRef = useRef(null);
  const canvasRef = useRef(null);
  const inputRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceCancelledRef = useRef(false);
  const timersRef = useRef([]);
  const voiceHintTimerRef = useRef(null);
  const shouldFocusOnMountRef = useRef(false);
  const lastSummonSignalRef = useRef(summonSignal);

  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isCommandOpen = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;
  const setIsCommandOpen = useCallback(
    (updater) => {
      if (controlledOpen !== undefined) {
        const next = typeof updater === "function" ? updater(controlledOpen) : updater;
        onCommandOpenChange?.(next);
      } else {
        setUncontrolledOpen(updater);
      }
    },
    [controlledOpen, onCommandOpenChange]
  );

  const [isBarMounted, setIsBarMounted] = useState(false);
  const [isBarVisible, setIsBarVisible] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [spriteState, setSpriteState] = useState("idle"); // 'idle' | 'listening' | 'thinking' | 'happy'
  const [flightPos, setFlightPos] = useState({
    dx: 0,
    dy: 0,
    scale: 1,
    opacity: 1,
    transitionStyle: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)",
    lean: 0,
    bubbleRightAlign: true,
  });
  const [isSummoning, setIsSummoning] = useState(false);
  const [summonPulseSeq, setSummonPulseSeq] = useState(0);
  const [speechBubble, setSpeechBubble] = useState(null); // { text, ok } | null
  const [recommendations, setRecommendations] = useState([]);
  const [recommendationReply, setRecommendationReply] = useState("");
  const [chatReply, setChatReply] = useState("");
  const [addedWatchlistKeys, setAddedWatchlistKeys] = useState({});
  const [voiceHint, setVoiceHint] = useState("");
  const [thoughtSeed, setThoughtSeed] = useState(0);

  const speechCtor =
    typeof window !== "undefined"
      ? window.SpeechRecognition || window.webkitSpeechRecognition || null
      : null;

  const animRef = useRef({
    time: 0,
    mouseX: null,
    mouseY: null,
    currentEyeX: 0,
    currentEyeY: 0,
    eyeScale: 1.0,
    blinkTarget: 1.0,
    currentBlink: 1.0,
    bodyScaleX: 1.0,
    bodyScaleY: 1.0,
    flightLean: 0,
    targetFlightLean: 0,
    isCommandOpen: false,
    mode: "idle",
    isDark: isDocumentDark(),
  });

  const scheduleTimer = useCallback((fn, ms) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  // Keep canvas mode, command tilt & flight lean synchronized with React state
  useEffect(() => {
    animRef.current.mode = spriteState;
    animRef.current.targetFlightLean = flightPos.lean || 0;
    animRef.current.isCommandOpen = isCommandOpen && flightPos.dx === 0 && flightPos.dy === 0;
    if (spriteState === "happy") {
      animRef.current.bodyScaleX = 1.18;
      animRef.current.bodyScaleY = 0.82;
    }
  }, [spriteState, flightPos.lean, flightPos.dx, flightPos.dy, isCommandOpen]);

  // Smooth open/close lifecycle for command bar (allows exit spring animation)
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let unmountTimer = null;

    if (isCommandOpen) {
      raf1 = requestAnimationFrame(() => {
        setIsBarMounted(true);
        raf2 = requestAnimationFrame(() => {
          setIsBarVisible(true);
        });
      });
    } else {
      raf1 = requestAnimationFrame(() => {
        setIsBarVisible(false);
      });
      unmountTimer = window.setTimeout(() => {
        setIsBarMounted(false);
        setIsInputFocused(false);
        setRecommendations([]);
        setRecommendationReply("");
        setChatReply("");
      }, 190);
    }

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (unmountTimer) window.clearTimeout(unmountTimer);
    };
  }, [isCommandOpen]);

  // Auto-focus desktop command input once mounted when summoned/opened
  useEffect(() => {
    if (isCommandOpen && isBarMounted && shouldFocusOnMountRef.current) {
      shouldFocusOnMountRef.current = false;
      const rafId = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(rafId);
    }
    return undefined;
  }, [isCommandOpen, isBarMounted]);

  // Dynamic summon animation when triggered from top Searchbar icon
  useEffect(() => {
    if (isDock || summonSignal === lastSummonSignalRef.current) return undefined;
    lastSummonSignalRef.current = summonSignal;

    clearScheduledTimers();
    shouldFocusOnMountRef.current = true;
    setFlightPos({
      dx: 0,
      dy: 0,
      scale: 1,
      opacity: 1,
      lean: 0,
      bubbleRightAlign: true,
      transitionStyle: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
    });

    setSummonPulseSeq((seq) => seq + 1);
    setIsSummoning(false);
    const rafId = requestAnimationFrame(() => {
      setIsSummoning(true);
    });

    animRef.current.bodyScaleX = 1.18;
    animRef.current.bodyScaleY = 0.82;
    animRef.current.blinkTarget = 0.06;

    scheduleTimer(() => {
      animRef.current.blinkTarget = 1.0;
      setSpriteState("happy");
    }, 95);

    scheduleTimer(() => {
      setIsSummoning(false);
    }, 520);

    scheduleTimer(() => {
      setSpriteState((prev) => (prev === "happy" ? "idle" : prev));
    }, 950);

    return () => cancelAnimationFrame(rafId);
  }, [clearScheduledTimers, isDock, scheduleTimer, summonSignal]);

  // Page-load / refresh intro swoop from viewport center to resting corner
  useLayoutEffect(() => {
    if (typeof window === "undefined") return undefined;
    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return undefined;

    const restRect = restSlotRef.current?.getBoundingClientRect();
    if (!restRect) return undefined;

    const restCx = restRect.left + restRect.width / 2;
    const restCy = restRect.top + restRect.height / 2;
    const centerDx = Math.round(window.innerWidth / 2 - restCx);
    const centerDy = Math.round(window.innerHeight / 2 - restCy);

    // Place silently at center pre-pop (scale 0.25, opacity 0, zero transition)
    setFlightPos({
      dx: centerDx,
      dy: centerDy,
      scale: 0.25,
      opacity: 0,
      transitionStyle: "none",
      lean: 0,
      bubbleRightAlign: true,
    });

    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        // 1. Soft pop-in to scale(1.12) over 350ms
        setFlightPos({
          dx: centerDx,
          dy: centerDy,
          scale: 1.12,
          opacity: 1,
          transitionStyle:
            "transform 350ms cubic-bezier(0.22, 1.25, 0.36, 1), opacity 350ms ease-out",
          lean: 0,
          bubbleRightAlign: true,
        });
      });
    });

    // 2. Cheerful blink / happy bounce while holding briefly in center (~450ms hold)
    scheduleTimer(() => {
      setFlightPos((prev) => ({
        ...prev,
        scale: 1,
        transitionStyle: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
      }));
      animRef.current.blinkTarget = 0.06;
      scheduleTimer(() => {
        animRef.current.blinkTarget = 1.0;
        setSpriteState("happy");
      }, 110);
    }, 360);

    // 3. Swoop smoothly down to resting corner (0, 0) over 720ms with velocity lean
    scheduleTimer(() => {
      setSpriteState("idle");
      setFlightPos({
        dx: 0,
        dy: 0,
        scale: 1,
        opacity: 1,
        transitionStyle: "transform 720ms cubic-bezier(0.22, 1, 0.36, 1)",
        lean: 0.14,
        bubbleRightAlign: true,
      });
    }, 840);

    // 4. Tactile squash-and-stretch landing settle on arrival
    scheduleTimer(() => {
      setFlightPos({
        dx: 0,
        dy: 0,
        scale: 1,
        opacity: 1,
        transitionStyle: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)",
        lean: 0,
        bubbleRightAlign: true,
      });
      animRef.current.bodyScaleX = 1.08;
      animRef.current.bodyScaleY = 0.92;
    }, 1560);

    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [scheduleTimer]);

  // Track theme polarity live (Light vs Dark mode / Galaxy override)
  useEffect(() => {
    const syncTheme = () => {
      animRef.current.isDark = isDocumentDark();
    };
    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  // Main Canvas animation loop & window pointer tracking
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const offCanvas = document.createElement("canvas");
    const offCtx = offCanvas.getContext("2d");
    if (!offCtx) return undefined;

    const animState = animRef.current;
    let rafId = 0;
    let blinkTimeout = null;
    let blinkCloseTimeout = null;
    let disposed = false;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const px = Math.round(spriteSize * dpr);
      canvas.width = px;
      canvas.height = px;
      offCanvas.width = px;
      offCanvas.height = px;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      offCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onPointerMove = (e) => {
      animState.mouseX = e.clientX;
      animState.mouseY = e.clientY;
    };

    const onTouchMove = (e) => {
      if (e.touches && e.touches.length > 0) {
        animState.mouseX = e.touches[0].clientX;
        animState.mouseY = e.touches[0].clientY;
      }
    };

    const scheduleBlink = () => {
      const delay = 1800 + Math.random() * 3200;
      blinkTimeout = window.setTimeout(() => {
        if (disposed) return;
        if (animState.mode !== "happy" && animState.mode !== "listening") {
          animState.blinkTarget = 0.06;
          blinkCloseTimeout = window.setTimeout(() => {
            if (!disposed) animState.blinkTarget = 1.0;
          }, 120);
        }
        scheduleBlink();
      }, delay);
    };

    const render = () => {
      if (disposed) return;
      const s = animState;
      s.time += 0.03;

      const isThinking = s.mode === "thinking";
      const isListening = s.mode === "listening";
      const isHappy = s.mode === "happy";

      // Idle float vs excited thinking bob
      const hoverAmp = isThinking ? 5.5 : 6.5;
      const hoverFreq = isThinking ? 2.8 : 0.85;
      const hoverOffset = Math.sin(s.time * hoverFreq) * hoverAmp;

      let targetEyeX = 0;
      let targetEyeY = isThinking ? -4 : 0;
      let normX = 0;

      const centerYOffset = isDock ? 23 : 27;

      if (s.mouseX !== null && s.mouseY !== null && !isThinking) {
        const rect = canvas.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2 - 4 + hoverOffset * spriteScale;
        const dx = s.mouseX - centerX;
        const dy = s.mouseY - centerY;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const maxEyeDist = 11;
        const mappedDist = Math.min(dist * 0.025, maxEyeDist);

        targetEyeX = Math.cos(angle) * mappedDist;
        targetEyeY = Math.sin(angle) * mappedDist;
        normX = Math.max(-1, Math.min(1, dx / Math.max(240, window.innerWidth / 2.2)));
      }

      const targetEyeScale = isListening ? 1.18 : 1.0;
      s.eyeScale += (targetEyeScale - s.eyeScale) * 0.18;
      s.currentEyeX += (targetEyeX - s.currentEyeX) * 0.15;
      s.currentEyeY += (targetEyeY - s.currentEyeY) * 0.15;
      s.currentBlink += (s.blinkTarget - s.currentBlink) * 0.4;
      s.bodyScaleX += (1.0 - s.bodyScaleX) * 0.13;
      s.bodyScaleY += (1.0 - s.bodyScaleY) * 0.13;
      s.flightLean += (s.targetFlightLean - s.flightLean) * 0.14;

      const commandTilt = s.isCommandOpen ? -((4.5 * Math.PI) / 180) : 0;
      const bodyTilt = normX * ((6 * Math.PI) / 180) + s.flightLean + commandTilt;
      const eyeTilt = normX * ((4 * Math.PI) / 180);

      const hoverNorm = (hoverOffset + hoverAmp) / (hoverAmp * 2);
      const shadowScale = 0.84 + hoverNorm * 0.2;

      // 1. Render unified 3D satin-clay body into scratch canvas
      offCtx.globalCompositeOperation = "source-over";
      offCtx.clearRect(0, 0, spriteSize, spriteSize);
      offCtx.save();
      offCtx.translate(spriteSize / 2, centerYOffset);
      offCtx.scale(spriteScale, spriteScale);
      offCtx.translate(0, hoverOffset);
      offCtx.rotate(bodyTilt);
      offCtx.scale(s.bodyScaleX, s.bodyScaleY);

      offCtx.fillStyle = "#e11d48";
      offCtx.beginPath();
      for (const lobe of LOBES) {
        const wobble = Math.sin(s.time * 1.15 + lobe.p) * 1.2;
        const r = lobe.r + wobble;
        offCtx.moveTo(lobe.x + r, lobe.y);
        offCtx.arc(lobe.x, lobe.y, r, 0, Math.PI * 2);
      }
      offCtx.fill();

      offCtx.globalCompositeOperation = "source-atop";

      const baseGrad = offCtx.createRadialGradient(-16, -20, 4, 4, 8, 56);
      baseGrad.addColorStop(0.0, "#fda4af");
      baseGrad.addColorStop(0.24, "#fb7185");
      baseGrad.addColorStop(0.58, "#e11d48");
      baseGrad.addColorStop(0.86, "#881337");
      baseGrad.addColorStop(1.0, "#4c0519");
      offCtx.fillStyle = baseGrad;
      offCtx.fillRect(-68, -68, 136, 136);

      // Soft satin specular sheen
      offCtx.save();
      offCtx.translate(-15, -20);
      offCtx.rotate(-0.48);
      offCtx.scale(1.35, 0.72);
      const sheenGrad = offCtx.createRadialGradient(0, 0, 1, 0, 0, 22);
      sheenGrad.addColorStop(0.0, "rgba(255, 255, 255, 0.32)");
      sheenGrad.addColorStop(0.55, "rgba(255, 255, 255, 0.11)");
      sheenGrad.addColorStop(1.0, "rgba(255, 255, 255, 0)");
      offCtx.fillStyle = sheenGrad;
      offCtx.fillRect(-28, -28, 56, 56);
      offCtx.restore();

      // Warm bottom-right bounce light
      const rimGrad = offCtx.createRadialGradient(22, 22, 2, 16, 16, 34);
      rimGrad.addColorStop(0.0, "rgba(251, 113, 133, 0.28)");
      rimGrad.addColorStop(0.55, "rgba(251, 113, 133, 0.09)");
      rimGrad.addColorStop(1.0, "rgba(251, 113, 133, 0)");
      offCtx.fillStyle = rimGrad;
      offCtx.fillRect(-68, -68, 136, 136);

      offCtx.restore();
      offCtx.globalCompositeOperation = "source-over";

      // 2. Main canvas pass
      ctx.clearRect(0, 0, spriteSize, spriteSize);

      // Diffused ground shadow pill
      ctx.save();
      ctx.translate(spriteSize / 2, centerYOffset + 61 * spriteScale);
      ctx.scale(shadowScale, shadowScale * 0.28);
      const shadowMaxAlpha = s.isDark ? 0.55 : 0.28;
      const shadowAlpha = shadowMaxAlpha * (0.58 + hoverNorm * 0.42);
      const shadowGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      if (s.isDark) {
        shadowGrad.addColorStop(0.0, `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`);
        shadowGrad.addColorStop(0.65, `rgba(0, 0, 0, ${(shadowAlpha * 0.35).toFixed(3)})`);
        shadowGrad.addColorStop(1.0, "rgba(0, 0, 0, 0)");
      } else {
        shadowGrad.addColorStop(0.0, `rgba(136, 19, 55, ${shadowAlpha.toFixed(3)})`);
        shadowGrad.addColorStop(0.65, `rgba(136, 19, 55, ${(shadowAlpha * 0.35).toFixed(3)})`);
        shadowGrad.addColorStop(1.0, "rgba(136, 19, 55, 0)");
      }
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.drawImage(offCanvas, 0, 0, spriteSize, spriteSize);

      // Expressive eyes
      ctx.save();
      ctx.translate(spriteSize / 2, centerYOffset);
      ctx.scale(spriteScale, spriteScale);
      ctx.translate(0, hoverOffset);
      ctx.rotate(bodyTilt);
      ctx.scale(s.bodyScaleX, s.bodyScaleY);

      ctx.translate(s.currentEyeX, s.currentEyeY - 2);
      ctx.rotate(eyeTilt);
      ctx.scale(s.eyeScale, s.currentBlink * s.eyeScale);

      ctx.shadowColor = "rgba(76, 5, 25, 0.35)";
      ctx.shadowBlur = 3;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1;

      if (isHappy) {
        ctx.strokeStyle = "#FFFDFC";
        ctx.lineWidth = 3.5;
        ctx.lineCap = "round";

        ctx.beginPath();
        ctx.moveTo(-13, 1);
        ctx.quadraticCurveTo(-7.5, -6, -2, 1);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(2, 1);
        ctx.quadraticCurveTo(7.5, -6, 13, 1);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#FFFDFC";
        drawPill(ctx, -7.5, 0, 11, 19);
        drawPill(ctx, 7.5, 0, 11, 19);
      }

      ctx.restore();

      rafId = requestAnimationFrame(render);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("mousemove", onPointerMove, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    scheduleBlink();
    rafId = requestAnimationFrame(render);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (blinkTimeout) clearTimeout(blinkTimeout);
      if (blinkCloseTimeout) clearTimeout(blinkCloseTimeout);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onPointerMove);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [isDock, spriteSize, spriteScale]);

  // Unmount timer & recognition cleanup
  useEffect(() => {
    return () => {
      clearScheduledTimers();
      if (voiceHintTimerRef.current) window.clearTimeout(voiceHintTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
  }, [clearScheduledTimers]);

  const stopVoiceInput = useCallback((shouldAbort = true) => {
    voiceCancelledRef.current = Boolean(shouldAbort);
    if (recognitionRef.current) {
      try {
        if (shouldAbort && recognitionRef.current.abort) {
          recognitionRef.current.abort();
        } else {
          recognitionRef.current.stop();
        }
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setSpriteState((prev) => (prev === "listening" ? "idle" : prev));
  }, []);

  const flyToNavAndCelebrate = useCallback(
    (targetNavId, message) => {
      clearScheduledTimers();

      const restRect = restSlotRef.current?.getBoundingClientRect();
      const targetEl = targetNavId
        ? document.querySelector(`[data-nav-id="${targetNavId}"]`)
        : null;
      const targetRect = targetEl?.getBoundingClientRect();

      let dx = 0;
      let dy = 0;
      let lean = 0;
      let bubbleRightAlign = true;

      if (restRect && targetRect) {
        const restCx = restRect.left + restRect.width / 2;
        const restCy = restRect.top + restRect.height / 2;
        const isBottomDock = targetRect.top > window.innerHeight * 0.65;
        const isLeftDock = !isBottomDock && targetRect.left < window.innerWidth * 0.35;

        let destX = isBottomDock
          ? targetRect.left + targetRect.width / 2
          : isLeftDock
          ? targetRect.right + 44
          : targetRect.left - 44;
        let destY = isBottomDock
          ? targetRect.top - 52
          : targetRect.top + targetRect.height / 2;

        destX = Math.max(46, Math.min(window.innerWidth - 46, destX));
        destY = Math.max(46, Math.min(window.innerHeight - 46, destY));

        dx = Math.round(destX - restCx);
        dy = Math.round(destY - restCy);
        lean = Math.max(-0.18, Math.min(0.18, dx / 1200));
        bubbleRightAlign = destX >= window.innerWidth * 0.45;
      }

      setFlightPos({
        dx,
        dy,
        scale: 1,
        opacity: 1,
        transitionStyle: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)",
        lean,
        bubbleRightAlign,
      });

      // Arrive beside dock -> straighten lean, smile, show speech bubble
      scheduleTimer(() => {
        setFlightPos((prev) => ({ ...prev, lean: 0 }));
        setSpriteState("happy");
        setSpeechBubble({ text: message, ok: true });
      }, 620);

      // Glide back to corner after ~1.8s at destination
      scheduleTimer(() => {
        setSpeechBubble(null);
        setFlightPos((prev) => ({
          ...prev,
          dx: 0,
          dy: 0,
          scale: 1,
          opacity: 1,
          transitionStyle: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)",
          lean: -lean * 0.85,
          bubbleRightAlign: true,
        }));
      }, 2400);

      // Settle back into calm idle
      scheduleTimer(() => {
        setFlightPos({
          dx: 0,
          dy: 0,
          scale: 1,
          opacity: 1,
          transitionStyle: "transform 650ms cubic-bezier(0.22, 1, 0.36, 1)",
          lean: 0,
          bubbleRightAlign: true,
        });
        setSpriteState("idle");
      }, 3050);
    },
    [clearScheduledTimers, scheduleTimer]
  );

  const runCommand = useCallback(
    async (rawText) => {
      const cmdText = String(rawText || "").trim();
      if (!cmdText || spriteState === "thinking") return;

      clearScheduledTimers();
      stopVoiceInput();
      setThoughtSeed((s) => s + 1);
      setRecommendations([]);
      setRecommendationReply("");
      setChatReply("");
      setSpeechBubble(null);
      setSpriteState("thinking");

      const result = await executeAssistantCommand(cmdText, {
        onNavigate,
        onOpenFusion,
        onOpenWrap,
        onOpenImport,
      });

      const recItems = result.recommendedItems || result.recommendations || [];
      if (recItems.length > 0) {
        setRecommendations(recItems.slice(0, 3));
        setRecommendationReply(result.message || "Curated picks for you");
        setAddedWatchlistKeys({});
        setInputValue("");
        setIsCommandOpen(true);
        setSpriteState("happy");
        scheduleTimer(() => {
          setSpriteState("idle");
        }, 1500);
      } else if (result.isChatReply) {
        setChatReply(result.message || "Here's what I found.");
        setInputValue("");
        setIsCommandOpen(true);
        setSpriteState("happy");
        scheduleTimer(() => {
          setSpriteState("idle");
        }, 1200);
      } else if (result.ok && result.targetNavId) {
        setIsCommandOpen(false);
        setInputValue("");
        if (isDock) {
          scheduleTimer(() => {
            flyToNavAndCelebrate(result.targetNavId, result.message);
          }, 90);
        } else {
          flyToNavAndCelebrate(result.targetNavId, result.message);
        }
      } else if (result.ok) {
        setIsCommandOpen(false);
        setInputValue("");
        setSpriteState("happy");
        setSpeechBubble({ text: result.message, ok: true });
        scheduleTimer(() => {
          setSpeechBubble(null);
          setSpriteState("idle");
        }, 1800);
      } else {
        setIsCommandOpen(false);
        setInputValue("");
        setSpriteState("idle");
        setSpeechBubble({ text: result.message, ok: false });
        scheduleTimer(() => {
          setSpeechBubble(null);
        }, 3200);
      }
    },
    [
      clearScheduledTimers,
      flyToNavAndCelebrate,
      isDock,
      onNavigate,
      onOpenFusion,
      onOpenImport,
      onOpenWrap,
      scheduleTimer,
      setIsCommandOpen,
      spriteState,
      stopVoiceInput,
    ]
  );

  // Cmd/Ctrl + J hotkey & Escape/outside-click dismissal
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        clearScheduledTimers();
        setFlightPos((prev) =>
          prev.dx || prev.dy
            ? {
                dx: 0,
                dy: 0,
                scale: 1,
                opacity: 1,
                lean: 0,
                bubbleRightAlign: true,
                transitionStyle: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
              }
            : prev
        );
        setIsCommandOpen((prev) => {
          const next = !prev;
          if (next) {
            shouldFocusOnMountRef.current = true;
            window.setTimeout(() => inputRef.current?.focus(), 20);
          } else {
            stopVoiceInput();
          }
          return next;
        });
        return;
      }
      if (e.key === "Escape") {
        if (isCommandOpen) {
          setIsCommandOpen(false);
          stopVoiceInput();
        }
        if (speechBubble) {
          setSpeechBubble(null);
        }
      }
    };

    const onPointerDownOutside = (e) => {
      const inContainer = containerRef.current?.contains(e.target);
      const inChips = chipsPortalRef.current?.contains(e.target);
      const inTrigger = Boolean(e.target?.closest?.('[data-sprite-trigger="true"]'));
      if (isCommandOpen && !inContainer && !inChips && !inTrigger) {
        setIsCommandOpen(false);
        stopVoiceInput();
        setVoiceHint("");
        setChatReply("");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDownOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDownOutside);
    };
  }, [clearScheduledTimers, isCommandOpen, setIsCommandOpen, speechBubble, stopVoiceInput]);

  const handleQuickAddWatchlist = async (rec, e) => {
    e.stopPropagation();
    const key = rec.id || rec.title;
    if (!key || addedWatchlistKeys[key]) return;
    setAddedWatchlistKeys((prev) => ({ ...prev, [key]: true }));
    await saveLibraryItem({ ...rec, rating: null, favorite: false, status: "Planned" }).catch(() => {});
    window.dispatchEvent(
      new CustomEvent("35mm:toast", {
        detail: { title: `Added ${rec.title}`, subtitle: "Saved to Planned watchlist" },
      })
    );
  };

  const handleToggleVoice = () => {
    if (!speechCtor) {
      inputRef.current?.focus();
      setVoiceHint("Voice requires HTTPS — use your keyboard mic or deploy live");
      if (voiceHintTimerRef.current) window.clearTimeout(voiceHintTimerRef.current);
      voiceHintTimerRef.current = window.setTimeout(() => setVoiceHint(""), 3800);
      return;
    }
    setVoiceHint("");
    if (spriteState === "listening") {
      // Stop cleanly without aborting so any already-spoken words submit
      stopVoiceInput(false);
      return;
    }

    try {
      voiceCancelledRef.current = false;
      const recognition = new speechCtor();
      recognition.lang = "en-US";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognitionRef.current = recognition;

      let latestFinal = "";
      let latestInterim = "";

      setSpriteState("listening");

      recognition.onresult = (event) => {
        let interim = "";
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalText += transcript;
          } else {
            interim += transcript;
          }
        }
        if (finalText) latestFinal = `${latestFinal} ${finalText}`.trim();
        latestInterim = interim.trim();
        setInputValue(latestFinal || latestInterim);
      };

      recognition.onerror = () => {
        recognitionRef.current = null;
        setSpriteState((prev) => (prev === "listening" ? "idle" : prev));
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        const cancelled = voiceCancelledRef.current;
        voiceCancelledRef.current = false;
        const spoken = (latestFinal || latestInterim).trim();
        if (!cancelled && spoken) {
          runCommand(spoken);
        } else {
          setSpriteState((prev) => (prev === "listening" ? "idle" : prev));
        }
      };

      recognition.start();
    } catch {
      setSpriteState("idle");
    }
  };

  const handleSpriteClick = () => {
    clearScheduledTimers();
    setFlightPos((prev) =>
      prev.dx || prev.dy
        ? {
            dx: 0,
            dy: 0,
            scale: 1,
            opacity: 1,
            lean: 0,
            bubbleRightAlign: true,
            transitionStyle: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
          }
        : prev
    );
    if (!isCommandOpen && spriteState === "idle") {
      setSpriteState("happy");
      scheduleTimer(() => {
        setSpriteState((prev) => (prev === "happy" ? "idle" : prev));
      }, 1000);
    }

    setIsCommandOpen((prev) => {
      const next = !prev;
      if (next) {
        shouldFocusOnMountRef.current = true;
        window.setTimeout(() => inputRef.current?.focus(), 30);
      } else {
        stopVoiceInput();
        setVoiceHint("");
        setChatReply("");
      }
      return next;
    });
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    runCommand(inputValue);
  };

  const showChipsStrip =
    recommendations.length === 0 && !chatReply && !inputValue.trim() && spriteState !== "thinking";

  const slimChipsStrip = showChipsStrip ? (
    <div
      className={
        isDock
          ? "flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar px-4 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent_0%,black_6%,black_94%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_right,transparent_0%,black_6%,black_94%,transparent_100%)]"
          : "flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      }
    >
      {HINT_CHIPS.map((chip) => (
        <button
          key={chip}
          type="button"
          onClick={() => runCommand(chip)}
          className="shrink-0 whitespace-nowrap rounded-full border border-black/[0.08] dark:border-white/[0.1] bg-white/75 dark:bg-[#141115]/80 px-2.5 py-1 text-[11px] font-medium text-[var(--mv-muted)] backdrop-blur-xl shadow-xs hover:border-[#e11d48]/45 hover:bg-[#e11d48]/10 hover:text-[#e11d48] transition-colors duration-150 cursor-pointer"
        >
          {chip}
        </button>
      ))}
    </div>
  ) : null;

  const chatReplyBlock = chatReply ? (
    <div className="relative pr-7">
      <p className="text-[13.5px] leading-relaxed text-[var(--mv-text)]">{chatReply}</p>
      <button
        type="button"
        onClick={() => setChatReply("")}
        aria-label="Clear reply"
        className="absolute top-0 right-0 p-0.5 text-[var(--mv-muted)] hover:text-[var(--mv-text)] cursor-pointer transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null;

  const micButton = (
    <button
      type="button"
      onClick={handleToggleVoice}
      aria-label={spriteState === "listening" ? "Stop voice input" : "Start voice command"}
      title={
        speechCtor
          ? spriteState === "listening"
            ? "Listening… click to stop"
            : "Voice command"
          : "Voice requires HTTPS"
      }
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-all cursor-pointer ${
        spriteState === "listening"
          ? "border-[#e11d48] bg-[#e11d48] text-white shadow-[0_0_12px_rgba(225,29,72,0.5)] animate-pulse"
          : "border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.06] text-[var(--mv-muted)] hover:text-[var(--mv-text)]"
      }`}
    >
      {spriteState === "listening" ? (
        <MicOff className="h-3.5 w-3.5" />
      ) : (
        <Mic className="h-3.5 w-3.5" />
      )}
    </button>
  );

  const renderPosterGrid = (compactMobile = false) =>
    recommendations.length > 0 ? (
      <div className={compactMobile ? "space-y-2.5" : "mb-3.5 space-y-3"}>
        <div className="relative pr-7">
          <p className="text-[13.5px] font-medium leading-relaxed text-[var(--mv-text)]">
            {recommendationReply}
          </p>
          <button
            type="button"
            onClick={() => {
              setRecommendations([]);
              setRecommendationReply("");
            }}
            aria-label="Clear recommendations"
            className="absolute top-0 right-0 p-0.5 text-[var(--mv-muted)] hover:text-[var(--mv-text)] cursor-pointer transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {recommendations.map((rec) => {
            const recKey = rec.id || rec.title;
            const posterSrc = rec.posterUrl || rec.poster;
            const isAdded = Boolean(addedWatchlistKeys[recKey]);
            return (
              <div
                key={recKey}
                onClick={() => {
                  openMediaDetail(rec);
                  setIsCommandOpen(false);
                  setRecommendations([]);
                  setRecommendationReply("");
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openMediaDetail(rec);
                    setIsCommandOpen(false);
                    setRecommendations([]);
                    setRecommendationReply("");
                  }
                }}
                title={`${rec.title}${rec.year ? ` (${rec.year})` : ""}`}
                className="group flex flex-col text-left cursor-pointer outline-none"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-black/10 dark:border-white/10 bg-zinc-900/20 dark:bg-black/40 shadow-xs transition-all duration-150 group-hover:border-[#e11d48]/60 group-hover:-translate-y-0.5">
                  {posterSrc ? (
                    <img
                      src={posterSrc}
                      alt={rec.title}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-2 text-center text-[11px] font-semibold text-[var(--mv-muted)]">
                      {rec.title}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={(e) => handleQuickAddWatchlist(rec, e)}
                    aria-label={isAdded ? `Added ${rec.title} to watchlist` : `Add ${rec.title} to watchlist`}
                    title={isAdded ? "In Watchlist" : "Add to Watchlist"}
                    className={`absolute top-1.5 right-1.5 z-10 grid h-6 w-6 place-items-center rounded-full backdrop-blur-md transition-all cursor-pointer ${
                      isAdded
                        ? "bg-[#e11d48] text-white opacity-100 shadow-sm"
                        : "bg-black/65 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[#e11d48]"
                    }`}
                  >
                    {isAdded ? <Check className="h-3 w-3" /> : <Plus className="h-3.5 w-3.5" />}
                  </button>

                  {rec.rating != null && (
                    <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums backdrop-blur-xs">
                      ★ {Number(rec.rating).toFixed(1)}
                    </span>
                  )}
                </div>

                <span className="mt-1.5 line-clamp-1 text-xs font-semibold text-[var(--mv-text)] group-hover:text-[#e11d48] transition-colors">
                  {rec.title}
                </span>
                {rec.year && (
                  <span className="text-[10px] text-[var(--mv-muted)] tabular-nums">
                    {rec.year}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    ) : null;

  const bubblePosClass =
    isDock && flightPos.dx === 0 && flightPos.dy === 0
      ? "left-1/2 -translate-x-1/2"
      : flightPos.bubbleRightAlign
      ? "right-0"
      : "left-0";

  // Mobile (< md): Symmetrical dock slot morphing smoothly into frosted-glass Chat Input Bar
  if (isDock) {
    const mobilePortalElements =
      isCommandOpen && showChipsStrip && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={chipsPortalRef}
              className="fixed bottom-[82px] left-0 right-0 z-50 pointer-events-auto"
            >
              {slimChipsStrip}
            </div>,
            document.body
          )
        : null;

    return (
      <div
        ref={containerRef}
        className={
          isCommandOpen
            ? "relative z-20 flex w-full items-center overflow-visible"
            : "relative z-20 flex h-10 w-[54px] shrink-0 items-center justify-center overflow-visible"
        }
      >
        {mobilePortalElements}

        {/* Floating Results Card / Conversational Reply / ThoughtLine / Voice Hint directly above morphed input bar */}
        {isCommandOpen &&
          (voiceHint ||
            spriteState === "thinking" ||
            recommendations.length > 0 ||
            chatReply) && (
          <div className="pointer-events-none absolute bottom-full left-0 right-0 mb-2.5 flex flex-col gap-2">
            {voiceHint && (
              <div
                role="status"
                className="pointer-events-auto self-center rounded-full border border-black/10 dark:border-white/14 bg-white/90 dark:bg-[#110e13]/88 px-3 py-1 text-[11px] font-medium text-[var(--mv-muted)] shadow-lg backdrop-blur-2xl"
              >
                {voiceHint}
              </div>
            )}

            {spriteState === "thinking" &&
              recommendations.length === 0 &&
              !chatReply && (
              <div className="pointer-events-auto rounded-2xl border border-black/10 dark:border-white/14 bg-white/90 dark:bg-[#110e13]/88 px-3.5 py-2.5 shadow-[0_20px_44px_-14px_rgba(0,0,0,0.22)] dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
                <ThoughtLine active seed={thoughtSeed} />
              </div>
            )}

            {(recommendations.length > 0 || chatReply) && (
              <div className="pointer-events-auto rounded-2xl border border-black/10 dark:border-white/14 bg-white/90 dark:bg-[#110e13]/88 p-3.5 mb-0.5 shadow-[0_20px_44px_-14px_rgba(0,0,0,0.22)] dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.85)] backdrop-blur-2xl max-h-[60vh] overflow-y-auto space-y-2.5">
                {spriteState === "thinking" && (
                  <ThoughtLine active seed={thoughtSeed} />
                )}
                {recommendations.length > 0 ? renderPosterGrid(true) : chatReplyBlock}
              </div>
            )}
          </div>
        )}

        {/* Morphed Input Bar Layout (tap left Sprite or outside backdrop to close; no extra X button) */}
        <div
          className={
            isCommandOpen
              ? "flex w-full items-center gap-2"
              : "flex items-center justify-center"
          }
        >
          <div
            ref={restSlotRef}
            className={
              isCommandOpen
                ? "relative h-8 w-8 shrink-0 flex items-center justify-center"
                : "relative h-[54px] w-[54px] shrink-0 -translate-y-3 drop-shadow-[0_6px_12px_rgba(225,29,72,0.28)]"
            }
          >
            <div
              style={{
                opacity: flightPos.opacity,
                transform: isCommandOpen
                  ? "scale(0.62)"
                  : `translate3d(${flightPos.dx}px, ${flightPos.dy}px, 0) scale(${flightPos.scale})`,
                transition: flightPos.transitionStyle,
              }}
              className="relative h-[54px] w-[54px] shrink-0"
            >
              {!isCommandOpen && speechBubble && (
                <div
                  role="status"
                  className={`pointer-events-auto absolute bottom-full mb-2 w-max max-w-[240px] rounded-2xl border px-3 py-1.5 text-[11px] font-semibold shadow-xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150 flex items-center gap-2 ${bubblePosClass} ${
                    speechBubble.ok
                      ? "border-black/10 dark:border-white/15 bg-white/92 dark:bg-[#141216]/92 text-[var(--mv-text)]"
                      : "border-rose-500/30 bg-white/95 dark:bg-[#1b1216]/95 text-[var(--mv-text)]"
                  }`}
                >
                  <span className="leading-snug">{speechBubble.text}</span>
                  <button
                    type="button"
                    onClick={() => setSpeechBubble(null)}
                    aria-label="Dismiss bubble"
                    className="text-[var(--mv-muted)] hover:text-[var(--mv-text)] cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              {spriteState === "listening" && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-1 rounded-full bg-[#e11d48]/30 blur-md animate-ping"
                />
              )}

              <button
                type="button"
                onClick={handleSpriteClick}
                aria-label={isCommandOpen ? "Close 35mm bar" : "35mm Assistant Sprite (Cmd+J)"}
                aria-expanded={isCommandOpen}
                title={isCommandOpen ? "Back to navigation dock" : "Ask 35mm"}
                className={`pointer-events-auto relative h-[54px] w-[54px] rounded-full flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#e11d48]/70 transition-transform active:scale-95 ${
                  spriteState === "listening"
                    ? "ring-2 ring-[#e11d48] ring-offset-2 ring-offset-transparent"
                    : ""
                }`}
              >
                <canvas
                  ref={canvasRef}
                  style={{ width: `${spriteSize}px`, height: `${spriteSize}px` }}
                  className="block pointer-events-none"
                />
              </button>
            </div>
          </div>

          {isCommandOpen && (
            <form onSubmit={handleFormSubmit} className="flex min-w-0 flex-1 items-center gap-1.5">
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onFocus={() => setIsInputFocused(true)}
                onBlur={() => setIsInputFocused(false)}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Ask 35mm…"
                aria-label="35mm command input"
                className="min-w-0 flex-1 bg-transparent px-1 py-1 text-xs font-medium text-[var(--mv-text)] placeholder:text-[var(--mv-muted)]/70 outline-none"
              />
              {micButton}
              <button
                type="submit"
                disabled={!inputValue.trim() || spriteState === "thinking"}
                aria-label="Run command"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#e11d48] text-white shadow-xs transition-all hover:brightness-110 active:scale-95 disabled:opacity-40 cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5 stroke-[2.5]" />
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Desktop (md:+): Anchored at bottom-right (bottom-6 right-6), panel opens directly above
  return (
    <div
      ref={containerRef}
      className="pointer-events-none fixed bottom-6 right-6 z-50 h-[58px] w-[58px]"
    >
      {isBarMounted && (
        <div
          data-lenis-prevent
          style={{
            transformOrigin: "bottom right",
            opacity: isBarVisible ? 1 : 0,
            transform: isBarVisible
              ? "translate3d(0, 0, 0) scale(1)"
              : "translate3d(10px, 12px, 0) scale(0.9)",
            transition: isBarVisible
              ? "transform 280ms cubic-bezier(0.22, 1.28, 0.36, 1), opacity 220ms ease-out"
              : "transform 180ms ease-in, opacity 160ms ease-in",
          }}
          className="pointer-events-auto absolute bottom-[72px] right-0 z-50 w-[420px] lg:w-[460px] max-w-[calc(100vw-3rem)] max-h-[min(72vh,calc(100vh-8.5rem))] overflow-y-auto rounded-2xl border border-black/10 dark:border-white/12 bg-white/76 dark:bg-[#141115]/82 p-4 shadow-[0_16px_40px_-14px_rgba(0,0,0,0.18)] dark:shadow-[0_16px_40px_-14px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
        >
          {renderPosterGrid(false)}

          {chatReply && <div className="mb-3">{chatReplyBlock}</div>}

          {spriteState === "thinking" && (
            <div className="mb-2.5">
              <ThoughtLine active seed={thoughtSeed} />
            </div>
          )}

          {showChipsStrip && <div className="mb-2.5">{slimChipsStrip}</div>}

          {voiceHint && (
            <p className="mb-2 text-[11px] font-medium text-[var(--mv-muted)]">
              {voiceHint}
            </p>
          )}

          <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
            <Aperture
              size={16}
              strokeWidth={2}
              style={{
                transform:
                  isInputFocused || spriteState === "thinking"
                    ? "rotate(45deg)"
                    : "rotate(0deg)",
              }}
              className="shrink-0 text-[#e11d48] ml-0.5 transition-transform duration-300"
            />
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onFocus={() => setIsInputFocused(true)}
              onBlur={() => setIsInputFocused(false)}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask 35mm…"
              aria-label="35mm command input"
              className="min-w-0 flex-1 bg-transparent px-1 py-1 text-sm font-medium text-[var(--mv-text)] placeholder:text-[var(--mv-muted)]/70 outline-none"
            />
            {micButton}
            <button
              type="submit"
              disabled={!inputValue.trim() || spriteState === "thinking"}
              aria-label="Run command"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#e11d48] text-white shadow-xs transition-all hover:brightness-110 active:scale-95 disabled:opacity-40 cursor-pointer"
            >
              <ArrowUp className="h-3.5 w-3.5 stroke-[2.5]" />
            </button>
          </form>
        </div>
      )}

      {/* Untransformed Resting Anchor Slot (used cleanly for screen-flight math) */}
      <div ref={restSlotRef} className="relative h-[58px] w-[58px] shrink-0 drop-shadow-[0_6px_14px_rgba(225,29,72,0.22)]">
        {/* Flying Sprite Wrapper */}
        <div
          style={{
            opacity: flightPos.opacity,
            transform: `translate3d(${flightPos.dx}px, ${flightPos.dy}px, 0) scale(${flightPos.scale})`,
            transition: flightPos.transitionStyle,
          }}
          className="relative h-[58px] w-[58px]"
        >
          {speechBubble && (
            <div
              role="status"
              className={`pointer-events-auto absolute bottom-full mb-2 w-max max-w-[260px] rounded-2xl border px-3 py-1.5 text-xs font-semibold shadow-xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150 flex items-center gap-2 ${bubblePosClass} ${
                speechBubble.ok
                  ? "border-black/10 dark:border-white/15 bg-white/92 dark:bg-[#141216]/92 text-[var(--mv-text)]"
                  : "border-rose-500/30 bg-white/95 dark:bg-[#1b1216]/95 text-[var(--mv-text)]"
              }`}
            >
              <span className="leading-snug">{speechBubble.text}</span>
              <button
                type="button"
                onClick={() => setSpeechBubble(null)}
                aria-label="Dismiss bubble"
                className="text-[var(--mv-muted)] hover:text-[var(--mv-text)] cursor-pointer shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {summonPulseSeq > 0 && (
            <span
              key={summonPulseSeq}
              aria-hidden="true"
              className="mv-sprite-ripple pointer-events-none absolute inset-1 rounded-full border-2 border-[#e11d48]/55 bg-[#e11d48]/20"
            />
          )}

          {spriteState === "listening" && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-1 rounded-full bg-[#e11d48]/30 blur-md animate-ping"
            />
          )}

          <div
            className={`relative h-[58px] w-[58px] ${
              isSummoning ? "mv-sprite-summon-hop" : ""
            }`}
            onAnimationEnd={() => setIsSummoning(false)}
          >
            <button
              type="button"
              onClick={handleSpriteClick}
              aria-label="35mm Assistant Sprite (Cmd+J)"
              aria-expanded={isCommandOpen}
              title="Ask 35mm (⌘J)"
              className={`pointer-events-auto relative h-[58px] w-[58px] rounded-full flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#e11d48]/70 transition-transform active:scale-95 ${
                spriteState === "listening"
                  ? "ring-2 ring-[#e11d48] ring-offset-2 ring-offset-transparent"
                  : ""
              }`}
            >
              <canvas
                ref={canvasRef}
                style={{ width: `${spriteSize}px`, height: `${spriteSize}px` }}
                className="block pointer-events-none"
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

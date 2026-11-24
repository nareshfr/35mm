import React, { useState, useRef, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import "./Carousel.css";

export default function Carousel({
  items = [],
  effect = "none",
  peek = 16,
  gap = 12,
  frame = false,
  indicator = "dots",
  arrows = false,
  draggable = true,
  theme = "dark",
  baseWidth = "100%",
  aspectRatio = null,
  className = "",
  onChange,
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef(null);
  const startXRef = useRef(0);
  const currentDragXRef = useRef(0);
  const velocityRef = useRef(0);
  const lastTimeRef = useRef(0);
  const lastXRef = useRef(0);
  const hasDraggedRef = useRef(false);
  const totalItems = items.length;

  const goToIndex = useCallback(
    (index) => {
      const clamped = Math.max(0, Math.min(index, totalItems - 1));
      setCurrentIndex(clamped);
      onChange?.(clamped);
    },
    [totalItems, onChange]
  );

  const handlePointerDown = (e) => {
    if (!draggable || totalItems <= 1) return;
    setIsDragging(true);
    hasDraggedRef.current = false;
    startXRef.current = e.clientX;
    currentDragXRef.current = e.clientX;
    lastXRef.current = e.clientX;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    const currentX = e.clientX;
    currentDragXRef.current = currentX;
    const now = performance.now();
    const dt = now - lastTimeRef.current;
    if (dt > 8) {
      velocityRef.current = (currentX - lastXRef.current) / dt;
      lastXRef.current = currentX;
      lastTimeRef.current = now;
    }

    const diff = currentX - startXRef.current;
    if (Math.abs(diff) > 6) {
      hasDraggedRef.current = true;
    }

    let clampedDiff = diff;
    // Rubber banding at edges
    if ((currentIndex === 0 && diff > 0) || (currentIndex === totalItems - 1 && diff < 0)) {
      clampedDiff *= 0.35;
    }
    setDragOffset(clampedDiff);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);

    const diff = currentDragXRef.current - startXRef.current;
    const velocity = velocityRef.current;
    const threshold = 40;

    if (diff < -threshold || velocity < -0.35) {
      if (currentIndex < totalItems - 1) {
        goToIndex(currentIndex + 1);
      }
    } else if (diff > threshold || velocity > 0.35) {
      if (currentIndex > 0) {
        goToIndex(currentIndex - 1);
      }
    }

    setDragOffset(0);
  };

  const handleClickCapture = (e) => {
    if (hasDraggedRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const handleWheel = (e) => {
    if (Math.abs(e.deltaX) > 20) {
      if (e.deltaX > 20 && currentIndex < totalItems - 1) {
        goToIndex(currentIndex + 1);
      } else if (e.deltaX < -20 && currentIndex > 0) {
        goToIndex(currentIndex - 1);
      }
    }
  };

  // Card width calculation factoring peek
  const cardWidthStyle = peek > 0 ? `calc(100% - ${peek * 2}px)` : baseWidth || "100%";
  const stepDistance = peek > 0 ? `calc(100% - ${peek * 2}px + ${gap}px)` : `calc(${baseWidth || "100%"} + ${gap}px)`;

  return (
    <div
      ref={containerRef}
      className={`carousel-root ${theme} ${className}`}
      onWheel={handleWheel}
      onClickCapture={handleClickCapture}
    >
      <div
        className={`carousel-viewport ${frame ? "has-frame" : ""}`}
        style={{
          paddingLeft: `${peek}px`,
          paddingRight: `${peek}px`,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          className="carousel-track"
          style={{
            gap: `${gap}px`,
            transform: `translateX(calc(-${currentIndex} * (${stepDistance}) + ${dragOffset}px))`,
            transition: isDragging ? "none" : "transform 0.35s cubic-bezier(0.2, 0.8, 0.25, 1)",
          }}
        >
          {items.map((item, idx) => {
            const isCustom = React.isValidElement(item) || (item && item.content);
            const content = React.isValidElement(item) ? item : item.content || item;
            const distance = Math.abs(currentIndex - idx);

            let scale = 1;
            let opacity = 1;
            if (effect === "scale") {
              scale = distance === 0 ? 1 : Math.max(0.95, 1 - distance * 0.05);
              opacity = distance === 0 ? 1 : Math.max(0.65, 1 - distance * 0.25);
            } else if (effect === "fade") {
              opacity = distance === 0 ? 1 : Math.max(0.65, 1 - distance * 0.25);
            }

            return (
              <div
                key={item?.id || idx}
                className={`carousel-card ${isCustom ? "is-custom" : ""}`}
                style={{
                  width: cardWidthStyle,
                  aspectRatio: aspectRatio || undefined,
                  transform: scale !== 1 ? `scale(${scale})` : undefined,
                  opacity,
                }}
              >
                {content}
              </div>
            );
          })}
        </div>
      </div>

      {/* Navigation Arrows */}
      {arrows && totalItems > 1 && (
        <div className="carousel-arrows">
          <button
            type="button"
            onClick={() => goToIndex(currentIndex - 1)}
            disabled={currentIndex === 0}
            className="carousel-arrow-btn -ml-3"
            aria-label="Previous slide"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => goToIndex(currentIndex + 1)}
            disabled={currentIndex === totalItems - 1}
            className="carousel-arrow-btn -mr-3"
            aria-label="Next slide"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Indicators */}
      {indicator === "dots" && totalItems > 1 && (
        <div className="carousel-indicators">
          {items.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => goToIndex(idx)}
              className={`carousel-dot ${currentIndex === idx ? "is-active" : ""}`}
              aria-label={`Go to slide ${idx + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

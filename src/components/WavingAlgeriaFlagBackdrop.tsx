import React, { useEffect, useRef, useState } from 'react';

const FLAG_IMAGE_SRC = '/assets/algeria_waving_flag.jpg';

export const WavingAlgeriaFlagBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let disposed = false;
    let rafId = 0;
    let cachedW = 0;
    let cachedH = 0;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = FLAG_IMAGE_SRC;

    const syncCanvasSize = () => {
      if (cachedW > 0 && cachedH > 0) {
        return { w: cachedW, h: cachedH };
      }
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(4, Math.max(2, window.devicePixelRatio || 1));
      const targetW = Math.max(480, Math.round(rect.width * dpr));
      const targetH = Math.max(96, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      cachedW = canvas.width;
      cachedH = canvas.height;
      return { w: cachedW, h: cachedH };
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const dpr = Math.min(4, Math.max(2, window.devicePixelRatio || 1));
            const targetW = Math.max(480, Math.round(entry.contentRect.width * dpr));
            const targetH = Math.max(96, Math.round(entry.contentRect.height * dpr));
            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW;
              canvas.height = targetH;
            }
            cachedW = canvas.width;
            cachedH = canvas.height;
          })
        : null;
    resizeObserver?.observe(canvas);

    const drawFrame = (timeMs: number) => {
      if (disposed || !img.complete || img.naturalWidth === 0) return;
      const { w, h } = syncCanvasSize();
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Center-crop source rectangle matching button aspect ratio with vertical overscan
      const overscanY = Math.max(6, h * 0.14);
      const drawH = h + overscanY * 2;
      const targetRatio = w / drawH;
      const cropW = img.naturalWidth;
      const cropH = img.naturalHeight;
      const srcRatio = cropW / cropH;

      let sx = 0;
      let sy = 0;
      let sw = cropW;
      let sh = cropH;

      if (srcRatio > targetRatio) {
        sw = cropH * targetRatio;
        sx = (cropW - sw) * 0.5;
      } else {
        sh = cropW / targetRatio;
        sy = (cropH - sh) * 0.5;
      }

      const t = timeMs * 0.0038;
      const sliceCount = Math.min(180, Math.max(96, Math.round(w / 3)));
      const destSliceW = w / sliceCount;
      const srcSliceW = sw / sliceCount;
      const maxAmp = Math.max(2.5, h * 0.072);

      for (let i = 0; i < sliceCount; i++) {
        const u = i / sliceCount;
        // Progressive wind flutter across the cloth from left to right
        const wavePrimary = Math.sin(u * Math.PI * 3.1 - t * 1.45);
        const waveSecondary = Math.sin(u * Math.PI * 6.2 - t * 2.25) * 0.35;
        const envelope = 0.28 + 0.72 * Math.sin(u * Math.PI * 0.9 + 0.15);
        const dy = (wavePrimary + waveSecondary) * maxAmp * envelope;
        const x = i * destSliceW;

        ctx.drawImage(
          img,
          sx + i * srcSliceW,
          sy,
          srcSliceW + 0.6,
          sh,
          x,
          -overscanY + dy,
          destSliceW + 0.85,
          drawH
        );

        // Subtle silk cloth fold sheen & shadow following wave derivative
        const slope =
          Math.cos(u * Math.PI * 3.1 - t * 1.45) * 0.7 +
          Math.cos(u * Math.PI * 6.2 - t * 2.25) * 0.3;
        if (slope > 0.05) {
          ctx.fillStyle = `rgba(255, 255, 255, ${(slope * 0.11).toFixed(3)})`;
          ctx.fillRect(x, 0, destSliceW + 0.85, h);
        } else if (slope < -0.05) {
          ctx.fillStyle = `rgba(0, 0, 0, ${(Math.abs(slope) * 0.18).toFixed(3)})`;
          ctx.fillRect(x, 0, destSliceW + 0.85, h);
        }
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      drawFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    const startAnimation = () => {
      if (disposed) return;
      setImageReady(true);
      setImageFailed(false);
      drawFrame(performance.now());
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    img.onload = startAnimation;
    if (img.complete && img.naturalWidth > 0) {
      startAnimation();
    }

    img.onerror = () => {
      if (disposed) return;
      setImageFailed(true);
    };

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
      {/* Resilient vector Algerian flag fallback with crescent & star */}
      <svg
        viewBox="0 0 900 600"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full"
      >
        <rect x="0" y="0" width="450" height="600" fill="#006233" />
        <rect x="450" y="0" width="450" height="600" fill="#FFFFFF" />
        <path
          d="M580.5 226.0 A150 150 0 1 0 580.5 374.0 A120 120 0 1 1 580.5 226.0 Z"
          fill="#D21034"
        />
        <polygon
          points="441.0,300.0 492.5,283.0 492.8,228.7 525.0,272.4 576.7,255.9 545.0,300.0 576.7,344.1 525.0,327.6 492.8,371.3 492.5,317.0"
          fill="#D21034"
        />
      </svg>

      {/* Instant high-res image layer prior to canvas readiness or on fallback */}
      {!imageFailed && (
        <img
          src={FLAG_IMAGE_SRC}
          alt=""
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-300 ${
            imageReady ? 'opacity-0' : 'opacity-100'
          }`}
        />
      )}

      {/* High-DPI 60fps waving flag cloth simulation */}
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 w-full h-full block transition-opacity duration-300 ${
          imageReady && !imageFailed ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Measured contrast scrim so orange text & icon remain razor-sharp across green/white/red zones */}
      <span className="absolute inset-0 bg-gradient-to-b from-slate-950/20 via-slate-950/38 to-slate-950/55 group-hover/flagbtn:via-slate-950/30 transition-colors duration-150" />
    </span>
  );
};

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface FittedBoardBoxProps {
  children: React.ReactNode;
  /**
   * 'contain': Mirrors Flutter FittedBox(fit: BoxFit.contain) inside a bounded parent (w-full h-full).
   * 'bounded': Adapts cleanly in flow layouts to container width and max viewport height ratio without extra vertical whitespace.
   */
  fitMode?: 'contain' | 'bounded';
  /** Fixed intrinsic stage width (px) so board coordinates, eval bar, and player strips scale uniformly. */
  baseWidth?: number;
  maxScale?: number;
  minScale?: number;
  /** Maximum fraction of window.innerHeight allowed in 'bounded' mode (e.g. 0.82). */
  maxViewportHeightRatio?: number;
  /** Safety padding (px) reserved inside the outer container when measuring available space. */
  padding?: number;
  /** Optional multiplier (e.g. 0.7..1.35) for user-controlled zoom without horizontal overflow. */
  zoomScale?: number;
  /** Optional toolbar rendered flush directly above the top edge of the scaled board stage. */
  topEdgeBar?: React.ReactNode;
  /** Optional toolbar rendered flush directly below the bottom edge of the scaled board stage. */
  bottomEdgeBar?: React.ReactNode;
  className?: string;
  contentClassName?: string;
}

interface ScaleMetrics {
  scale: number;
  scaledWidth: number;
  scaledHeight: number;
  containerWidth: number;
}

export const FittedBoardBox: React.FC<FittedBoardBoxProps> = ({
  children,
  fitMode = 'contain',
  baseWidth,
  maxScale = 4,
  minScale = 0.2,
  maxViewportHeightRatio = 0.82,
  padding = 0,
  zoomScale = 1,
  topEdgeBar,
  bottomEdgeBar,
  className = '',
  contentClassName = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const bottomBarRef = useRef<HTMLDivElement | null>(null);
  const [metrics, setMetrics] = useState<ScaleMetrics | null>(null);

  const recompute = useCallback(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    if (
      container.clientWidth <= 2 ||
      (fitMode === 'contain' && container.clientHeight <= 2)
    ) {
      return;
    }

    const normalizedZoom = Number.isFinite(zoomScale)
      ? Math.max(0.65, Math.min(1.4, zoomScale))
      : 1;

    const availW = Math.max(1, container.clientWidth - padding * 2);
    const effectiveHeightRatio =
      fitMode === 'bounded' && normalizedZoom > 1
        ? Math.min(1.12, maxViewportHeightRatio * normalizedZoom)
        : maxViewportHeightRatio;
    const viewportBoundH =
      typeof window !== 'undefined' && window.innerHeight > 0
        ? window.innerHeight * effectiveHeightRatio
        : availW;

    const topBarH = topBarRef.current ? topBarRef.current.offsetHeight : 0;
    const bottomBarH = bottomBarRef.current ? bottomBarRef.current.offsetHeight : 0;
    const edgeBarsH = topBarH + bottomBarH;

    const availH =
      fitMode === 'contain'
        ? Math.max(1, container.clientHeight - padding * 2 - edgeBarsH)
        : Math.max(1, viewportBoundH - padding * 2 - edgeBarsH);

    const natW = Math.max(1, content.offsetWidth);
    const natH = Math.max(1, content.offsetHeight);

    const rawFitScale = Math.min(availW / natW, availH / natH);
    const zoomedScale =
      normalizedZoom < 1
        ? rawFitScale * normalizedZoom
        : fitMode === 'contain'
        ? rawFitScale
        : Math.min(availW / natW, rawFitScale * (normalizedZoom > 1 ? 1 + (normalizedZoom - 1) * 0.65 : 1));
    const clampedScale = Math.max(minScale, Math.min(maxScale, zoomedScale));
    const roundedScale = Math.round(clampedScale * 10000) / 10000;
    const scaledWidth = Math.max(1, Math.round(natW * roundedScale));
    const scaledHeight = Math.max(1, Math.round(natH * roundedScale));

    setMetrics((prev) => {
      if (
        prev &&
        Math.abs(prev.scale - roundedScale) < 0.001 &&
        prev.scaledWidth === scaledWidth &&
        prev.scaledHeight === scaledHeight &&
        prev.containerWidth === availW
      ) {
        return prev;
      }
      return {
        scale: roundedScale,
        scaledWidth,
        scaledHeight,
        containerWidth: availW,
      };
    });
  }, [fitMode, maxScale, maxViewportHeightRatio, minScale, padding, zoomScale]);

  useLayoutEffect(() => {
    recompute();
  }, [recompute, topEdgeBar, bottomEdgeBar]);

  const hasTopBar = Boolean(topEdgeBar);
  const hasBottomBar = Boolean(bottomEdgeBar);

  useEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    let rafId = 0;
    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        recompute();
      });
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    observer?.observe(container);
    observer?.observe(content);
    if (topBarRef.current) {
      observer?.observe(topBarRef.current);
    }
    if (bottomBarRef.current) {
      observer?.observe(bottomBarRef.current);
    }

    window.addEventListener('resize', schedule, { passive: true });
    window.visualViewport?.addEventListener('resize', schedule, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
    };
  }, [recompute, hasTopBar, hasBottomBar]);

  const outerClasses =
    fitMode === 'contain'
      ? `w-full h-full min-w-0 min-h-0 flex flex-col items-center justify-center overflow-hidden ${className}`
      : `w-full min-w-0 flex flex-col items-center justify-center overflow-hidden ${className}`;

  const scale = metrics?.scale ?? 1;
  const edgeBarWidthPx = metrics
    ? Math.min(
        metrics.containerWidth,
        Math.max(metrics.scaledWidth, Math.min(metrics.containerWidth, 480))
      )
    : undefined;

  return (
    <div
      ref={containerRef}
      data-fitted-board-box={fitMode}
      className={outerClasses}
    >
      {topEdgeBar && (
        <div
          ref={topBarRef}
          className="shrink-0 max-w-full min-w-0 flex justify-center"
          style={edgeBarWidthPx ? { width: `${edgeBarWidthPx}px` } : { width: '100%' }}
        >
          {topEdgeBar}
        </div>
      )}
      <div
        className="relative shrink-0"
        style={
          metrics
            ? {
                width: `${metrics.scaledWidth}px`,
                height: `${metrics.scaledHeight}px`,
              }
            : {
                width: baseWidth ? `${baseWidth}px` : '100%',
              }
        }
      >
        <div
          ref={contentRef}
          className={contentClassName}
          style={{
            width: baseWidth ? `${baseWidth}px` : 'max-content',
            position: metrics ? 'absolute' : 'relative',
            top: 0,
            left: 0,
            transformOrigin: '0 0',
            transform: metrics ? `translate3d(0, 0, 0) scale(${scale})` : 'translate3d(0, 0, 0)',
            willChange: metrics ? 'transform' : undefined,
          }}
        >
          {children}
        </div>
      </div>
      {bottomEdgeBar && (
        <div
          ref={bottomBarRef}
          className="shrink-0 max-w-full min-w-0 flex justify-center"
          style={edgeBarWidthPx ? { width: `${edgeBarWidthPx}px` } : { width: '100%' }}
        >
          {bottomEdgeBar}
        </div>
      )}
    </div>
  );
};

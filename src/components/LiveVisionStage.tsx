import React, { useRef, useState } from 'react';
import {
  Camera,
  Upload,
  RotateCcw,
  StepForward,
  Sparkles,
  Volume2,
  VolumeX,
  ScanSearch,
  Loader2,
  Maximize2,
  Minimize2,
  Expand,
  Play,
  X,
} from 'lucide-react';
import type {
  BoardOrientation,
  CaptureSource,
  Point2D,
  RoiQuad,
  SquareCoordinateBox,
  StockfishAnalysisResult,
  VisionViewMode,
  FrameTelemetry,
} from '../types/chess.ts';
import {
  getPerspectiveGridLines,
  getSquareViewportCenter,
} from '../vision/opencvPipeline.ts';
import { SAMPLE_GAMES } from '../vision/virtualBoardRenderer.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface LiveVisionStageProps {
  source: CaptureSource;
  isCameraReady: boolean;
  viewMode: VisionViewMode;
  roi: RoiQuad;
  orientation: BoardOrientation;
  fen: string;
  analysis: StockfishAnalysisResult | null;
  isAnalyzing: boolean;
  squareCoordinates: SquareCoordinateBox[];
  telemetry: FrameTelemetry | null;
  lastDetectedInfo: string | null;
  errorMsg: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  virtualCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  uploadedImgRef: React.RefObject<HTMLImageElement | null>;
  processedCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  selectedPresetId: string;
  presetStepIndex: number;
  simulateLightingNoise: boolean;
  viewportAspectBucket: 'square' | '4:3' | '16:9' | '3:4';
  isExpandedFrame: boolean;
  onSelectSource: (src: CaptureSource) => void;
  onChangeViewMode: (mode: VisionViewMode) => void;
  onUpdateRoi: (nextRoi: RoiQuad) => void;
  onResetRoi: () => void;
  onExpandFullRoi: () => void;
  onToggleExpandFrame: () => void;
  onUploadImageFile: (file: File) => void;
  onSelectPreset: (id: string) => void;
  onStepVirtualMove: () => void;
  onResetVirtualGame: () => void;
  onToggleLightingNoise: () => void;
  moveSoundEnabled: boolean;
  onToggleMoveSound: () => void;
  isScanningFen: boolean;
  isCapturingFrame?: boolean;
  scanError: string | null;
  frozenCapture: { imageUrl: string; capturedAt: string } | null;
  onCaptureFrame: () => void;
  onClearFrozenCapture: () => void;
  onScanBoardFen: () => void;
  onApplyBestMove?: (uci: string) => void;
}

export const LiveVisionStage: React.FC<LiveVisionStageProps> = ({
  source,
  isCameraReady,
  viewMode,
  roi,
  orientation,
  fen,
  analysis,
  isAnalyzing,
  squareCoordinates,
  telemetry,
  lastDetectedInfo,
  errorMsg,
  videoRef,
  virtualCanvasRef,
  uploadedImgRef,
  processedCanvasRef,
  selectedPresetId,
  presetStepIndex,
  simulateLightingNoise,
  viewportAspectBucket,
  isExpandedFrame,
  onSelectSource,
  onChangeViewMode,
  onUpdateRoi,
  onResetRoi,
  onExpandFullRoi,
  onToggleExpandFrame,
  onUploadImageFile,
  onSelectPreset,
  onStepVirtualMove,
  onResetVirtualGame,
  onToggleLightingNoise,
  moveSoundEnabled,
  onToggleMoveSound,
  isScanningFen,
  isCapturingFrame = false,
  scanError,
  frozenCapture,
  onCaptureFrame,
  onClearFrozenCapture,
  onScanBoardFen,
  onApplyBestMove,
}) => {
  const { t } = useLanguage();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);

  const activePreset = SAMPLE_GAMES.find((g) => g.id === selectedPresetId) ?? SAMPLE_GAMES[0];

  const handlePointerDownCorner = (idx: number, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDraggingCorner(idx);
  };

  const handlePointerMoveStage = (e: React.PointerEvent) => {
    if (draggingCorner === null || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Number(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)).toFixed(4));
    const ny = Number(Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)).toFixed(4));
    const updated: RoiQuad = [...roi] as RoiQuad;
    updated[draggingCorner] = { x: nx, y: ny };
    onUpdateRoi(updated);
  };

  const handlePointerUpStage = () => {
    if (draggingCorner !== null) {
      setDraggingCorner(null);
    }
  };

  const roiPolygonPoints = roi.map((p) => `${p.x * 100},${p.y * 100}`).join(' ');
  const gridLines = getPerspectiveGridLines(roi);

  const bestMoveArrow =
    analysis?.bestMove && analysis.bestMove.length >= 4
      ? (() => {
          const fromPt = getSquareViewportCenter(analysis.bestMove.slice(0, 2), roi, orientation);
          const toPt = getSquareViewportCenter(analysis.bestMove.slice(2, 4), roi, orientation);
          if (!fromPt || !toPt) return null;
          return {
            x1: fromPt.x * 100,
            y1: fromPt.y * 100,
            x2: toPt.x * 100,
            y2: toPt.y * 100,
          };
        })()
      : null;

  const cornerSquares =
    squareCoordinates.length === 64
      ? [
          squareCoordinates[0],
          squareCoordinates[7],
          squareCoordinates[56],
          squareCoordinates[63],
        ]
      : [];

  return (
    <section className="flex flex-col border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl overflow-hidden shadow-lg">
      {/* Source & Stream Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3.5 border-b border-slate-400/35 bg-[#0B0E14]/20">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#070A10]/35 rounded-lg border border-slate-400/40">
          <button
            type="button"
            onClick={() => onSelectSource('virtual')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              source === 'virtual'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'text-slate-100 hover:text-white hover:bg-slate-800/75'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.sourceVirtual}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectSource('camera')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              source === 'camera'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'text-slate-100 hover:text-white hover:bg-slate-800/75'
            }`}
          >
            <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.sourceCamera}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              source === 'image'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'text-slate-100 hover:text-white hover:bg-slate-800/75'
            }`}
          >
            <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.sourceImage}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUploadImageFile(file);
            }}
          />
        </div>
      </div>

      {/* Vision Pipeline Layer & Frame Calibration Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-2 sm:py-3 bg-[#0A0F1A]/25 border-b border-slate-400/35">
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          {(
            [
              ['original', t.viewOriginal],
              ['grayscale', t.viewGrayscale],
              ['canny', t.viewCanny],
              ['heatmap', t.viewHeatmap],
            ] as [VisionViewMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onChangeViewMode(mode)}
              className={`px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                viewMode === mode
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/60'
                  : 'text-white bg-slate-900/30 hover:bg-slate-800/60 border border-slate-400/40 hover:border-slate-300/60'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleMoveSound}
            title={t.detectionSoundTooltip}
            className={`inline-flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-sm font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              moveSoundEnabled
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-400/45 bg-slate-900/35 text-white hover:bg-slate-800/65'
            }`}
          >
            {moveSoundEnabled ? (
              <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
            <span>{t.detectionSoundBtn}</span>
          </button>
          <button
            type="button"
            onClick={onResetRoi}
            title={t.resetRoiTooltip}
            className="inline-flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/35 hover:bg-slate-800/65 border border-slate-400/45 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.resetRoiBtn}</span>
          </button>
          <button
            type="button"
            onClick={onExpandFullRoi}
            title={t.expandFullRoiTooltip}
            className="inline-flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-sm font-semibold text-cyan-200 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Expand className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.expandFullRoiBtn}</span>
          </button>
          <button
            type="button"
            onClick={onToggleExpandFrame}
            aria-pressed={isExpandedFrame}
            className={`hidden xl:inline-flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-sm font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isExpandedFrame
                ? 'border-cyan-400/70 bg-cyan-400/20 text-cyan-200'
                : 'border-slate-400/45 bg-slate-900/35 text-white hover:bg-slate-800/65'
            }`}
          >
            {isExpandedFrame ? (
              <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
            <span>{isExpandedFrame ? t.widenFrameRestoreBtn : t.widenFrameBtn}</span>
          </button>
        </div>
      </div>

      {/* Live Video / Canvas Viewport */}
      <div className="p-2.5 sm:p-4">
        {source !== 'virtual' && (
          <div className="mb-3 px-3.5 py-2.5 rounded-lg border border-cyan-400/45 bg-[#071520]/40 text-xs sm:text-sm text-white leading-relaxed">
            {t.roiGuideBefore}{' '}
            <strong className="text-cyan-300 font-bold">«{t.scanAiBtn}»</strong>{' '}
            {t.roiGuideAfter}
          </div>
        )}

        {errorMsg && (
          <div className="mb-3 px-3.5 py-2.5 rounded-lg border border-rose-400/60 bg-rose-950/75 text-sm font-medium text-rose-100 flex flex-wrap items-center justify-between gap-2">
            <span>{errorMsg}</span>
            {source === 'camera' && (
              <button
                type="button"
                onClick={() => void onSelectSource('camera')}
                className="px-3 py-1.5 rounded-md bg-rose-500/35 hover:bg-rose-500/50 border border-rose-300/60 text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0"
              >
                {t.retryBtn}
              </button>
            )}
          </div>
        )}

        <div
          ref={stageRef}
          dir="ltr"
          onPointerMove={handlePointerMoveStage}
          onPointerUp={handlePointerUpStage}
          onPointerLeave={handlePointerUpStage}
          className={`relative w-full mx-auto bg-[#070A10]/25 border border-slate-400/45 rounded-lg overflow-hidden select-none touch-none ${
            viewportAspectBucket === '16:9'
              ? 'aspect-video'
              : viewportAspectBucket === '4:3'
              ? 'aspect-[4/3]'
              : viewportAspectBucket === '3:4'
              ? 'aspect-[3/4]'
              : 'aspect-square'
          } ${isExpandedFrame ? 'max-w-[1040px]' : 'max-w-[740px]'}`}
        >
          {/* Underlying raw video element (camera viewfinder for capture/analyze) */}
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`absolute inset-0 w-full h-full object-contain ${
              source === 'camera' && isCameraReady && viewMode === 'original'
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          />

          {source === 'camera' && !isCameraReady && viewMode === 'original' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6 bg-[#070A10]/40 text-white">
              <Camera className="w-11 h-11 text-cyan-300" />
              <button
                type="button"
                onClick={() => void onSelectSource('camera')}
                className="px-4 py-2 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs sm:text-sm font-bold cursor-pointer transition-colors"
              >
                {t.retryBtn}
              </button>
            </div>
          )}

          {/* Underlying virtual chessboard stream canvas (960x960 high-DPI) */}
          <canvas
            ref={virtualCanvasRef}
            width={960}
            height={960}
            className={`absolute inset-0 w-full h-full object-contain ${
              source === 'virtual' && viewMode === 'original'
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          />

          {/* Underlying uploaded static image */}
          <img
            ref={uploadedImgRef}
            alt={t.uploadedImageAlt}
            referrerPolicy="no-referrer"
            className={`absolute inset-0 w-full h-full object-contain ${
              source === 'image' && viewMode === 'original'
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          />

          {/* OpenCV Processed Output Canvas (Grayscale / Canny / Heatmap) */}
          <canvas
            ref={processedCanvasRef}
            className={`absolute inset-0 w-full h-full object-contain ${
              viewMode !== 'original' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />

          {/* 4-Corner ROI Calibration Overlay + Projective 8x8 Alignment Grid + Stockfish AR Suggestion */}
          {viewMode === 'original' && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 w-full h-full pointer-events-none"
            >
              <defs>
                <marker
                  id="vision-bestmove-head"
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="4.5"
                  markerHeight="4.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#10B981" />
                </marker>
              </defs>

              {gridLines.map((ln) => (
                <g
                  key={ln.i}
                  stroke={
                    source === 'virtual'
                      ? 'rgba(34, 211, 238, 0.2)'
                      : 'rgba(34, 211, 238, 0.52)'
                  }
                  strokeWidth={source === 'virtual' ? '0.2' : '0.28'}
                >
                  <line x1={ln.vx1} y1={ln.vy1} x2={ln.vx2} y2={ln.vy2} />
                  <line x1={ln.hx1} y1={ln.hy1} x2={ln.hx2} y2={ln.hy2} />
                </g>
              ))}

              <polygon
                points={roiPolygonPoints}
                fill="rgba(6, 182, 212, 0.04)"
                stroke="#22D3EE"
                strokeWidth="0.55"
                strokeDasharray="1.5 1"
              />

              {cornerSquares.map((sq) => (
                <text
                  key={sq.square}
                  x={sq.viewportCenter.x * 100}
                  y={sq.viewportCenter.y * 100 + 0.9}
                  textAnchor="middle"
                  fill="rgba(34, 211, 238, 0.85)"
                  fontSize="2.7"
                  fontWeight="700"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {sq.square}
                </text>
              ))}

              {bestMoveArrow && (
                <g opacity={0.72}>
                  <circle
                    cx={bestMoveArrow.x1}
                    cy={bestMoveArrow.y1}
                    r="1.45"
                    fill="rgba(16, 185, 129, 0.65)"
                  />
                  <line
                    x1={bestMoveArrow.x1}
                    y1={bestMoveArrow.y1}
                    x2={bestMoveArrow.x2}
                    y2={bestMoveArrow.y2}
                    stroke="rgba(6, 78, 59, 0.45)"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                  <line
                    x1={bestMoveArrow.x1}
                    y1={bestMoveArrow.y1}
                    x2={bestMoveArrow.x2}
                    y2={bestMoveArrow.y2}
                    stroke="#34D399"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                    markerEnd="url(#vision-bestmove-head)"
                  />
                </g>
              )}
            </svg>
          )}

          {viewMode === 'original' &&
            roi.map((pt: Point2D, idx: number) => (
              <button
                key={idx}
                type="button"
                aria-label={`${t.cornerHandlePrefix} ${t.cornerLabels[idx]}`}
                onPointerDown={(e) => handlePointerDownCorner(idx, e)}
                style={{
                  left: `${pt.x * 100}%`,
                  top: `${pt.y * 100}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  draggingCorner === idx ? 'scale-125' : 'hover:scale-110'
                } transition-transform`}
              >
                <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-cyan-300 bg-slate-950/65 shadow-[0_0_0_1px_rgba(15,23,42,0.9)] flex items-center justify-center">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-300" />
                </span>
              </button>
            ))}

          {/* Static Capture Status Strip (bottom inside frame with high-contrast scrim) */}
          <div className="absolute inset-x-0 bottom-0 px-2.5 sm:px-3.5 py-1.5 sm:py-2.5 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex items-center justify-between gap-2 text-[10px] sm:text-sm font-mono font-semibold text-white pointer-events-none">
            <span>
              {telemetry
                ? `${telemetry.resolution}px · ${telemetry.totalMs.toFixed(1)}ms`
                : t.manualModeStatus}
            </span>
            <span className="text-cyan-200 truncate">
              {lastDetectedInfo ?? (frozenCapture ? t.capturedReadyBadge : t.manualModeStatus)}
            </span>
          </div>
        </div>

        {/* Immediate Capture & Analyze Controls Directly Beneath Live Monitoring Frame */}
        <div className="mt-2.5 sm:mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCaptureFrame}
            disabled={isScanningFen || isCapturingFrame}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-bold text-white bg-slate-800/85 hover:bg-slate-700/90 border border-cyan-400/55 disabled:opacity-50 disabled:pointer-events-none rounded-lg transition-colors shadow-sm cursor-pointer"
          >
            {isCapturingFrame ? (
              <Loader2 className="w-4 h-4 text-cyan-300 animate-spin shrink-0" />
            ) : (
              <Camera className="w-4 h-4 text-cyan-300 shrink-0" />
            )}
            <span>{t.captureImageBtn}</span>
          </button>

          <button
            type="button"
            onClick={onScanBoardFen}
            disabled={isScanningFen || isCapturingFrame}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 disabled:pointer-events-none rounded-lg transition-colors shadow-sm cursor-pointer"
          >
            {isScanningFen ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <ScanSearch className="w-4 h-4 shrink-0" />
            )}
            <span>{isScanningFen ? t.analyzingImageBtn : t.analyzeImageBtn}</span>
          </button>
        </div>

        {frozenCapture && (
          <div className="mt-2 rounded-lg border border-cyan-400/50 bg-[#071520]/70 px-2.5 py-1.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={frozenCapture.imageUrl}
                alt={t.capturedPreviewAlt}
                className="w-10 h-10 rounded object-cover border border-cyan-300/60 shrink-0 bg-slate-950"
              />
              <div className="min-w-0">
                <div className="text-[11px] sm:text-xs font-bold text-cyan-200 truncate">
                  {t.capturedReadyBadge}
                </div>
                <div className="text-[10px] font-mono text-slate-300 tabular-nums" dir="ltr">
                  {frozenCapture.capturedAt}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearFrozenCapture}
              aria-label={t.closePreviewAria}
              className="p-1 text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {scanError && (
          <div className="mt-2 px-3 py-2 rounded-lg border border-rose-400/60 bg-rose-950/75 text-xs font-medium text-rose-100">
            {scanError}
          </div>
        )}

        {/* Prominent Suggested Best Move Recommendation Card */}
        <div className="mt-2.5 sm:mt-3 rounded-xl border border-emerald-400/50 bg-gradient-to-r from-emerald-950/60 via-[#08151A]/75 to-[#070B12]/75 px-3 py-2.5 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-emerald-400/20 border border-emerald-400/55 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-emerald-300" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-emerald-200">
                {t.bestMoveCardTitle}
              </div>
              {isAnalyzing && !analysis ? (
                <div className="text-xs sm:text-sm font-mono font-bold text-cyan-200 animate-pulse">
                  {t.analyzingStockfish}
                </div>
              ) : analysis?.bestMove ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-base sm:text-lg font-mono font-black text-emerald-300"
                    dir="ltr"
                  >
                    {analysis.bestMoveSan || analysis.bestMove}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-xs font-mono font-bold text-emerald-100"
                    dir="ltr"
                  >
                    {analysis.bestMove.slice(0, 2)} → {analysis.bestMove.slice(2, 4)}
                    {analysis.bestMove.length > 4 ? `=${analysis.bestMove[4].toUpperCase()}` : ''}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-600/70 text-[11px] font-mono font-bold text-white"
                    dir="ltr"
                  >
                    {analysis.evaluationLabel}
                  </span>
                </div>
              ) : (
                <span className="font-mono text-xs text-slate-300">—</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className="hidden sm:inline text-[11px] font-mono text-cyan-200/85 truncate max-w-[165px]"
              dir="ltr"
              title={fen}
            >
              {squareCoordinates.length === 64 ? '64 sq' : '0 sq'} · {fen.split(' ').slice(0, 2).join(' ')}
            </span>
            {(() => {
              const bestMoveUci = analysis?.bestMove;
              if (!bestMoveUci || bestMoveUci.length < 4 || !onApplyBestMove) return null;
              return (
                <button
                  type="button"
                  onClick={() => onApplyBestMove(bestMoveUci)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-3 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors shadow-sm cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{t.applySuggestedMoveBtn}</span>
                </button>
              );
            })()}
          </div>
        </div>

        {/* Virtual Source Interactive Controls (only shown when source === 'virtual') */}
        {source === 'virtual' && (
          <div className="mt-2.5 sm:mt-3.5 pt-2.5 sm:pt-3.5 border-t border-slate-600/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <label htmlFor="preset-select" className="text-[11px] sm:text-sm font-semibold text-slate-100 whitespace-nowrap">
                {t.virtualScenarioLabel}
              </label>
              <select
                id="preset-select"
                value={selectedPresetId}
                onChange={(e) => onSelectPreset(e.target.value)}
                className="bg-[#070B12] border border-slate-500/70 rounded-md px-2 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-sm font-medium text-white focus:outline-none focus:border-cyan-400"
              >
                {SAMPLE_GAMES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {t.presetNames[g.id] ?? g.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onToggleLightingNoise}
                className={`px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-sm font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  simulateLightingNoise
                    ? 'border-amber-400/65 bg-amber-500/20 text-amber-200'
                    : 'border-slate-400/50 bg-slate-900/35 text-white hover:bg-slate-800/65'
                }`}
              >
                {t.lightingNoiseBtn}
              </button>

              <button
                type="button"
                onClick={onResetVirtualGame}
                className="px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/35 hover:bg-slate-800/65 border border-slate-400/50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {t.resetStreamBtn}
              </button>

              <button
                type="button"
                onClick={onStepVirtualMove}
                disabled={presetStepIndex >= activePreset.moves.length}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-sm font-bold bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 disabled:pointer-events-none text-slate-950 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <StepForward className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>
                  {t.stepVirtualMoveBtn(presetStepIndex, activePreset.moves.length)}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

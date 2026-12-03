import { Chess } from 'chess.js';
import type { BoardOrientation } from '../types/chess.ts';
import {
  analyzeBoardMatrixPerspective,
  boardMatrixToPlacement,
  fenToBoardMatrix,
  flipBoardMatrix180,
  matricesEqual,
  type BoardMatrix8x8,
  type PieceChar,
} from './boardMatrix.ts';

export interface RgbaBufferLike {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

export interface SquareVisualFeature {
  row: number;
  col: number;
  squareName: string;
  parity: 0 | 1; // 0 = light square, 1 = dark square
  cornerLuma: number;
  innerLuma: number;
  colorDistance: number;
  fgRatio: number;
  edgeDensity: number;
  occupiedScore: number; // 0..1
  isOccupied: boolean;
  predictedColor: 'w' | 'b' | null;
  colorConfidence: number; // 0..1 (positive bias for white, negative handled via predictedColor)
  whiteLikelihood: number; // 0..1 when occupied
  shape: {
    areaNorm: number;
    aspect: number;
    topWidthRatio: number;
    bottomWidthRatio: number;
    symmetry: number;
    sil24: Float32Array;
    edge24: Float32Array;
  } | null;
}

export interface VisualTransitionCandidate {
  uci: string;
  san: string;
  from: string;
  to: string;
  fen: string;
  turn: 'w' | 'b';
  score: number; // 0..1
  matchedSquares: number;
  canonicalMatrix: BoardMatrix8x8;
}

export interface VisualBoardMatchResult {
  screenMatrix: BoardMatrix8x8;
  canonicalMatrix: BoardMatrix8x8;
  flippedForBlack: boolean;
  fen: string;
  turn: 'w' | 'b';
  confidence: number; // 0..100
  method: 'unchanged' | 'legal-1ply' | 'legal-2ply' | 'local-classifier';
  detectedMove: {
    from: string;
    to: string;
    san: string;
    uci: string;
  } | null;
  visualHintRows: string[]; // 8 strings of length 8 using '.', 'W', 'B'
  features: SquareVisualFeature[][];
  suggestedOrientation: BoardOrientation;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function squareNameForScreen(row: number, col: number, orientation: BoardOrientation): string {
  const f = orientation === 'white' ? col : 7 - col;
  const r = orientation === 'white' ? row : 7 - row;
  return `${FILES[f]}${RANKS[r]}`;
}

interface TileSample {
  r: number;
  g: number;
  b: number;
  luma: number;
}

/**
 * Extracts dense visual occupancy, piece color, gradient density, and normalized 24x24 silhouette/edge descriptors
 * for all 64 squares in screen order (row 0..7 top-to-bottom, col 0..7 left-to-right).
 */
export function extractVisualBoardFeatures(
  img: RgbaBufferLike,
  orientation: BoardOrientation
): {
  features: SquareVisualFeature[][];
  visualHintRows: string[];
  suggestedOrientation: BoardOrientation;
} {
  const { width, height, data } = img;
  const sqW = width / 8;
  const sqH = height / 8;

  // Pass 1: Sample the 4 outer corner wedges of every square to model the bare light & dark tile colors
  const cornerTiles: TileSample[][] = Array.from({ length: 8 }, () => []);
  const parityPools: [TileSample[], TileSample[]] = [[], []];

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const x0 = Math.floor(col * sqW);
      const y0 = Math.floor(row * sqH);
      const x1 = Math.min(width - 1, Math.floor((col + 1) * sqW));
      const y1 = Math.min(height - 1, Math.floor((row + 1) * sqH));
      const w = Math.max(4, x1 - x0);
      const h = Math.max(4, y1 - y0);

      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];

      // Sample corner wedges (avoiding board border lines and center pieces)
      const uBands = [
        [0.08, 0.2],
        [0.8, 0.92],
      ];
      const vBands = [
        [0.08, 0.2],
        [0.8, 0.92],
      ];

      for (const [ua, ub] of uBands) {
        const xs = Math.max(0, x0 + Math.floor(w * ua));
        const xe = Math.min(width, x0 + Math.ceil(w * ub));
        for (const [va, vb] of vBands) {
          const ys = Math.max(0, y0 + Math.floor(h * va));
          const ye = Math.min(height, y0 + Math.ceil(h * vb));
          for (let y = ys; y < ye; y++) {
            const rowOff = y * width;
            for (let x = xs; x < xe; x++) {
              const p = (rowOff + x) * 4;
              rs.push(data[p]);
              gs.push(data[p + 1]);
              bs.push(data[p + 2]);
            }
          }
        }
      }

      const medR = medianOf(rs);
      const medG = medianOf(gs);
      const medB = medianOf(bs);
      const luma = 0.299 * medR + 0.587 * medG + 0.114 * medB;
      const sample: TileSample = { r: medR, g: medG, b: medB, luma };
      cornerTiles[row][col] = sample;

      const parity = ((row + col) % 2) as 0 | 1;
      parityPools[parity].push(sample);
    }
  }

  const globalTile: [TileSample, TileSample] = [
    {
      r: medianOf(parityPools[0].map((s) => s.r)),
      g: medianOf(parityPools[0].map((s) => s.g)),
      b: medianOf(parityPools[0].map((s) => s.b)),
      luma: medianOf(parityPools[0].map((s) => s.luma)),
    },
    {
      r: medianOf(parityPools[1].map((s) => s.r)),
      g: medianOf(parityPools[1].map((s) => s.g)),
      b: medianOf(parityPools[1].map((s) => s.b)),
      luma: medianOf(parityPools[1].map((s) => s.luma)),
    },
  ];

  // Pass 2: Extract inner foreground mask, gradients, luminance percentiles, and silhouettes per square
  interface RawSquareStats {
    row: number;
    col: number;
    parity: 0 | 1;
    expTile: TileSample;
    innerLuma: number;
    meanColorDist: number;
    p85ColorDist: number;
    fgRatio: number;
    edgeDensity: number;
    occupiedScore: number;
    fgMedianLuma: number;
    fgBrightFrac: number;
    fgDarkFrac: number;
    fgMask: Uint8Array;
    gradGrid: Float32Array;
    boxW: number;
    boxH: number;
  }

  const rawGrid: RawSquareStats[][] = Array.from({ length: 8 }, () => []);
  const occupiedLumas: number[] = [];

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const parity = ((row + col) % 2) as 0 | 1;
      const cTile = cornerTiles[row][col];
      const gTile = globalTile[parity];

      // If corner pixels diverge wildly from parity median (e.g. giant captured piece spilling out), lean on global parity color
      const cornerDrift = Math.hypot(cTile.r - gTile.r, cTile.g - gTile.g, cTile.b - gTile.b);
      const cornerWeight = cornerDrift < 28 ? 0.65 : cornerDrift < 55 ? 0.35 : 0.1;
      const expTile: TileSample = {
        r: cTile.r * cornerWeight + gTile.r * (1 - cornerWeight),
        g: cTile.g * cornerWeight + gTile.g * (1 - cornerWeight),
        b: cTile.b * cornerWeight + gTile.b * (1 - cornerWeight),
        luma: cTile.luma * cornerWeight + gTile.luma * (1 - cornerWeight),
      };

      const xStart = Math.max(1, Math.floor((col + 0.14) * sqW));
      const xEnd = Math.min(width - 2, Math.ceil((col + 0.86) * sqW));
      const yStart = Math.max(1, Math.floor((row + 0.14) * sqH));
      const yEnd = Math.min(height - 2, Math.ceil((row + 0.86) * sqH));

      const boxW = Math.max(4, xEnd - xStart);
      const boxH = Math.max(4, yEnd - yStart);
      const count = boxW * boxH;

      const dists = new Float32Array(count);
      const lumas = new Float32Array(count);
      const gradGrid = new Float32Array(count);
      const fgMask = new Uint8Array(count);

      let sumColorDist = 0;
      let sumInnerLuma = 0;
      let edgeHits = 0;

      for (let dy = 0; dy < boxH; dy++) {
        const y = yStart + dy;
        const rowPrev = (y - 1) * width;
        const rowCurr = y * width;
        const rowNext = (y + 1) * width;

        for (let dx = 0; dx < boxW; dx++) {
          const x = xStart + dx;
          const idx = dy * boxW + dx;
          const p = (rowCurr + x) * 4;
          const r = data[p];
          const g = data[p + 1];
          const b = data[p + 2];
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          lumas[idx] = luma;
          sumInnerLuma += luma;

          const dr = r - expTile.r;
          const dg = g - expTile.g;
          const db = b - expTile.b;
          const cd = Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
          dists[idx] = cd;
          sumColorDist += cd;

          // Sobel luminance gradient
          const pTL = (rowPrev + (x - 1)) * 4;
          const pTC = (rowPrev + x) * 4;
          const pTR = (rowPrev + (x + 1)) * 4;
          const pML = (rowCurr + (x - 1)) * 4;
          const pMR = (rowCurr + (x + 1)) * 4;
          const pBL = (rowNext + (x - 1)) * 4;
          const pBC = (rowNext + x) * 4;
          const pBR = (rowNext + (x + 1)) * 4;

          const lTL = 0.299 * data[pTL] + 0.587 * data[pTL + 1] + 0.114 * data[pTL + 2];
          const lTC = 0.299 * data[pTC] + 0.587 * data[pTC + 1] + 0.114 * data[pTC + 2];
          const lTR = 0.299 * data[pTR] + 0.587 * data[pTR + 1] + 0.114 * data[pTR + 2];
          const lML = 0.299 * data[pML] + 0.587 * data[pML + 1] + 0.114 * data[pML + 2];
          const lMR = 0.299 * data[pMR] + 0.587 * data[pMR + 1] + 0.114 * data[pMR + 2];
          const lBL = 0.299 * data[pBL] + 0.587 * data[pBL + 1] + 0.114 * data[pBL + 2];
          const lBC = 0.299 * data[pBC] + 0.587 * data[pBC + 1] + 0.114 * data[pBC + 2];
          const lBR = 0.299 * data[pBR] + 0.587 * data[pBR + 1] + 0.114 * data[pBR + 2];

          const gx = -lTL + lTR - 2 * lML + 2 * lMR - lBL + lBR;
          const gy = -lTL - 2 * lTC - lTR + lBL + 2 * lBC + lBR;
          const mag = Math.abs(gx) + Math.abs(gy);
          gradGrid[idx] = mag;
          if (mag >= 80) edgeHits++;
        }
      }

      const sortedDists = Array.from(dists).sort((a, b) => a - b);
      const p85ColorDist = sortedDists[Math.floor(sortedDists.length * 0.85)] ?? 0;
      const meanColorDist = sumColorDist / Math.max(1, count);
      const innerLuma = sumInnerLuma / Math.max(1, count);
      const edgeDensity = edgeHits / Math.max(1, count);

      // Foreground segmentation threshold adapts cleanly to background noise
      const fgThresh = Math.max(19, Math.min(38, p85ColorDist * 0.35 + 14));
      let fgCount = 0;
      const fgLumas: number[] = [];

      // Collect foreground mask + compute bright/dark pixel counts inside central piece body
      const cx0 = Math.floor(boxW * 0.14);
      const cx1 = Math.ceil(boxW * 0.86);
      const cy0 = Math.floor(boxH * 0.12);
      const cy1 = Math.ceil(boxH * 0.88);
      let brightPixels = 0;
      let darkPixels = 0;

      for (let dy = 0; dy < boxH; dy++) {
        for (let dx = 0; dx < boxW; dx++) {
          const idx = dy * boxW + dx;
          if (dists[idx] >= fgThresh) {
            fgMask[idx] = 1;
            fgCount++;
            if (dx >= cx0 && dx < cx1 && dy >= cy0 && dy < cy1) {
              const l = lumas[idx];
              fgLumas.push(l);
              if (l >= 165) brightPixels++;
              if (l <= 95) darkPixels++;
            }
          }
        }
      }

      const fgRatio = fgCount / Math.max(1, count);

      // Weighted piece occupancy likelihood combining foreground area, color contrast peak, and interior gradient edges
      const areaSignal = clamp01((fgRatio - 0.045) / 0.16);
      const contrastSignal = clamp01((p85ColorDist - 16) / 38);
      const edgeSignal = clamp01((edgeDensity - 0.028) / 0.11);
      const occupiedScore = clamp01(areaSignal * 0.45 + contrastSignal * 0.35 + edgeSignal * 0.2);

      const fgMedianLuma = fgLumas.length > 0 ? medianOf(fgLumas) : innerLuma;
      const fgBrightFrac = fgLumas.length > 0 ? brightPixels / fgLumas.length : 0;
      const fgDarkFrac = fgLumas.length > 0 ? darkPixels / fgLumas.length : 0;

      if (occupiedScore >= 0.52 && fgLumas.length >= 6) {
        occupiedLumas.push(fgMedianLuma);
      }

      rawGrid[row][col] = {
        row,
        col,
        parity,
        expTile,
        innerLuma,
        meanColorDist,
        p85ColorDist,
        fgRatio,
        edgeDensity,
        occupiedScore,
        fgMedianLuma,
        fgBrightFrac,
        fgDarkFrac,
        fgMask,
        gradGrid,
        boxW,
        boxH,
      };
    }
  }

  // Pass 3: Adaptive 2-cluster split threshold on foreground luminance to separate White vs Black pieces
  let adaptiveSplitLuma = 132;
  if (occupiedLumas.length >= 4) {
    const sortedL = [...occupiedLumas].sort((a, b) => a - b);
    let lowMean = sortedL[Math.floor(sortedL.length * 0.2)];
    let highMean = sortedL[Math.floor(sortedL.length * 0.8)];
    for (let iter = 0; iter < 6; iter++) {
      const thresh = (lowMean + highMean) * 0.5;
      const lows = sortedL.filter((v) => v <= thresh);
      const highs = sortedL.filter((v) => v > thresh);
      if (lows.length > 0) lowMean = lows.reduce((a, b) => a + b, 0) / lows.length;
      if (highs.length > 0) highMean = highs.reduce((a, b) => a + b, 0) / highs.length;
    }
    if (highMean - lowMean >= 35) {
      adaptiveSplitLuma = Math.max(88, Math.min(176, (lowMean + highMean) * 0.5));
    }
  }

  // Pass 4: Assemble final SquareVisualFeature matrix + 24x24 normalized silhouettes for occupied squares
  const features: SquareVisualFeature[][] = Array.from({ length: 8 }, () => []);
  const visualHintRows: string[] = [];
  let topWhite = 0;
  let topBlack = 0;
  let botWhite = 0;
  let botBlack = 0;

  // Compute median occupied fgRatio so we normalize relative piece sizes (pawn vs queen/king)
  const occupiedAreas: number[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (rawGrid[r][c].occupiedScore >= 0.48) {
        occupiedAreas.push(rawGrid[r][c].fgRatio);
      }
    }
  }
  const medianPieceArea = Math.max(0.08, medianOf(occupiedAreas));

  for (let row = 0; row < 8; row++) {
    let hintRow = '';
    for (let col = 0; col < 8; col++) {
      const s = rawGrid[row][col];
      const isOccupied = s.occupiedScore >= 0.46;

      let predictedColor: 'w' | 'b' | null = null;
      let whiteLikelihood = 0.5;
      let colorConfidence = 0;

      if (isOccupied) {
        const lumaGap = s.fgMedianLuma - adaptiveSplitLuma;
        const lumaSig = clamp01(0.5 + lumaGap / 70);
        const fracDiff = clamp01(0.5 + (s.fgBrightFrac - s.fgDarkFrac) * 0.85);
        whiteLikelihood = clamp01(lumaSig * 0.72 + fracDiff * 0.28);
        predictedColor = whiteLikelihood >= 0.5 ? 'w' : 'b';
        colorConfidence = Math.abs(whiteLikelihood - 0.5) * 2;

        if (row <= 2) {
          if (predictedColor === 'w') topWhite++;
          else topBlack++;
        } else if (row >= 5) {
          if (predictedColor === 'w') botWhite++;
          else botBlack++;
        }
      }

      hintRow += isOccupied ? (predictedColor === 'w' ? 'W' : 'B') : '.';

      const shape = isOccupied
        ? buildNormalizedShapeDescriptor(s.fgMask, s.gradGrid, s.boxW, s.boxH, s.fgRatio, medianPieceArea)
        : null;

      features[row][col] = {
        row,
        col,
        squareName: squareNameForScreen(row, col, orientation),
        parity: s.parity,
        cornerLuma: Number(s.expTile.luma.toFixed(1)),
        innerLuma: Number(s.innerLuma.toFixed(1)),
        colorDistance: Number(s.p85ColorDist.toFixed(1)),
        fgRatio: Number(s.fgRatio.toFixed(3)),
        edgeDensity: Number(s.edgeDensity.toFixed(3)),
        occupiedScore: Number(s.occupiedScore.toFixed(3)),
        isOccupied,
        predictedColor,
        colorConfidence: Number(colorConfidence.toFixed(3)),
        whiteLikelihood: Number(whiteLikelihood.toFixed(3)),
        shape,
      };
    }
    visualHintRows.push(hintRow);
  }

  let suggestedOrientation: BoardOrientation = orientation;
  const whiteBottomSignal = botWhite - botBlack + (topBlack - topWhite);
  if (whiteBottomSignal >= 4) {
    suggestedOrientation = 'white';
  } else if (whiteBottomSignal <= -4) {
    suggestedOrientation = 'black';
  }

  return {
    features,
    visualHintRows,
    suggestedOrientation,
  };
}

function buildNormalizedShapeDescriptor(
  fgMask: Uint8Array,
  gradGrid: Float32Array,
  boxW: number,
  boxH: number,
  fgRatio: number,
  medianPieceArea: number
): SquareVisualFeature['shape'] {
  let minX = boxW;
  let maxX = -1;
  let minY = boxH;
  let maxY = -1;

  for (let y = 0; y < boxH; y++) {
    for (let x = 0; x < boxW; x++) {
      if (fgMask[y * boxW + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    minX = 0;
    maxX = boxW - 1;
    minY = 0;
    maxY = boxH - 1;
  }

  const spanW = Math.max(2, maxX - minX + 1);
  const spanH = Math.max(2, maxY - minY + 1);

  const N = 24;
  const sil24 = new Float32Array(N * N);
  const edge24 = new Float32Array(N * N);

  for (let ny = 0; ny < N; ny++) {
    const sy = Math.min(boxH - 1, minY + Math.floor(((ny + 0.5) / N) * spanH));
    for (let nx = 0; nx < N; nx++) {
      const sx = Math.min(boxW - 1, minX + Math.floor(((nx + 0.5) / N) * spanW));
      const idx = sy * boxW + sx;
      sil24[ny * N + nx] = fgMask[idx] ? 1 : 0;
      edge24[ny * N + nx] = clamp01(gradGrid[idx] / 240);
    }
  }

  // Top vs bottom width ratios
  let topWidthSum = 0;
  let botWidthSum = 0;
  for (let ny = 2; ny < 7; ny++) {
    let rowActive = 0;
    for (let nx = 0; nx < N; nx++) rowActive += sil24[ny * N + nx];
    topWidthSum += rowActive / N;
  }
  for (let ny = 17; ny < 22; ny++) {
    let rowActive = 0;
    for (let nx = 0; nx < N; nx++) rowActive += sil24[ny * N + nx];
    botWidthSum += rowActive / N;
  }

  // Horizontal mirror symmetry (distinguishes Knight from symmetric pieces)
  let mirrorAgree = 0;
  let mirrorTotal = 0;
  for (let ny = 0; ny < N; ny++) {
    for (let nx = 0; nx < N / 2; nx++) {
      const a = sil24[ny * N + nx];
      const b = sil24[ny * N + (N - 1 - nx)];
      if (a > 0.5 || b > 0.5) {
        mirrorTotal++;
        if (a > 0.5 && b > 0.5) mirrorAgree++;
      }
    }
  }

  return {
    areaNorm: fgRatio / medianPieceArea,
    aspect: spanH / spanW,
    topWidthRatio: topWidthSum / 5,
    bottomWidthRatio: botWidthSum / 5,
    symmetry: mirrorTotal > 0 ? mirrorAgree / mirrorTotal : 1,
    sil24,
    edge24,
  };
}

/**
 * Computes visual agreement score (0..1) between any canonical BoardMatrix8x8
 * and the extracted 8x8 screen visual features (taking orientation into account).
 */
export function scoreBoardMatrixAgainstVisuals(
  canonicalMatrix: BoardMatrix8x8,
  features: SquareVisualFeature[][],
  orientation: BoardOrientation
): { score: number; matchedSquares: number } {
  const screenPred = orientation === 'black' ? flipBoardMatrix180(canonicalMatrix) : canonicalMatrix;
  let totalScore = 0;
  let matchedSquares = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const expectedPiece = screenPred[r]?.[c] ?? '';
      const feat = features[r][c];

      if (!expectedPiece) {
        // Expect empty square
        const emptyLikelihood = 1 - feat.occupiedScore;
        totalScore += emptyLikelihood;
        if (!feat.isOccupied) matchedSquares++;
      } else {
        const expectedColor: 'w' | 'b' =
          expectedPiece === expectedPiece.toUpperCase() ? 'w' : 'b';
        const colorMatch =
          expectedColor === 'w' ? feat.whiteLikelihood : 1 - feat.whiteLikelihood;
        const occColorScore = feat.occupiedScore * (0.45 + 0.55 * colorMatch);
        totalScore += occColorScore;
        if (feat.isOccupied && feat.predictedColor === expectedColor) {
          matchedSquares++;
        } else if (feat.isOccupied && feat.colorConfidence < 0.22) {
          // Ambiguous lighting color still gets partial credit for accurate occupancy
          matchedSquares += 0.5;
        }
      }
    }
  }

  return {
    score: totalScore / 64,
    matchedSquares: Math.round(matchedSquares),
  };
}

interface TemplateEntry {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  edge24: Float32Array;
  sil24: Float32Array;
}

let cachedTemplateBank: TemplateEntry[] | null = null;

function cosineSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na * nb);
  return denom > 1e-6 ? dot / denom : 0;
}

/**
 * Generates normalized 24x24 chess glyph templates cleanly in memory for 2D/screen chessboards
 * (both standard filled glyphs and virtual circular-disc pieces).
 */
function getPieceTemplateBank(): TemplateEntry[] {
  if (cachedTemplateBank) return cachedTemplateBank;
  if (typeof document === 'undefined') {
    cachedTemplateBank = [];
    return cachedTemplateBank;
  }

  const types: { type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; glyph: string }[] = [
    { type: 'p', glyph: '♟' },
    { type: 'n', glyph: '♞' },
    { type: 'b', glyph: '♝' },
    { type: 'r', glyph: '♜' },
    { type: 'q', glyph: '♛' },
    { type: 'k', glyph: '♚' },
  ];

  const entries: TemplateEntry[] = [];
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    cachedTemplateBank = [];
    return cachedTemplateBank;
  }

  for (const style of ['glyph', 'disc'] as const) {
    for (const item of types) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, size, size);

      if (style === 'disc') {
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size * 0.36, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.fillStyle = '#000000';
        ctx.font = `${Math.round(size * 0.56)}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.glyph, size / 2, size / 2 + size * 0.03);
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `${Math.round(size * 0.72)}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.glyph, size / 2, size / 2 + size * 0.04);
      }

      const imgData = ctx.getImageData(0, 0, size, size).data;
      const fgMask = new Uint8Array(size * size);
      const gradGrid = new Float32Array(size * size);
      let fgCount = 0;

      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          const idx = y * size + x;
          const lum = imgData[idx * 4];
          if (lum > 90) {
            fgMask[idx] = 1;
            fgCount++;
          }
          const gx =
            -imgData[((y - 1) * size + x - 1) * 4] +
            imgData[((y - 1) * size + x + 1) * 4] -
            2 * imgData[(y * size + x - 1) * 4] +
            2 * imgData[(y * size + x + 1) * 4] -
            imgData[((y + 1) * size + x - 1) * 4] +
            imgData[((y + 1) * size + x + 1) * 4];
          const gy =
            -imgData[((y - 1) * size + x - 1) * 4] -
            2 * imgData[((y - 1) * size + x) * 4] -
            imgData[((y - 1) * size + x + 1) * 4] +
            imgData[((y + 1) * size + x - 1) * 4] +
            2 * imgData[((y + 1) * size + x) * 4] +
            imgData[((y + 1) * size + x + 1) * 4];
          gradGrid[idx] = Math.abs(gx) + Math.abs(gy);
        }
      }

      const desc = buildNormalizedShapeDescriptor(
        fgMask,
        gradGrid,
        size,
        size,
        fgCount / (size * size),
        0.28
      );
      if (desc) {
        entries.push({
          type: item.type,
          edge24: desc.edge24,
          sil24: desc.sil24,
        });
      }
    }
  }

  cachedTemplateBank = entries;
  return cachedTemplateBank;
}

/**
 * Classifies an occupied square's piece type probabilities {'p','n','b','r','q','k'}
 * using normalized 24x24 template cross-correlation + morphological shape heuristics + rank priors.
 */
function scorePieceTypesForSquare(
  feat: SquareVisualFeature,
  canonicalRow: number,
  color: 'w' | 'b',
  templates: TemplateEntry[]
): Record<'p' | 'n' | 'b' | 'r' | 'q' | 'k', number> {
  const scores: Record<'p' | 'n' | 'b' | 'r' | 'q' | 'k', number> = {
    p: 0.35,
    n: 0.2,
    b: 0.2,
    r: 0.22,
    q: 0.16,
    k: 0.16,
  };

  if (canonicalRow === 0 || canonicalRow === 7) {
    scores.p = -999; // Pawns can never stand on rank 1 or 8
  }

  const shape = feat.shape;
  if (!shape) return scores;

  // 1. Template correlation score (for 2D/virtual/screen chessboards)
  if (templates.length > 0) {
    const bestPerType: Record<string, number> = {};
    for (const tmpl of templates) {
      const silCorr = cosineSim(shape.sil24, tmpl.sil24);
      const edgeCorr = cosineSim(shape.edge24, tmpl.edge24);
      const combined = silCorr * 0.45 + edgeCorr * 0.55;
      if (bestPerType[tmpl.type] === undefined || combined > bestPerType[tmpl.type]) {
        bestPerType[tmpl.type] = combined;
      }
    }
    for (const k of ['p', 'n', 'b', 'r', 'q', 'k'] as const) {
      if (scores[k] > -100 && bestPerType[k] !== undefined) {
        scores[k] += bestPerType[k] * 1.15;
      }
    }
  }

  // 2. Morphological heuristics (effective across physical & digital pieces)
  if (shape.areaNorm < 0.86 && scores.p > -100) {
    scores.p += 0.32;
  }
  if (shape.symmetry < 0.72) {
    scores.n += 0.35;
  } else {
    scores.n -= 0.08;
  }
  if (shape.topWidthRatio > 0.62 && shape.symmetry > 0.78) {
    scores.r += 0.25;
  }
  if (shape.topWidthRatio < 0.44 && shape.areaNorm < 0.95 && scores.p > -100) {
    scores.p += 0.22;
  } else if (shape.topWidthRatio < 0.48 && shape.aspect > 1.05) {
    scores.b += 0.22;
  }
  if (shape.areaNorm >= 1.1) {
    scores.q += 0.28;
    scores.k += 0.28;
  }

  // 3. Soft chess positional prior (e.g. home ranks for pieces, 2nd/7th rank for pawns)
  if (color === 'w') {
    if (canonicalRow === 6 && scores.p > -100) scores.p += 0.16;
    if (canonicalRow === 7) {
      scores.k += 0.12;
      scores.r += 0.08;
    }
  } else {
    if (canonicalRow === 1 && scores.p > -100) scores.p += 0.16;
    if (canonicalRow === 0) {
      scores.k += 0.12;
      scores.r += 0.08;
    }
  }

  return scores;
}

/**
 * Reconstructs a full legal FEN from local pixel features when no cloud AI is reachable
 * (or when transitioning >2 moves from previousFen). Enforces exact chess legality (2 kings, no edge pawns).
 */
function reconstructMatrixLocallyFromFeatures(
  features: SquareVisualFeature[][],
  orientation: BoardOrientation
): { canonicalMatrix: BoardMatrix8x8; fen: string; turn: 'w' | 'b'; confidence: number } | null {
  const templates = getPieceTemplateBank();
  const matrix: BoardMatrix8x8 = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => '')
  );

  interface OccCandidate {
    row: number; // canonical row
    col: number; // canonical col
    color: 'w' | 'b';
    scores: Record<'p' | 'n' | 'b' | 'r' | 'q' | 'k', number>;
    kingScore: number;
    occupiedScore: number;
  }

  const whiteSquares: OccCandidate[] = [];
  const blackSquares: OccCandidate[] = [];

  for (let sr = 0; sr < 8; sr++) {
    for (let sc = 0; sc < 8; sc++) {
      const feat = features[sr][sc];
      if (!feat.isOccupied || !feat.predictedColor) continue;

      const cr = orientation === 'black' ? 7 - sr : sr;
      const cc = orientation === 'black' ? 7 - sc : sc;
      const scores = scorePieceTypesForSquare(feat, cr, feat.predictedColor, templates);

      const cand: OccCandidate = {
        row: cr,
        col: cc,
        color: feat.predictedColor,
        scores,
        kingScore: scores.k,
        occupiedScore: feat.occupiedScore,
      };
      if (feat.predictedColor === 'w') whiteSquares.push(cand);
      else blackSquares.push(cand);
    }
  }

  if (whiteSquares.length === 0 || blackSquares.length === 0) {
    return null;
  }

  // Pick single best White King & Black King (kings must not be adjacent)
  whiteSquares.sort((a, b) => b.kingScore - a.kingScore);
  blackSquares.sort((a, b) => b.kingScore - a.kingScore);

  let chosenWK = whiteSquares[0];
  let chosenBK = blackSquares[0];
  if (
    Math.abs(chosenWK.row - chosenBK.row) <= 1 &&
    Math.abs(chosenWK.col - chosenBK.col) <= 1
  ) {
    const altBK = blackSquares.find(
      (b) => Math.abs(chosenWK.row - b.row) > 1 || Math.abs(chosenWK.col - b.col) > 1
    );
    const altWK = whiteSquares.find(
      (w) => Math.abs(w.row - chosenBK.row) > 1 || Math.abs(w.col - chosenBK.col) > 1
    );
    if (altBK) chosenBK = altBK;
    else if (altWK) chosenWK = altWK;
  }

  matrix[chosenWK.row][chosenWK.col] = 'K';
  matrix[chosenBK.row][chosenBK.col] = 'k';

  const assignRemaining = (cands: OccCandidate[], king: OccCandidate, isWhite: boolean) => {
    const counts = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    const limits = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const sorted = cands.filter((c) => c !== king).sort((a, b) => b.occupiedScore - a.occupiedScore);

    for (const c of sorted) {
      const choices = (['p', 'n', 'b', 'r', 'q'] as const)
        .filter((t) => c.scores[t] > -100)
        .sort((a, b) => c.scores[b] - c.scores[a]);

      let picked: 'p' | 'n' | 'b' | 'r' | 'q' = choices[0] ?? 'q';
      for (const ch of choices) {
        if (counts[ch] < limits[ch]) {
          picked = ch;
          break;
        }
      }
      counts[picked]++;
      matrix[c.row][c.col] = (isWhite ? picked.toUpperCase() : picked) as PieceChar;
    }
  };

  assignRemaining(whiteSquares, chosenWK, true);
  assignRemaining(blackSquares, chosenBK, false);

  const placement = boardMatrixToPlacement(matrix);
  const playerTurn: 'w' | 'b' = orientation === 'black' ? 'b' : 'w';
  const oppTurn: 'w' | 'b' = playerTurn === 'w' ? 'b' : 'w';

  const tryValidFen = (turn: 'w' | 'b'): string | null => {
    try {
      const candidate = `${placement} ${turn} - - 0 1`;
      return new Chess(candidate).fen();
    } catch {
      return null;
    }
  };

  const validFen = tryValidFen(playerTurn) ?? tryValidFen(oppTurn);
  if (!validFen) return null;

  const resolvedTurn = validFen.split(' ')[1] === 'b' ? 'b' : 'w';
  const evalAgreement = scoreBoardMatrixAgainstVisuals(matrix, features, orientation);

  return {
    canonicalMatrix: matrix,
    fen: validFen,
    turn: resolvedTurn,
    confidence: Math.round(evalAgreement.score * 100),
  };
}

/**
 * Full hybrid-capable Visual Board Matcher:
 * 1. Extracts per-square adaptive color, gradient, silhouette & white/black classification from warped RGBA pixels.
 * 2. Tests current FEN (0-ply) and all legal 1-ply / candidate 2-ply transitions from `currentFen`.
 * 3. Also tests standard initial board setup (in case board was reset physically or uploaded from start).
 * 4. Reconstructs full position locally via silhouette/template matching when arbitrary mid-game photo is given.
 */
export function matchBoardFromWarpedRgba(
  img: RgbaBufferLike,
  orientation: BoardOrientation,
  currentFen: string
): VisualBoardMatchResult | null {
  if (!img || img.width < 64 || img.height < 64 || img.data.length < img.width * img.height * 4) {
    return null;
  }

  const { features, visualHintRows, suggestedOrientation } = extractVisualBoardFeatures(
    img,
    orientation
  );

  // Check how clearly starting position matches (helps sync immediately if user resets board)
  const startChess = new Chess();
  const startMatrix = fenToBoardMatrix(startChess.fen());
  const startFit = scoreBoardMatrixAgainstVisuals(startMatrix, features, orientation);

  let currentChess: Chess | null = null;
  try {
    currentChess = new Chess(currentFen);
  } catch {
    currentChess = null;
  }

  const currentMatrix = currentChess ? fenToBoardMatrix(currentChess.fen()) : null;
  const currentFit = currentMatrix
    ? scoreBoardMatrixAgainstVisuals(currentMatrix, features, orientation)
    : { score: 0, matchedSquares: 0 };

  // Search legal 1-ply moves on BOTH current turn and flipped turn (handles opponent move regardless of turn toggle)
  let best1Ply: VisualTransitionCandidate | null = null;
  let second1PlyScore = 0;

  if (currentChess) {
    const turnsToProbe: ('w' | 'b')[] = [
      currentChess.turn(),
      currentChess.turn() === 'w' ? 'b' : 'w',
    ];
    const seenUci = new Set<string>();

    for (const probeTurn of turnsToProbe) {
      const parts = currentChess.fen().split(' ');
      if (parts.length < 4) continue;
      parts[1] = probeTurn;
      parts[3] = '-';
      let probe: Chess;
      try {
        probe = new Chess(parts.join(' '));
      } catch {
        continue;
      }

      const moves = probe.moves({ verbose: true });
      for (const mv of moves) {
        const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
        if (seenUci.has(`${probeTurn}:${uci}`)) continue;
        seenUci.add(`${probeTurn}:${uci}`);

        const sim = new Chess(probe.fen());
        const applied = sim.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
        if (!applied) continue;

        const simMatrix = fenToBoardMatrix(sim.fen());
        const fit = scoreBoardMatrixAgainstVisuals(simMatrix, features, orientation);

        if (!best1Ply || fit.score > best1Ply.score) {
          if (best1Ply) second1PlyScore = Math.max(second1PlyScore, best1Ply.score);
          best1Ply = {
            uci,
            san: applied.san,
            from: applied.from,
            to: applied.to,
            fen: sim.fen(),
            turn: sim.turn(),
            score: fit.score,
            matchedSquares: fit.matchedSquares,
            canonicalMatrix: simMatrix,
          };
        } else if (fit.score > second1PlyScore) {
          second1PlyScore = fit.score;
        }
      }
    }
  }

  // If 1-ply transition beats current position cleanly with >= 56 matched squares (>=87.5% exact visual match)
  if (
    best1Ply &&
    best1Ply.score >= 0.82 &&
    best1Ply.matchedSquares >= 56 &&
    best1Ply.score > currentFit.score + 0.012
  ) {
    const screenMatrix =
      orientation === 'black'
        ? flipBoardMatrix180(best1Ply.canonicalMatrix)
        : best1Ply.canonicalMatrix;
    return {
      screenMatrix,
      canonicalMatrix: best1Ply.canonicalMatrix,
      flippedForBlack: orientation === 'black',
      fen: best1Ply.fen,
      turn: best1Ply.turn,
      confidence: Math.min(99, Math.round(best1Ply.score * 100)),
      method: 'legal-1ply',
      detectedMove: {
        from: best1Ply.from,
        to: best1Ply.to,
        san: best1Ply.san,
        uci: best1Ply.uci,
      },
      visualHintRows,
      features,
      suggestedOrientation,
    };
  }

  // Check if visual board strongly matches starting setup while current board differs
  if (
    startFit.score >= 0.88 &&
    startFit.matchedSquares >= 60 &&
    currentMatrix &&
    !matricesEqual(currentMatrix, startMatrix) &&
    startFit.score > currentFit.score + 0.04
  ) {
    const screenMatrix =
      orientation === 'black' ? flipBoardMatrix180(startMatrix) : startMatrix;
    return {
      screenMatrix,
      canonicalMatrix: startMatrix,
      flippedForBlack: orientation === 'black',
      fen: startChess.fen(),
      turn: 'w',
      confidence: Math.round(startFit.score * 100),
      method: 'unchanged',
      detectedMove: null,
      visualHintRows,
      features,
      suggestedOrientation,
    };
  }

  // Check if current board already matches >= 90% (58+ squares)
  if (currentChess && currentMatrix && currentFit.score >= 0.87 && currentFit.matchedSquares >= 58) {
    const screenMatrix =
      orientation === 'black' ? flipBoardMatrix180(currentMatrix) : currentMatrix;
    return {
      screenMatrix,
      canonicalMatrix: currentMatrix,
      flippedForBlack: orientation === 'black',
      fen: currentChess.fen(),
      turn: currentChess.turn(),
      confidence: Math.round(currentFit.score * 100),
      method: 'unchanged',
      detectedMove: null,
      visualHintRows,
      features,
      suggestedOrientation,
    };
  }

  // Otherwise reconstruct arbitrary full board position locally via silhouettes + templates
  const localRecon = reconstructMatrixLocallyFromFeatures(features, orientation);
  if (localRecon) {
    const screenMatrix =
      orientation === 'black'
        ? flipBoardMatrix180(localRecon.canonicalMatrix)
        : localRecon.canonicalMatrix;
    return {
      screenMatrix,
      canonicalMatrix: localRecon.canonicalMatrix,
      flippedForBlack: orientation === 'black',
      fen: localRecon.fen,
      turn: localRecon.turn,
      confidence: localRecon.confidence,
      method: 'local-classifier',
      detectedMove: null,
      visualHintRows,
      features,
      suggestedOrientation,
    };
  }

  return null;
}

/**
 * Cross-checks an AI-predicted `screenMatrix` against pixel-measured `visualAnalysis` to detect
 * accidental 180-degree orientation flips or slight discrepancies, and prefers exact legal 1-ply match
 * if pixel agreement is overwhelmingly higher.
 */
export function verifyAiMatrixWithVisuals(
  aiScreenMatrix: BoardMatrix8x8,
  visualAnalysis: VisualBoardMatchResult | null,
  orientation: BoardOrientation,
  previousFen?: string
): {
  fen: string;
  turn: 'w' | 'b';
  flippedForBlack: boolean;
  canonicalMatrix: BoardMatrix8x8;
  detectedOpponentMove: {
    from: string;
    to: string;
    san: string;
    uci: string;
  } | null;
  visualAgreementPct: number;
} {
  // Primary analysis in requested orientation
  let primary: ReturnType<typeof analyzeBoardMatrixPerspective> | null = null;
  try {
    primary = analyzeBoardMatrixPerspective(aiScreenMatrix, orientation, previousFen);
  } catch {
    primary = null;
  }

  const altOrientation: BoardOrientation = orientation === 'white' ? 'black' : 'white';
  let alternative: ReturnType<typeof analyzeBoardMatrixPerspective> | null = null;
  if (!primary) {
    try {
      alternative = analyzeBoardMatrixPerspective(aiScreenMatrix, altOrientation, previousFen);
    } catch {
      alternative = null;
    }
  }

  if (!primary && alternative) {
    primary = alternative;
  }

  if (primary && visualAnalysis) {
    const aiFit = scoreBoardMatrixAgainstVisuals(
      primary.canonicalMatrix,
      visualAnalysis.features,
      orientation
    );
    const aiPct = Math.round(aiFit.score * 100);

    // If local visual matcher detected an exact 1-ply legal move with >= 95% pixel match
    // while AI diverged strongly (< 78% pixel match), prefer the pixel-verified legal transition
    if (
      visualAnalysis.method === 'legal-1ply' &&
      visualAnalysis.confidence >= 95 &&
      aiPct < 78 &&
      visualAnalysis.detectedMove
    ) {
      return {
        fen: visualAnalysis.fen,
        turn: visualAnalysis.turn,
        flippedForBlack: visualAnalysis.flippedForBlack,
        canonicalMatrix: visualAnalysis.canonicalMatrix,
        detectedOpponentMove: visualAnalysis.detectedMove,
        visualAgreementPct: visualAnalysis.confidence,
      };
    }

    return {
      fen: primary.fen,
      turn: primary.turn,
      flippedForBlack: primary.flippedForBlack,
      canonicalMatrix: primary.canonicalMatrix,
      detectedOpponentMove: primary.detectedOpponentMove,
      visualAgreementPct: aiPct,
    };
  }

  if (primary) {
    return {
      fen: primary.fen,
      turn: primary.turn,
      flippedForBlack: primary.flippedForBlack,
      canonicalMatrix: primary.canonicalMatrix,
      detectedOpponentMove: primary.detectedOpponentMove,
      visualAgreementPct: 100,
    };
  }

  if (visualAnalysis) {
    return {
      fen: visualAnalysis.fen,
      turn: visualAnalysis.turn,
      flippedForBlack: visualAnalysis.flippedForBlack,
      canonicalMatrix: visualAnalysis.canonicalMatrix,
      detectedOpponentMove: visualAnalysis.detectedMove,
      visualAgreementPct: visualAnalysis.confidence,
    };
  }

  throw new Error('تعذر مطابقة الرقعة أو التحقق من قانونية القطع.');
}

import { Chess } from 'chess.js';
import type { StockfishAnalysisResult, UciLineInfo } from '../types/chess.ts';

export interface LocalEngineVerificationResult {
  ok: boolean;
  backend: 'wasm' | 'asm' | null;
  engineName: string | null;
  latencyMs: number;
  bestMove: string | null;
  nps: number;
  checkedAt: string;
  error?: string;
}

export type StockfishEngineProfile = 'lite' | 'full';

export interface AnalyzeOptions {
  profile?: StockfishEngineProfile;
}

function eloToSearchDepth(elo: number): number {
  const clamped = Math.max(800, Math.min(2800, Math.round(elo)));
  return Math.max(5, Math.min(20, Math.round(5 + ((clamped - 800) / 2000) * 15)));
}

export function uciListToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const sanMoves: string[] = [];
  for (const uci of uciMoves) {
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sanMoves.push(move.san);
    } catch {
      break;
    }
  }
  return sanMoves;
}

function cpToWinProbabilityWhite(scoreType: 'cp' | 'mate', whiteVal: number): number {
  if (scoreType === 'mate') {
    if (whiteVal > 0) return 99.5;
    if (whiteVal < 0) return 0.5;
    return 50;
  }
  const prob = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * whiteVal)) - 1);
  return Math.max(0.5, Math.min(99.5, Number(prob.toFixed(1))));
}

function formatEvaluationLabel(scoreType: 'cp' | 'mate', whiteVal: number): string {
  if (scoreType === 'mate') {
    const abs = Math.abs(whiteVal);
    return whiteVal > 0 ? `+M${abs}` : `-M${abs}`;
  }
  const pawns = whiteVal / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

export interface BoardWinPercentages {
  whitePct: number;
  blackPct: number;
  whiteLabel: string;
  blackLabel: string;
}

export function resolveBoardWinPercentages(
  fen: string,
  rawWinProbabilityWhite?: number | null
): BoardWinPercentages {
  try {
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const whitePct = chess.turn() === 'w' ? 0 : 100;
      const blackPct = 100 - whitePct;
      return {
        whitePct,
        blackPct,
        whiteLabel: `${whitePct.toFixed(1)}%`,
        blackLabel: `${blackPct.toFixed(1)}%`,
      };
    }
    if (chess.isGameOver()) {
      return {
        whitePct: 50,
        blackPct: 50,
        whiteLabel: '50.0%',
        blackLabel: '50.0%',
      };
    }
  } catch {
    // Fall back to Stockfish evaluation below if FEN parsing throws
  }

  const baseWhite =
    typeof rawWinProbabilityWhite === 'number' && Number.isFinite(rawWinProbabilityWhite)
      ? Math.max(0.5, Math.min(99.5, Number(rawWinProbabilityWhite.toFixed(1))))
      : 50;
  const baseBlack = Number((100 - baseWhite).toFixed(1));
  return {
    whitePct: baseWhite,
    blackPct: baseBlack,
    whiteLabel: `${baseWhite.toFixed(1)}%`,
    blackLabel: `${baseBlack.toFixed(1)}%`,
  };
}

interface WorkerCandidate {
  url: string;
  backend: 'wasm' | 'asm';
  profile: StockfishEngineProfile;
  threaded: boolean;
}

function canUseThreadedWasm(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated) &&
    typeof SharedArrayBuffer !== 'undefined'
  );
}

function buildCandidatesForProfile(
  profile: StockfishEngineProfile,
  cacheBustToken?: string,
  preferredFilenames?: { wasmJs?: string | null; asmJs?: string | null }
): WorkerCandidate[] {
  const suffix = cacheBustToken ? `?v=${encodeURIComponent(cacheBustToken)}` : '';
  const threaded = canUseThreadedWasm();
  const candidates: WorkerCandidate[] = [];

  const wasmOverride = preferredFilenames?.wasmJs?.trim();
  const asmOverride = preferredFilenames?.asmJs?.trim();

  if (profile === 'full') {
    if (threaded) {
      candidates.push({
        url: `/stockfish/stockfish-19.js${suffix}`,
        backend: 'wasm',
        profile: 'full',
        threaded: true,
      });
    }
    candidates.push({
      url: `/stockfish/stockfish-19-single.js${suffix}`,
      backend: 'wasm',
      profile: 'full',
      threaded: false,
    });
  }

  if (wasmOverride && SAFE_JS_FILENAME.test(wasmOverride)) {
    const isFullFile =
      wasmOverride.includes('stockfish-19-single') ||
      (wasmOverride.startsWith('stockfish-19.') && !wasmOverride.includes('lite'));
    if (!isFullFile || profile === 'full') {
      candidates.push({
        url: `/stockfish/${wasmOverride}${suffix}`,
        backend: 'wasm',
        profile: isFullFile ? 'full' : 'lite',
        threaded: false,
      });
    }
  }

  if (threaded) {
    candidates.push({
      url: `/stockfish/stockfish-19-lite.js${suffix}`,
      backend: 'wasm',
      profile: 'lite',
      threaded: true,
    });
  }

  candidates.push({
    url: `/stockfish/stockfish-19-lite-single.js${suffix}`,
    backend: 'wasm',
    profile: 'lite',
    threaded: false,
  });

  if (asmOverride && SAFE_JS_FILENAME.test(asmOverride)) {
    candidates.push({
      url: `/stockfish/${asmOverride}${suffix}`,
      backend: 'asm',
      profile: 'lite',
      threaded: false,
    });
  } else {
    candidates.push({
      url: `/stockfish/stockfish-19-asm.js${suffix}`,
      backend: 'asm',
      profile: 'lite',
      threaded: false,
    });
  }

  // Deduplicate by base URL while preserving priority order
  const seen = new Set<string>();
  return candidates.filter((c) => {
    if (seen.has(c.url)) return false;
    seen.add(c.url);
    return true;
  });
}

const SAFE_JS_FILENAME = /^stockfish[\w.-]*\.js$/;

const VERIFICATION_TEST_FEN =
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

class LocalStockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private needsFlush = false;
  private activeBackend: 'wasm' | 'asm' | null = null;
  private requestedProfile: StockfishEngineProfile = 'lite';
  private activeProfile: StockfishEngineProfile = 'lite';
  private activeThreaded = false;
  private engineName: string | null = null;
  private initPromise: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private lineListeners: Set<(line: string) => void> = new Set();
  private errorListeners: Set<(err: Error) => void> = new Set();
  private cacheBustToken: string | undefined = undefined;
  private preferredFilenames: { wasmJs?: string | null; asmJs?: string | null } | undefined =
    undefined;
  private workerCandidates: WorkerCandidate[] = buildCandidatesForProfile('lite');

  public getActiveBackend(): 'wasm' | 'asm' | null {
    return this.activeBackend;
  }

  public getEngineName(): string | null {
    return this.engineName;
  }

  public getEngineProfile(): StockfishEngineProfile {
    return this.activeProfile;
  }

  public getRequestedProfile(): StockfishEngineProfile {
    return this.requestedProfile;
  }

  public isEngineReady(): boolean {
    return Boolean(this.worker && this.ready);
  }

  public setEngineProfile(profile: StockfishEngineProfile): void {
    if (this.requestedProfile === profile && this.workerCandidates.length > 0) {
      return;
    }
    this.requestedProfile = profile;
    this.workerCandidates = buildCandidatesForProfile(
      profile,
      this.cacheBustToken,
      this.preferredFilenames
    );
    if (this.worker && this.activeProfile !== profile) {
      this.resetWorker(new Error(`تم تبديل ملف محرك Stockfish إلى (${profile}).`));
    }
  }

  private resetWorker(err?: Error): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore termination error
      }
    }
    this.worker = null;
    this.ready = false;
    this.needsFlush = false;
    this.activeBackend = null;
    this.activeThreaded = false;
    this.engineName = null;
    this.initPromise = null;
    const reason = err ?? new Error('توقف محرك Stockfish المحلي بشكل غير متوقع.');
    for (const listener of this.errorListeners) {
      listener(reason);
    }
    this.errorListeners.clear();
  }

  public clearCache(): void {
    // Only flush Stockfish's transient transposition/hash table in RAM without stopping,
    // deleting, or reloading Stockfish WebAssembly workers or core engine files.
    const runFlush = async (): Promise<void> => {
      if (!this.worker || !this.ready) return;
      try {
        this.worker.postMessage('setoption name Clear Hash');
        this.worker.postMessage('ucinewgame');
        await this.flushUci();
      } catch {
        // Non-fatal: keep active Stockfish worker and loaded binaries intact
      }
    };
    const next = this.queue.then(runFlush, runFlush);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
  }

  public reloadWithVersion(
    cacheBustToken: string,
    preferredFilenames?: { wasmJs?: string | null; asmJs?: string | null }
  ): void {
    this.cacheBustToken = cacheBustToken.trim() || String(Date.now());
    this.preferredFilenames = preferredFilenames;
    this.workerCandidates = buildCandidatesForProfile(
      this.requestedProfile,
      this.cacheBustToken,
      this.preferredFilenames
    );
    this.resetWorker(new Error('تم تحديث محرك Stockfish إلى أحدث إصدار.'));
  }

  public async warmup(profile?: StockfishEngineProfile): Promise<'wasm' | 'asm' | null> {
    try {
      if (profile) {
        this.setEngineProfile(profile);
      }
      await this.ensureReady();
      return this.activeBackend;
    } catch {
      return null;
    }
  }

  public async verifyLocalEngine(locale = 'en-US'): Promise<LocalEngineVerificationResult> {
    const startMs = Date.now();
    const checkedAt = new Date().toLocaleTimeString(locale, {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    try {
      const result = await this.analyze(VERIFICATION_TEST_FEN, 7, 1);
      const latencyMs = Math.max(1, Date.now() - startMs);
      const ok = Boolean(this.worker && this.ready && result.bestMove);
      return {
        ok,
        backend: this.activeBackend,
        engineName: this.engineName ?? 'Stockfish 19',
        latencyMs,
        bestMove: result.bestMoveSan ?? result.bestMove,
        nps: result.nps,
        checkedAt,
      };
    } catch (err) {
      return {
        ok: false,
        backend: this.activeBackend,
        engineName: this.engineName,
        latencyMs: Math.max(1, Date.now() - startMs),
        bestMove: null,
        nps: 0,
        checkedAt,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async startWorkerScript(candidate: WorkerCandidate): Promise<void> {
    if (typeof globalThis.Worker === 'undefined') {
      throw new Error('المتصفح أو WebView لا يدعم Web Workers لتشغيل Stockfish محلياً.');
    }

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let gotUciOk = false;

      let worker: Worker;
      try {
        worker = new globalThis.Worker(candidate.url);
      } catch (ctorErr) {
        reject(
          ctorErr instanceof Error
            ? ctorErr
            : new Error('تعذر إنشاء عامل محرك Stockfish المحلي.')
        );
        return;
      }

      this.worker = worker;
      this.ready = false;
      this.needsFlush = false;
      this.engineName = null;

      const cleanup = () => {
        clearTimeout(timeout);
        this.lineListeners.delete(onLine);
      };

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        if (this.worker === worker) {
          this.worker = null;
          this.ready = false;
        }
        reject(err);
      };

      const initTimeoutMs = candidate.profile === 'full' ? 45000 : 15000;
      const timeout = setTimeout(() => {
        fail(new Error(`انتهت مهلة تهيئة محرك Stockfish المحلي (${candidate.url}).`));
      }, initTimeoutMs);

      const onLine = (line: string) => {
        if (line.startsWith('id name ')) {
          this.engineName = line.slice('id name '.length).trim() || null;
        } else if (line === 'uciok' && !gotUciOk) {
          gotUciOk = true;
          try {
            const hashMb = candidate.profile === 'full' ? 32 : 16;
            const threads =
              candidate.threaded && typeof navigator !== 'undefined'
                ? Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2))
                : 1;
            if (threads > 1) {
              worker.postMessage(`setoption name Threads value ${threads}`);
            }
            worker.postMessage(`setoption name Hash value ${hashMb}`);
            worker.postMessage('setoption name MultiPV value 5');
            worker.postMessage('isready');
          } catch (postErr) {
            fail(
              postErr instanceof Error
                ? postErr
                : new Error('تعذر إرسال أوامر التهيئة إلى محرك Stockfish المحلي.')
            );
          }
        } else if (line === 'readyok') {
          this.ready = true;
          if (!settled) {
            settled = true;
            cleanup();
            resolve();
          }
        }
      };

      this.lineListeners.add(onLine);

      worker.onmessage = (event: MessageEvent<unknown>) => {
        const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '');
        const lines = raw.split(/\r?\n/);
        for (const item of lines) {
          const trimmed = item.trim();
          if (!trimmed) continue;
          for (const listener of Array.from(this.lineListeners)) {
            try {
              listener(trimmed);
            } catch {
              // ignore listener exceptions
            }
          }
        }
      };

      worker.onerror = (event: ErrorEvent) => {
        event.preventDefault?.();
        const err = new Error(event.message || 'تعذر تشغيل عامل محرك Stockfish المحلي.');
        if (!settled) {
          fail(err);
        } else {
          this.resetWorker(err);
        }
      };

      worker.onmessageerror = () => {
        const err = new Error('خطأ في قراءة رسالة محرك Stockfish المحلي.');
        if (!settled) {
          fail(err);
        } else {
          this.resetWorker(err);
        }
      };

      try {
        worker.postMessage('uci');
      } catch (postErr) {
        fail(
          postErr instanceof Error
            ? postErr
            : new Error('تعذر بدء بروتوكول UCI لمحرك Stockfish المحلي.')
        );
      }
    });
  }

  private async ensureReady(): Promise<void> {
    if (this.worker && this.ready) {
      if (this.needsFlush) {
        await this.flushUci();
      }
      return;
    }
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      let lastError: Error | null = null;
      for (const candidate of this.workerCandidates) {
        try {
          await this.startWorkerScript(candidate);
          this.activeBackend = candidate.backend;
          this.activeProfile = candidate.profile;
          this.activeThreaded = candidate.threaded;
          return;
        } catch (err) {
          lastError = err instanceof Error ? err : new Error(String(err));
        }
      }
      throw lastError ?? new Error('تعذر تشغيل محرك Stockfish المحلي.');
    })();

    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async flushUci(): Promise<void> {
    if (!this.worker) return;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timeout);
        this.lineListeners.delete(onLine);
        this.errorListeners.delete(onErr);
      };
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.needsFlush = false;
        cleanup();
        reject(new Error('انتهت مهلة مزامنة محرك Stockfish المحلي.'));
      }, 6000);
      const onErr = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };
      const onLine = (line: string) => {
        if (line === 'readyok') {
          if (settled) return;
          settled = true;
          this.needsFlush = false;
          cleanup();
          resolve();
        }
      };
      this.lineListeners.add(onLine);
      this.errorListeners.add(onErr);
      this.worker!.postMessage('isready');
    });
  }

  public analyze(
    fen: string,
    depth: number,
    multiPv = 3,
    playerElo?: number,
    autoDepthByElo = false,
    options?: AnalyzeOptions
  ): Promise<StockfishAnalysisResult> {
    const runTask = async (): Promise<StockfishAnalysisResult> => {
      if (options?.profile) {
        this.setEngineProfile(options.profile);
      }

      const chess = new Chess(fen);
      const turn = chess.turn();
      const legalMovesCount = chess.moves().length;
      const isGameOver = chess.isGameOver();
      let gameOverReason: string | null = null;
      let gameOverKey:
        | 'checkmate_black'
        | 'checkmate_white'
        | 'stalemate'
        | 'threefold'
        | 'insufficient'
        | 'draw'
        | null = null;

      if (chess.isCheckmate()) {
        gameOverKey = turn === 'w' ? 'checkmate_black' : 'checkmate_white';
        gameOverReason = turn === 'w' ? 'كش مات لصالح الأسود' : 'كش مات لصالح الأبيض';
      } else if (chess.isStalemate()) {
        gameOverKey = 'stalemate';
        gameOverReason = 'تعادل بالردب (Stalemate)';
      } else if (chess.isThreefoldRepetition()) {
        gameOverKey = 'threefold';
        gameOverReason = 'تعادل بتكرار الوضعية ثلاث مرات';
      } else if (chess.isInsufficientMaterial()) {
        gameOverKey = 'insufficient';
        gameOverReason = 'تعادل لعدم كفاية القطع';
      } else if (chess.isDraw()) {
        gameOverKey = 'draw';
        gameOverReason = 'تعادل';
      }

      if (isGameOver) {
        const scoreVal = chess.isCheckmate() ? (turn === 'w' ? -1 : 1) : 0;
        const scoreType: 'cp' | 'mate' = chess.isCheckmate() ? 'mate' : 'cp';
        return {
          fen,
          turn,
          isGameOver: true,
          isCheck: chess.inCheck(),
          gameOverReason,
          gameOverKey,
          bestMove: null,
          ponder: null,
          bestMoveSan: null,
          scoreType,
          scoreValue: scoreVal,
          evaluationLabel: chess.isCheckmate()
            ? turn === 'w'
              ? '-M0'
              : '+M0'
            : '0.00',
          winProbabilityWhite: chess.isCheckmate() ? (turn === 'w' ? 0 : 100) : 50,
          depthReached: 0,
          appliedDepth: 0,
          playerElo,
          autoDepthByElo,
          nodes: 0,
          nps: 0,
          timeMs: 0,
          lines: [],
          uciLog: [`> position fen ${fen}`, '< game over'],
          engineProfile: this.activeProfile,
          engineName: this.engineName,
          totalLegalMoves: legalMovesCount,
        };
      }

      await this.ensureReady();
      if (!this.worker) {
        throw new Error('محرك Stockfish المحلي غير متاح حالياً.');
      }

      const safeDepth = Number.isFinite(depth) ? depth : 13;
      const safeMultiPv = Number.isFinite(multiPv) ? multiPv : 3;
      const resolvedDepth =
        autoDepthByElo && typeof playerElo === 'number' && Number.isFinite(playerElo)
          ? eloToSearchDepth(playerElo)
          : safeDepth;
      const clampedDepth = Math.max(1, Math.min(20, Math.round(resolvedDepth)));
      const clampedMultiPv = Math.max(
        1,
        Math.min(12, legalMovesCount || 12, Math.round(safeMultiPv))
      );
      const profileTag =
        this.activeProfile === 'full'
          ? `Full NNUE${this.activeThreaded ? ' MT' : ''}`
          : 'Lite WASM';

      const uciLog: string[] = [
        this.activeBackend === 'asm'
          ? '> info string Local Stockfish 19 JS Fallback (Offline-Ready)'
          : `> info string Local Stockfish 19 ${profileTag} (Offline-Ready)`,
      ];
      if (autoDepthByElo && typeof playerElo === 'number' && Number.isFinite(playerElo)) {
        uciLog.push(`> info string Elo ${Math.round(playerElo)} -> Auto Search Depth ${clampedDepth}`);
      }

      const pvMap = new Map<number, UciLineInfo>();
      const startTime = Date.now();
      const analysisTimeoutMs =
        clampedDepth >= 16 || clampedMultiPv >= 6 ? 35000 : 18000;

      return new Promise<StockfishAnalysisResult>((resolve, reject) => {
        let settled = false;

        const cleanup = () => {
          clearTimeout(timeout);
          this.lineListeners.delete(onLine);
          this.errorListeners.delete(onWorkerError);
        };

        const timeout = setTimeout(() => {
          if (settled) return;
          settled = true;
          this.needsFlush = true;
          try {
            this.worker?.postMessage('stop');
          } catch {
            // ignore
          }
          cleanup();
          reject(new Error('انتهت مهلة تحليل محرك Stockfish المحلي.'));
        }, analysisTimeoutMs);

        const onWorkerError = (err: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };

        const onLine = (line: string) => {
          if (line.startsWith('info ')) {
            if (!line.includes(' pv ')) return;
            uciLog.push(`< ${line}`);

            const depthMatch = /\bdepth (\d+)/.exec(line);
            const multipvMatch = /\bmultipv (\d+)/.exec(line);
            const cpMatch = /\bscore cp (-?\d+)/.exec(line);
            const mateMatch = /\bscore mate (-?\d+)/.exec(line);
            const isBound = /\b(?:upperbound|lowerbound)\b/.test(line);
            const nodesMatch = /\bnodes (\d+)/.exec(line);
            const npsMatch = /\bnps (\d+)/.exec(line);
            const timeMatch = /\btime (\d+)/.exec(line);
            const pvMatch = /\bpv (.+)$/.exec(line);

            const parsedDepth = depthMatch ? Number(depthMatch[1]) : 0;
            const parsedMultiPv = multipvMatch ? Number(multipvMatch[1]) : 1;
            const pvUci = pvMatch ? pvMatch[1].trim().split(/\s+/) : [];

            const existing = pvMap.get(parsedMultiPv);
            if (isBound && existing && existing.depth >= parsedDepth) {
              return;
            }

            let scoreType: 'cp' | 'mate' = 'cp';
            let rawScore = 0;
            if (mateMatch) {
              scoreType = 'mate';
              rawScore = Number(mateMatch[1]);
            } else if (cpMatch) {
              scoreType = 'cp';
              rawScore = Number(cpMatch[1]);
            }

            const whiteScore = turn === 'b' ? -rawScore : rawScore;

            pvMap.set(parsedMultiPv, {
              multipv: parsedMultiPv,
              depth: parsedDepth,
              scoreType,
              scoreValue: whiteScore,
              pvUci,
              pvSan: uciListToSan(fen, pvUci.slice(0, 12)),
              nodes: nodesMatch ? Number(nodesMatch[1]) : 0,
              nps: npsMatch ? Number(npsMatch[1]) : 0,
              timeMs: timeMatch ? Number(timeMatch[1]) : Date.now() - startTime,
            });
          } else if (line.startsWith('bestmove ')) {
            if (settled) return;
            settled = true;
            cleanup();
            uciLog.push(`< ${line}`);

            const parts = line.split(/\s+/);
            const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
            const ponderIdx = parts.indexOf('ponder');
            const ponder =
              ponderIdx !== -1 && parts[ponderIdx + 1] ? parts[ponderIdx + 1] : null;

            const sortedLines = Array.from(pvMap.values())
              .sort((a, b) => a.multipv - b.multipv)
              .slice(0, clampedMultiPv);

            const primary = sortedLines[0];
            const bestMoveSan = bestMove ? uciListToSan(fen, [bestMove])[0] ?? bestMove : null;
            const scoreType = primary?.scoreType ?? 'cp';
            const scoreValue = primary?.scoreValue ?? 0;

            resolve({
              fen,
              turn,
              isGameOver: false,
              isCheck: chess.inCheck(),
              gameOverReason: null,
              bestMove,
              ponder,
              bestMoveSan,
              scoreType,
              scoreValue,
              evaluationLabel: formatEvaluationLabel(scoreType, scoreValue),
              winProbabilityWhite: cpToWinProbabilityWhite(scoreType, scoreValue),
              depthReached: primary?.depth ?? clampedDepth,
              appliedDepth: clampedDepth,
              playerElo,
              autoDepthByElo,
              nodes: primary?.nodes ?? 0,
              nps: primary?.nps ?? 0,
              timeMs: primary?.timeMs ?? Date.now() - startTime,
              lines: sortedLines,
              uciLog: uciLog.slice(-18),
              engineProfile: this.activeProfile,
              engineName: this.engineName,
              totalLegalMoves: legalMovesCount,
            });
          }
        };

        this.lineListeners.add(onLine);
        this.errorListeners.add(onWorkerError);

        const cmds = [
          `setoption name MultiPV value ${clampedMultiPv}`,
          `position fen ${fen}`,
          `go depth ${clampedDepth}`,
        ];
        try {
          for (const cmd of cmds) {
            uciLog.push(`> ${cmd}`);
            if (!this.worker) {
              throw new Error('محرك Stockfish المحلي غير متاح حالياً.');
            }
            this.worker.postMessage(cmd);
          }
        } catch (postErr) {
          if (!settled) {
            settled = true;
            cleanup();
            reject(
              postErr instanceof Error
                ? postErr
                : new Error('تعذر إرسال وضعية الرقعة إلى محرك Stockfish المحلي.')
            );
          }
        }
      });
    };

    const next = this.queue.then(runTask, runTask);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

export const localStockfishEngine = new LocalStockfishEngine();

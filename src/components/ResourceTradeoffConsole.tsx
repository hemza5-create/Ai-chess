import React, { useEffect, useState } from 'react';
import { Gauge, Cpu, Zap } from 'lucide-react';
import type { StockfishAnalysisResult } from '../types/chess.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';

interface ResourceTradeoffConsoleProps {
  playerElo: number;
  autoDepthByElo: boolean;
  effectiveDepth: number;
  analysis: StockfishAnalysisResult | null;
  isAnalyzing: boolean;
  onChangePlayerElo: (elo: number) => void;
  onToggleAutoDepthByElo: () => void;
}

export const ResourceTradeoffConsole: React.FC<ResourceTradeoffConsoleProps> = ({
  playerElo,
  autoDepthByElo,
  effectiveDepth,
  analysis,
  isAnalyzing,
  onChangePlayerElo,
  onToggleAutoDepthByElo,
}) => {
  const { language, t } = useLanguage();
  const [eloDraft, setEloDraft] = useState<string>(String(playerElo));

  useEffect(() => {
    setEloDraft(String(playerElo));
  }, [playerElo]);

  const commitEloDraft = () => {
    const parsed = Number(eloDraft);
    if (Number.isNaN(parsed) || !eloDraft.trim()) {
      setEloDraft(String(playerElo));
      return;
    }
    const clamped = Math.max(800, Math.min(2800, Math.round(parsed)));
    setEloDraft(String(clamped));
    onChangePlayerElo(clamped);
  };

  const labelsMap = {
    ar: {
      title: 'معايرة مستوى Stockfish وأداء التحليل',
      nodes: 'العُقد المفحوصة',
      speed: 'سرعة المحرك',
      latency: 'زمن التحليل',
      depth: 'العمق المحقق',
    },
    en: {
      title: 'Stockfish Elo Calibration & Engine Performance',
      nodes: 'Nodes Searched',
      speed: 'Search Speed',
      latency: 'Search Time',
      depth: 'Depth Reached',
    },
    fr: {
      title: 'Calibration Elo & Performance Stockfish',
      nodes: 'Nœuds explorés',
      speed: 'Vitesse moteur',
      latency: 'Temps d’analyse',
      depth: 'Profondeur atteinte',
    },
    ru: {
      title: 'Калибровка Elo и производительность Stockfish',
      nodes: 'Узлы поиска',
      speed: 'Скорость движка',
      latency: 'Время анализа',
      depth: 'Достигнутая глубина',
    },
    zh: {
      title: 'Stockfish 等级分校准与引擎性能',
      nodes: '搜索节点数',
      speed: '引擎速度',
      latency: '分析耗时',
      depth: '已达深度',
    },
    pt: {
      title: 'Calibração Elo & Desempenho do Stockfish',
      nodes: 'Nós Explorados',
      speed: 'Velocidade',
      latency: 'Tempo de Busca',
      depth: 'Profundidade',
    },
    hi: {
      title: 'Stockfish Elo कैलिब्रेशन और इंजन प्रदर्शन',
      nodes: 'खोजे गए नोड्स',
      speed: 'खोज गति',
      latency: 'खोज समय',
      depth: 'पहुंची गहराई',
    },
    id: {
      title: 'Kalibrasi Elo & Performa Mesin Stockfish',
      nodes: 'Simpul Diperiksa',
      speed: 'Kecepatan',
      latency: 'Waktu Analisis',
      depth: 'Kedalaman',
    },
    es: {
      title: 'Calibración Elo y Rendimiento de Stockfish',
      nodes: 'Nodos Explorados',
      speed: 'Velocidad',
      latency: 'Tiempo de Búsqueda',
      depth: 'Profundidad',
    },
    tr: {
      title: 'Stockfish Elo Kalibrasyonu ve Motor Performansı',
      nodes: 'Taranan Düğüm',
      speed: 'Arama Hızı',
      latency: 'Analiz Süresi',
      depth: 'Ulaşılan Derinlik',
    },
    de: {
      title: 'Stockfish-Elo-Kalibrierung & Motorleistung',
      nodes: 'Durchsuchte Knoten',
      speed: 'Suchtempo',
      latency: 'Suchzeit',
      depth: 'Erreichte Tiefe',
    },
    it: {
      title: 'Calibrazione Elo & Prestazioni Stockfish',
      nodes: 'Nodi Esplorati',
      speed: 'Velocità',
      latency: 'Tempo di Ricerca',
      depth: 'Profondità',
    },
    fa: {
      title: 'کالیبراسیون Elo و عملکرد موتور Stockfish',
      nodes: 'گره‌های بررسی‌شده',
      speed: 'سرعت جستجو',
      latency: 'زمان تحلیل',
      depth: 'عمق دست‌یافته',
    },
  } as const;
  const activeLabels = labelsMap[language] ?? labelsMap.en;
  const titleLabel = activeLabels.title;
  const nodesLabel = activeLabels.nodes;
  const speedLabel = activeLabels.speed;
  const latencyLabel = activeLabels.latency;
  const depthReachedLabel = activeLabels.depth;

  const formatNodes = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
    return String(n);
  };

  return (
    <section className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl overflow-hidden shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-400/35 bg-[#0B0E14]/20">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Gauge className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-300" />
          <h2 className="text-sm sm:text-base font-bold text-white">{titleLabel}</h2>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-sm">
          <span
            className={`font-semibold ${
              isAnalyzing ? 'text-cyan-300 animate-pulse' : 'text-emerald-300'
            }`}
          >
            ● {isAnalyzing ? t.analyzingStockfish : 'Stockfish WASM Ready'}
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span className="font-mono font-semibold text-slate-100 tabular-nums" dir="ltr">
            Elo {playerElo} → {t.depthShort} {effectiveDepth}
          </span>
        </div>
      </div>

      <div className="p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-center">
        {/* Player Rating (Elo) & Automatic Stockfish Depth Mapping */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
            <label htmlFor="elo-number" className="text-white font-semibold">
              {t.playerEloLabel}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="elo-number"
                type="number"
                min={800}
                max={2800}
                step={50}
                value={eloDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setEloDraft(raw);
                  const val = Number(raw);
                  if (!Number.isNaN(val) && val >= 800 && val <= 2800) {
                    onChangePlayerElo(Math.round(val));
                  }
                }}
                onBlur={commitEloDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitEloDraft();
                  }
                }}
                dir="ltr"
                className="w-24 bg-[#070B12] border border-slate-500/70 rounded px-2.5 py-1.5 text-sm font-mono font-bold text-cyan-200 text-center focus:outline-none focus:border-cyan-400"
              />
              <span
                className="text-xs sm:text-sm font-mono font-bold text-emerald-300 tabular-nums"
                dir="ltr"
              >
                → {t.depthShort} {effectiveDepth}
              </span>
            </div>
          </div>

          <input
            aria-label={t.eloSliderAria}
            type="range"
            min={800}
            max={2800}
            step={50}
            value={playerElo}
            onChange={(e) => onChangePlayerElo(Number(e.target.value))}
            className="w-full cursor-pointer"
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
            {t.eloPresets.map((preset) => (
              <button
                key={preset.elo}
                type="button"
                onClick={() => onChangePlayerElo(preset.elo)}
                className={`py-1.5 px-2 text-[11px] sm:text-xs font-semibold rounded border transition-colors whitespace-nowrap cursor-pointer ${
                  Math.abs(playerElo - preset.elo) < 25
                    ? 'bg-cyan-500/25 border-cyan-400/70 text-cyan-200 font-bold'
                    : 'bg-[#070B12]/30 border-slate-400/45 text-white hover:bg-slate-800/60'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-100 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={autoDepthByElo}
              onChange={onToggleAutoDepthByElo}
              className="rounded border-slate-500 bg-slate-900 text-cyan-400 focus:ring-cyan-400"
            />
            <span>{t.autoDepthByEloLabel}</span>
          </label>
        </div>

        {/* Engine Metrics Grid */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 sm:gap-3">
          <div className="p-3 rounded-lg bg-[#070B12]/40 border border-slate-400/40">
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-300 mb-1">
              <Cpu className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span>{depthReachedLabel}</span>
            </div>
            <div className="text-base sm:text-xl font-mono font-bold text-white tabular-nums" dir="ltr">
              {analysis ? `${analysis.depthReached}` : effectiveDepth}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#070B12]/40 border border-slate-400/40">
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-300 mb-1">
              <Zap className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span>{speedLabel}</span>
            </div>
            <div className="text-base sm:text-xl font-mono font-bold text-emerald-300 tabular-nums" dir="ltr">
              {analysis ? `${(analysis.nps / 1000).toFixed(0)}k n/s` : '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#070B12]/40 border border-slate-400/40">
            <div className="text-[11px] sm:text-xs text-slate-300 mb-1">{nodesLabel}</div>
            <div className="text-base sm:text-xl font-mono font-bold text-cyan-200 tabular-nums" dir="ltr">
              {analysis ? formatNodes(analysis.nodes) : '—'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#070B12]/40 border border-slate-400/40">
            <div className="text-[11px] sm:text-xs text-slate-300 mb-1">{latencyLabel}</div>
            <div className="text-base sm:text-xl font-mono font-bold text-white tabular-nums" dir="ltr">
              {analysis ? `${analysis.timeMs} ms` : '—'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import {
  ArrowLeftRight,
  BarChart3,
  BookmarkPlus,
  Bot,
  Check,
  Puzzle,
  RotateCcw,
  SlidersHorizontal,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { InteractiveBoard, BoardArrow, BoardTheme } from './InteractiveBoard';
import {
  analyzePosition,
  CandidateMove,
  chooseMoveForElo,
  ELO_TIERS,
  formatEval,
  getCapturedAndMaterial,
  getEloTier,
  PositionAnalysis,
} from '../engine/chessEngine';
import { ChessPiece } from './ChessPiece';
import { playChessSound } from '../engine/soundEffects';
import { ExtensionConfig } from '../extension/extensionFiles';

export interface SavedMistakeItem {
  id: string;
  fen: string;
  bestMoveSan: string;
  bestFrom: Square;
  bestTo: Square;
  explanation: string;
  createdAt: string;
}

interface SimulatorWorkspaceProps {
  config: ExtensionConfig;
  onChangeConfig: (next: ExtensionConfig) => void;
  onSendGameToReview: (sanMoves: string[]) => void;
  onSaveMistake: (item: SavedMistakeItem) => void;
}

const TACTICAL_PRESETS: { label: string; fen: string }[] = [
  {
    label: 'Стартовая позиция',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  },
  {
    label: 'Итальянская: атака на f7',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
  },
  {
    label: 'Вилка конём на c7',
    fen: 'r2qk2r/ppp2ppp/2n1b3/3pP3/3Pn3/2N2N2/PPP2PPP/R1BQKB1R w KQkq - 2 7',
  },
  {
    label: 'Бриллиант (!!): Жертва ферзя',
    fen: 'r4r1k/ppp3pp/7N/8/8/1Q6/PPP2PPP/R5K1 w - - 1 2',
  },
  {
    label: 'Матовая атака в эндшпиле',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
  },
];

export const SimulatorWorkspace: React.FC<SimulatorWorkspaceProps> = ({
  config,
  onChangeConfig,
  onSendGameToReview,
  onSaveMistake,
}) => {
  const [fen, setFen] = useState<string>(new Chess().fen());
  const [sanHistory, setSanHistory] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [orientation, setOrientation] = useState<Color>('w');
  const [platformTheme, setPlatformTheme] = useState<BoardTheme>('lichess');
  const [playMode, setPlayMode] = useState<'analysis' | 'bot'>('bot');
  const [popupOpen, setPopupOpen] = useState<boolean>(false);
  const [hoveredCandidateIdx, setHoveredCandidateIdx] = useState<number | null>(null);
  const [botThinking, setBotThinking] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const isGameOver = chess.isGameOver();
  const turn = chess.turn();

  const analysis: PositionAnalysis | null = useMemo(() => {
    if (!config.enabled) return null;
    const raw = analyzePosition(fen, config.depth, config.strongestOnly ? 1 : 3);
    if (raw.candidates.length === 0) return raw;
    const bestEval = raw.candidates[0].evalCp;
    const filtered = config.strongestOnly
      ? [raw.candidates[0]]
      : raw.candidates.filter((c) => Math.abs(c.evalCp - bestEval) <= 45);
    return {
      ...raw,
      candidates: filtered.length > 0 ? filtered : [raw.candidates[0]],
    };
  }, [fen, config.enabled, config.depth, config.strongestOnly]);

  // Bot auto-reply calibrated to selected Elo rating
  const playerColor: Color = orientation;
  const activeTier = useMemo(() => getEloTier(config.targetElo), [config.targetElo]);
  const material = useMemo(() => getCapturedAndMaterial(fen), [fen]);

  // Auto-Move with configurable delay on player's turn
  useEffect(() => {
    if (!config.enabled || !config.autoMove || isGameOver) return;
    if (playMode === 'bot' && turn !== playerColor) return;
    const best = analysis?.candidates[0];
    if (!best) return;

    const delay = Math.max(300, Math.min(3000, config.autoMoveDelayMs || 900));
    const timer = setTimeout(() => {
      const game = new Chess(fen);
      try {
        const moveObj = game.move({
          from: best.from,
          to: best.to,
          promotion: best.promotion || 'q',
        });
        if (moveObj) {
          setFen(game.fen());
          setSanHistory((prev) => [...prev, moveObj.san]);
          setLastMove({ from: moveObj.from, to: moveObj.to });
          playChessSound(
            game.inCheck() ? 'check' : moveObj.captured ? 'capture' : 'move',
            config.soundEnabled
          );
        }
      } catch {
        // Ignore stale position
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [
    fen,
    turn,
    playerColor,
    playMode,
    isGameOver,
    config.enabled,
    config.autoMove,
    config.autoMoveDelayMs,
    config.soundEnabled,
    analysis,
  ]);

  useEffect(() => {
    if (playMode !== 'bot' || isGameOver || turn === playerColor) {
      setBotThinking(false);
      return;
    }

    setBotThinking(true);
    const timer = setTimeout(() => {
      const game = new Chess(fen);
      const chosen = chooseMoveForElo(fen, config.targetElo);
      if (chosen) {
        const moveObj = game.move({
          from: chosen.from,
          to: chosen.to,
          promotion: chosen.promotion,
        });
        if (moveObj) {
          setFen(game.fen());
          setSanHistory((prev) => [...prev, moveObj.san]);
          setLastMove({ from: moveObj.from, to: moveObj.to });
          playChessSound(
            game.inCheck() ? 'check' : moveObj.captured ? 'capture' : 'move',
            config.soundEnabled
          );
        }
      }
      setBotThinking(false);
    }, activeTier.thinkMs);

    return () => clearTimeout(timer);
  }, [fen, playMode, isGameOver, turn, playerColor, config.soundEnabled, config.targetElo, activeTier.thinkMs]);

  const handleUserMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    const game = new Chess(fen);
    try {
      const moveObj = game.move({ from, to, promotion: promotion || 'q' });
      if (!moveObj) return false;
      setFen(game.fen());
      setSanHistory((prev) => [...prev, moveObj.san]);
      setLastMove({ from: moveObj.from, to: moveObj.to });
      playChessSound(
        game.inCheck() ? 'check' : moveObj.captured ? 'capture' : 'move',
        config.soundEnabled
      );
      return true;
    } catch {
      return false;
    }
  };

  const handleApplyCandidate = (cand: CandidateMove) => {
    handleUserMove(cand.from, cand.to, cand.promotion);
  };

  const handleUndo = () => {
    if (sanHistory.length === 0) return;
    const stepsBack = playMode === 'bot' && sanHistory.length >= 2 && turn === playerColor ? 2 : 1;
    const nextHistory = sanHistory.slice(0, sanHistory.length - stepsBack);
    const rebuild = new Chess();
    let last: { from: Square; to: Square } | null = null;
    for (const san of nextHistory) {
      const m = rebuild.move(san);
      if (m) last = { from: m.from, to: m.to };
    }
    setFen(rebuild.fen());
    setSanHistory(nextHistory);
    setLastMove(last);
  };

  const handleReset = (presetFen?: string) => {
    const targetFen = presetFen || new Chess().fen();
    setFen(targetFen);
    setSanHistory([]);
    setLastMove(null);
    setHoveredCandidateIdx(null);
  };

  const handleSaveCurrentMistake = () => {
    const best = analysis?.candidates[0];
    if (!best) return;
    onSaveMistake({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fen,
      bestMoveSan: best.san,
      bestFrom: best.from,
      bestTo: best.to,
      explanation: best.explanation,
      createdAt: new Date().toISOString(),
    });
    setSavedNotice(true);
    playChessSound('success', config.soundEnabled);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  const waitingForOpponent = playMode === 'bot' && config.onlyMyTurn && turn !== playerColor && !isGameOver;

  const arrows: BoardArrow[] = useMemo(() => {
    if (!config.enabled || !config.showArrows || !analysis || waitingForOpponent) return [];
    const out: BoardArrow[] = [];
    analysis.candidates.forEach((cand, idx) => {
      const isHovered = hoveredCandidateIdx === idx;
      if (idx === 0) {
        out.push({
          from: cand.from,
          to: cand.to,
          color: cand.isBrilliant ? 'diamond' : 'emerald',
          opacity: isHovered ? 1 : 0.94,
          brilliant: cand.isBrilliant,
        });
      } else if (isHovered || idx === 1) {
        out.push({
          from: cand.from,
          to: cand.to,
          color: cand.isBrilliant ? 'diamond' : 'amber',
          opacity: isHovered ? 0.9 : 0.52,
          brilliant: cand.isBrilliant,
        });
      }
    });
    return out;
  }, [config.enabled, config.showArrows, analysis, hoveredCandidateIdx, waitingForOpponent]);

  const gameStatusText = useMemo(() => {
    if (chess.isCheckmate()) {
      return chess.turn() === 'w' ? 'Мат · Победа чёрных' : 'Мат · Победа белых';
    }
    if (chess.isStalemate()) return 'Пат · Ничья';
    if (chess.isDraw()) return 'Ничья';
    if (botThinking) return 'Соперник обдумывает ход…';
    return chess.turn() === 'w' ? 'Ход белых' : 'Ход чёрных';
  }, [chess, botThinking]);

  const bestCandidate = analysis?.candidates[0] ?? null;

  return (
    <section className="space-y-6">
      {/* Simulated Chrome Browser Frame */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] overflow-hidden shadow-2xl">
        {/* Simulated Browser Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2.5 bg-[#131C2E] border-b border-slate-800 relative">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
              <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
            </div>

            {/* Simulated Address Bar */}
            <div className="flex items-center gap-2 bg-[#0B111E] border border-slate-800 rounded-md px-3 py-1 text-xs font-mono text-slate-300">
              <span className="text-slate-500">https://</span>
              <span>
                {platformTheme === 'lichess'
                  ? 'lichess.org/analysis'
                  : platformTheme === 'chesscom'
                  ? 'www.chess.com/play/computer'
                  : 'worldchess.com/arena'}
              </span>
            </div>

            {/* Platform Switcher */}
            <div className="flex items-center gap-1 p-0.5 bg-[#0B111E] border border-slate-800 rounded-md">
              {(
                [
                  { id: 'lichess', label: 'Lichess' },
                  { id: 'chesscom', label: 'Chess.com' },
                  { id: 'slate', label: 'WorldChess' },
                ] as const
              ).map((site) => (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => setPlatformTheme(site.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    platformTheme === site.id
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {site.label}
                </button>
              ))}
            </div>
          </div>

          {/* Simulated Chrome Extension Action Icon */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPopupOpen((v) => !v)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                popupOpen
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-[#0B111E] border-slate-700 text-slate-100 hover:border-emerald-500/60'
              }`}
            >
              <SlidersHorizontal className={`w-3.5 h-3.5 ${popupOpen ? 'text-slate-950' : 'text-emerald-400'}`} />
              <span>Меню расширения</span>
            </button>
          </div>

          {/* Floating Chrome Extension Popup Preview */}
          {popupOpen && (
            <div className="absolute left-2 right-2 sm:left-auto sm:right-4 top-12 z-40 w-auto sm:w-[332px] max-h-[78dvh] overflow-y-auto rounded-xl bg-[#0B111E] border border-slate-700/90 shadow-2xl p-3.5 space-y-2.5">
              {/* Popup Header */}
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#131C2E] border border-emerald-500/35 flex items-center justify-center">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M5 19L19 5M19 5H10M19 5V14"
                        stroke="#10B981"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                  <div>
                    <div className="font-display font-bold text-sm text-white leading-tight">
                      ChessPilot
                    </div>
                    <div className="text-[11px] text-slate-400">Меню расширения</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, enabled: !config.enabled })}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                    config.enabled
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {config.enabled ? 'Вкл' : 'Выкл'}
                </button>
              </div>

              {/* Elo & Depth Card */}
              <div className="rounded-lg bg-[#131C2E] border border-slate-800 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Уровень Эло (бот и сила)</span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {config.targetElo} · {activeTier.label}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {ELO_TIERS.map((t) => (
                    <button
                      key={t.elo}
                      type="button"
                      onClick={() =>
                        onChangeConfig({
                          ...config,
                          targetElo: t.elo,
                          depth: t.elo >= 2000 ? 3 : 2,
                        })
                      }
                      className={`py-1.5 rounded font-mono text-[11px] font-semibold tabular-nums border transition-colors ${
                        config.targetElo === t.elo
                          ? 'bg-emerald-500 text-slate-950 border-emerald-500 font-bold'
                          : 'bg-[#0B111E] text-slate-400 border-slate-800 hover:text-white'
                      }`}
                    >
                      {t.elo}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs pt-0.5">
                  <span className="text-slate-300">Глубина расчёта</span>
                  <div className="flex items-center gap-1 bg-[#0B111E] p-0.5 rounded border border-slate-800">
                    {[
                      { d: 2, label: 'Быстро' },
                      { d: 3, label: 'Точно' },
                    ].map((opt) => (
                      <button
                        key={opt.d}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, depth: opt.d })}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                          config.depth === opt.d
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Strongest Moves + Auto-Move Card */}
              <div className="rounded-lg bg-[#131C2E] border border-slate-800 p-3 space-y-2.5">
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-white">Только сильнейший ход</div>
                    <div className="text-[11px] text-slate-400">Скрывать слабые варианты</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.strongestOnly}
                    onChange={(e) =>
                      onChangeConfig({ ...config, strongestOnly: e.target.checked })
                    }
                    className="accent-emerald-500 w-4 h-4"
                  />
                </label>

                <div className="h-px bg-slate-800" />

                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-white">Автоход с задержкой</div>
                    <div className="text-[11px] text-slate-400">Автоматически ходит в ваш ход</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.autoMove}
                    onChange={(e) =>
                      onChangeConfig({ ...config, autoMove: e.target.checked })
                    }
                    className="accent-emerald-500 w-4 h-4"
                  />
                </label>

                <div
                  className={`rounded-md bg-[#0B111E] border border-slate-800 p-2.5 space-y-2 transition-opacity ${
                    config.autoMove ? 'opacity-100' : 'opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300">Задержка перед ходом</span>
                    <span className="font-mono font-bold text-emerald-400 tabular-nums">
                      {(config.autoMoveDelayMs / 1000).toFixed(1)} с
                    </span>
                  </div>
                  <input
                    type="range"
                    min={300}
                    max={3000}
                    step={100}
                    value={config.autoMoveDelayMs}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        autoMoveDelayMs: Number(e.target.value),
                      })
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                  <div className="grid grid-cols-4 gap-1">
                    {[400, 900, 1500, 2500].map((ms) => (
                      <button
                        key={ms}
                        type="button"
                        onClick={() =>
                          onChangeConfig({
                            ...config,
                            autoMove: true,
                            autoMoveDelayMs: ms,
                          })
                        }
                        className={`py-1 rounded font-mono text-[11px] border transition-colors ${
                          config.autoMoveDelayMs === ms
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                            : 'bg-[#131C2E] border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {(ms / 1000).toFixed(1)}с
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Display Options Card */}
              <div className="rounded-lg bg-[#131C2E] border border-slate-800 p-3 space-y-2 text-xs text-slate-300">
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Подсказывать только в мой ход</span>
                  <input
                    type="checkbox"
                    checked={config.onlyMyTurn}
                    onChange={(e) =>
                      onChangeConfig({ ...config, onlyMyTurn: e.target.checked })
                    }
                    className="accent-emerald-500 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span>Стрелки на доске</span>
                  <input
                    type="checkbox"
                    checked={config.showArrows}
                    onChange={(e) =>
                      onChangeConfig({ ...config, showArrows: e.target.checked })
                    }
                    className="accent-emerald-500 w-4 h-4"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span>Объяснение хода в 1 фразу</span>
                  <input
                    type="checkbox"
                    checked={config.autoExplain}
                    onChange={(e) =>
                      onChangeConfig({ ...config, autoExplain: e.target.checked })
                    }
                    className="accent-emerald-500 w-4 h-4"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Workspace Grid: Interactive Board + Floating Extension Overlay */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-5 lg:p-7 items-start">
          {/* Left / Center: Board + Controls */}
          <div className="lg:col-span-7 flex flex-col items-center lg:items-start gap-4">
            {/* Mode & Quick Presets Bar */}
            <div className="w-full max-w-[556px] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPlayMode('bot')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    playMode === 'bot'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>Против бота</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlayMode('analysis')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    playMode === 'analysis'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Puzzle className="w-3.5 h-3.5" />
                  <span>Свободный анализ</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>{gameStatusText}</span>
              </div>
            </div>

            {/* Elo Rating Selector Bar */}
            <div className="w-full max-w-[556px] flex flex-wrap items-center justify-between gap-2 bg-[#131C2E] border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-xs text-slate-400 whitespace-nowrap">
                Уровень бота: <span className="text-white font-semibold">{activeTier.label}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {ELO_TIERS.map((tier) => (
                  <button
                    key={tier.elo}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, targetElo: tier.elo })}
                    className={`px-2 sm:px-2.5 py-1 rounded font-mono text-xs tabular-nums transition-colors whitespace-nowrap touch-manipulation ${
                      config.targetElo === tier.elo
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {tier.elo}
                  </button>
                ))}
              </div>
            </div>

            {/* Top Opponent Strip (Captured Pieces + Rating) */}
            <div className="w-full max-w-[556px] flex items-center justify-between px-1 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-200">
                  {playMode === 'bot'
                    ? `Бот ChessPilot (${config.targetElo} Эло)`
                    : orientation === 'w'
                    ? 'Чёрные'
                    : 'Белые'}
                </span>
                <div className="flex items-center -space-x-1">
                  {(orientation === 'w' ? material.capturedByBlack : material.capturedByWhite).map(
                    (pt, idx) => (
                      <span key={idx} className="w-4 h-4 inline-flex items-center justify-center">
                        <ChessPiece type={pt} color={orientation === 'w' ? 'w' : 'b'} className="w-4 h-4" />
                      </span>
                    )
                  )}
                </div>
              </div>
              {((orientation === 'w' && material.whiteAdvantage < 0) ||
                (orientation === 'b' && material.whiteAdvantage > 0)) && (
                <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                  +{Math.abs(material.whiteAdvantage)}
                </span>
              )}
            </div>

            {/* Chessboard with Eval Bar & SVG Arrows */}
            <div className="w-full max-w-[556px]">
              <InteractiveBoard
                fen={fen}
                orientation={orientation}
                theme={platformTheme}
                arrows={arrows}
                lastMove={lastMove}
                interactive={!isGameOver && !botThinking}
                allowedColor={playMode === 'bot' ? playerColor : 'both'}
                evalCp={analysis?.evalCp ?? 0}
                mateIn={analysis?.mateIn ?? null}
                showEvalBar={config.enabled}
                onMove={handleUserMove}
              />
            </div>

            {/* Bottom Player Strip (Captured Pieces + Advantage) */}
            <div className="w-full max-w-[556px] flex items-center justify-between px-1 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-200">
                  {playMode === 'bot'
                    ? `Вы (${orientation === 'w' ? 'Белые' : 'Чёрные'})`
                    : orientation === 'w'
                    ? 'Белые'
                    : 'Чёрные'}
                </span>
                <div className="flex items-center -space-x-1">
                  {(orientation === 'w' ? material.capturedByWhite : material.capturedByBlack).map(
                    (pt, idx) => (
                      <span key={idx} className="w-4 h-4 inline-flex items-center justify-center">
                        <ChessPiece type={pt} color={orientation === 'w' ? 'b' : 'w'} className="w-4 h-4" />
                      </span>
                    )
                  )}
                </div>
              </div>
              {((orientation === 'w' && material.whiteAdvantage > 0) ||
                (orientation === 'b' && material.whiteAdvantage < 0)) && (
                <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                  +{Math.abs(material.whiteAdvantage)}
                </span>
              )}
            </div>

            {/* Board Utility Controls */}
            <div className="w-full max-w-[556px] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={sanHistory.length === 0}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#131C2E] border border-slate-800 hover:border-slate-600 disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Отменить</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#131C2E] border border-slate-800 hover:border-slate-600 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Перевернуть</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleReset()}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#131C2E] border border-slate-800 hover:border-slate-600 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Сбросить</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeConfig({ ...config, soundEnabled: !config.soundEnabled })
                  }
                  aria-label="Звук ходов"
                  className="p-2 rounded-lg bg-[#131C2E] border border-slate-800 hover:border-slate-600 text-slate-300 transition-colors"
                >
                  {config.soundEnabled ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-500" />
                  )}
                </button>
              </div>

              {sanHistory.length >= 2 && (
                <button
                  type="button"
                  onClick={() => onSendGameToReview(sanHistory)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Разобрать партию</span>
                </button>
              )}
            </div>
          </div>

          {/* Right: ChessNavio-style Floating Extension Coach Panel */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            <div className="rounded-xl bg-[#131C2E] border border-slate-800 p-5">
              <div className="pb-3.5 mb-4 border-b border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-base font-bold text-white">
                      Подсказка ассистента
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                      {config.enabled && analysis
                        ? `Локальный расчёт · Глубина ${analysis.depth} · ${analysis.nodesEvaluated.toLocaleString('ru-RU')} узлов`
                        : 'Расширение приостановлено в окне настроек'}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-lg font-bold tabular-nums ${
                      bestCandidate?.isBrilliant ? 'text-cyan-300' : 'text-emerald-400'
                    }`}
                  >
                    {config.enabled && analysis
                      ? formatEval(analysis.evalCp, analysis.mateIn)
                      : '—'}
                  </span>
                </div>

                {/* Live Animated Positional Advantage Bar */}
                {config.enabled && analysis && (
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden flex">
                    <div
                      className={`h-full transition-all duration-300 ease-out ${
                        bestCandidate?.isBrilliant
                          ? 'bg-gradient-to-r from-cyan-500 to-cyan-300'
                          : 'bg-gradient-to-r from-emerald-500 to-emerald-300'
                      }`}
                      style={{
                        width: `${
                          analysis.mateIn !== null
                            ? analysis.mateIn > 0
                              ? 96
                              : 4
                            : Math.round(
                                Math.max(
                                  4,
                                  Math.min(96, (1 / (1 + Math.exp(-0.42 * (analysis.evalCp / 100)))) * 100)
                                )
                              )
                        }%`,
                      }}
                    />
                  </div>
                )}
              </div>

              {!config.enabled ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm text-slate-400">
                    Помощник отключён. Включите расширение, чтобы видеть стрелки и идеи ходов.
                  </p>
                  <button
                    type="button"
                    onClick={() => onChangeConfig({ ...config, enabled: true })}
                    className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:bg-emerald-400 transition-colors"
                  >
                    Включить подсказки
                  </button>
                </div>
              ) : waitingForOpponent ? (
                <div className="py-7 text-center space-y-3">
                  <div className="font-mono text-sm font-semibold text-slate-200">
                    Ход соперника ({config.targetElo} Эло)…
                  </div>
                  <div className="max-w-[200px] mx-auto h-1 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full w-1/2 rounded-full bg-emerald-500/70 animate-pulse" />
                  </div>
                  <p className="text-xs text-slate-400">
                    Подсказка и стрелки появятся автоматически в ваш ход.
                  </p>
                </div>
              ) : bestCandidate ? (
                <div className="space-y-4">
                  {/* Primary Best Move Box */}
                  <div
                    className={`rounded-lg p-4 border transition-all duration-300 ${
                      bestCandidate.isBrilliant
                        ? 'bg-gradient-to-br from-cyan-950/60 via-[#0B111E] to-[#0B111E] border-cyan-400/55 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
                        : 'bg-[#0B111E] border-emerald-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 mb-2">
                      <div>
                        <div
                          className={`text-xs font-medium ${
                            bestCandidate.isBrilliant ? 'text-cyan-300' : 'text-slate-400'
                          }`}
                        >
                          {bestCandidate.isBrilliant
                            ? config.autoMove
                              ? `!! Бриллиантовый ход · Автоход через ${(config.autoMoveDelayMs / 1000).toFixed(1)} с`
                              : '!! Бриллиантовый ход'
                            : config.autoMove
                            ? `Сильнейший ход · Автоход через ${(config.autoMoveDelayMs / 1000).toFixed(1)} с`
                            : 'Сильнейший ход'}
                        </div>
                        <div
                          className={`font-mono text-2xl font-bold tabular-nums ${
                            bestCandidate.isBrilliant ? 'text-cyan-300' : 'text-emerald-400'
                          }`}
                        >
                          {bestCandidate.san}
                          {bestCandidate.isBrilliant ? ' !!' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyCandidate(bestCandidate)}
                        disabled={isGameOver || botThinking}
                        className={`px-3.5 py-2 rounded-lg disabled:opacity-40 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          bestCandidate.isBrilliant
                            ? 'bg-cyan-400 hover:bg-cyan-300'
                            : 'bg-emerald-500 hover:bg-emerald-400'
                        }`}
                      >
                        Сделать ход
                      </button>
                    </div>

                    {config.autoMove && !isGameOver && (
                      <div className="w-full h-1 rounded-full bg-slate-800 overflow-hidden mb-2.5">
                        <div
                          key={`cd-${fen}-${bestCandidate.san}-${config.autoMoveDelayMs}`}
                          className={`h-full cp-auto-countdown ${
                            bestCandidate.isBrilliant ? 'bg-cyan-400' : 'bg-emerald-400'
                          }`}
                          style={{ ['--cp-delay' as string]: `${config.autoMoveDelayMs}ms` }}
                        />
                      </div>
                    )}

                    {config.autoExplain && (
                      <p className="text-sm text-slate-200 leading-relaxed">
                        {bestCandidate.explanation}
                      </p>
                    )}

                    <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 font-mono">
                      <span>Вариант: {bestCandidate.pvLine.join(' ')}</span>
                      <span className="tabular-nums">
                        {bestCandidate.from} → {bestCandidate.to}
                      </span>
                    </div>
                  </div>

                  {/* Alternative Lines */}
                  {analysis && analysis.candidates.length > 1 && (
                    <div>
                      <div className="text-xs font-medium text-slate-400 mb-2">
                        Альтернативные продолжения
                      </div>
                      <div className="divide-y divide-slate-800/70 border border-slate-800 rounded-lg bg-[#0B111E] overflow-hidden">
                        {analysis.candidates.slice(1).map((cand, idx) => {
                          const candIndex = idx + 1;
                          return (
                            <div
                              key={`${cand.san}-${cand.from}`}
                              onMouseEnter={() => setHoveredCandidateIdx(candIndex)}
                              onMouseLeave={() => setHoveredCandidateIdx(null)}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-800/40 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2.5">
                                  <span className="font-mono text-sm font-semibold text-amber-400">
                                    {cand.san}
                                  </span>
                                  <span className="text-xs text-slate-400 truncate">
                                    {cand.explanation}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="font-mono text-xs tabular-nums text-slate-300">
                                  {formatEval(cand.evalCp, cand.mateIn)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleApplyCandidate(cand)}
                                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
                                >
                                  Ход
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Save Position to Mistakes Trainer */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleSaveCurrentMistake}
                      className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0B111E] border border-slate-800 hover:border-emerald-500/50 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
                    >
                      {savedNotice ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Добавлено в тренажёр</span>
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Сохранить позицию в «Мои ошибки»</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-400 py-4">
                  Партия завершена. Сбросьте доску или перейдите к разбору партии.
                </p>
              )}
            </div>

            {/* Quick Position Presets & Move List */}
            <div className="rounded-xl bg-[#131C2E] border border-slate-800 p-5 space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-300 mb-2.5">
                  Тестовые позиции для проверки стрелок
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {TACTICAL_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleReset(preset.fen)}
                      className="text-left px-3 py-2 rounded-lg bg-[#0B111E] border border-slate-800 hover:border-slate-600 text-xs text-slate-300 hover:text-white transition-colors truncate"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold text-slate-300">Запись партии</h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {sanHistory.length} полуходов
                  </span>
                </div>
                {sanHistory.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Сделайте первый ход на доске или примените подсказку.
                  </p>
                ) : (
                  <div className="max-h-28 overflow-y-auto bg-[#0B111E] border border-slate-800 rounded-lg p-2.5 font-mono text-xs text-slate-300 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                    {Array.from({ length: Math.ceil(sanHistory.length / 2) }).map((_, i) => (
                      <span key={i} className="whitespace-nowrap">
                        <span className="text-slate-500 mr-1">{i + 1}.</span>
                        <span className="text-slate-100 mr-1.5">{sanHistory[i * 2]}</span>
                        {sanHistory[i * 2 + 1] && (
                          <span className="text-slate-300">{sanHistory[i * 2 + 1]}</span>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { Chess, PieceSymbol, Square } from 'chess.js';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Play,
  Trash2,
} from 'lucide-react';
import { InteractiveBoard, BoardArrow } from './InteractiveBoard';
import {
  analyzeGameHistory,
  formatEval,
  GameReviewResult,
  MoveClassification,
  ReviewedMove,
  SAMPLE_GAMES,
} from '../engine/chessEngine';
import { SavedMistakeItem } from './SimulatorWorkspace';
import { playChessSound } from '../engine/soundEffects';

interface ReviewAndTrainerProps {
  initialSanMoves: string[] | null;
  savedMistakes: SavedMistakeItem[];
  onDeleteMistake: (id: string) => void;
  soundEnabled: boolean;
}

const CLASSIFICATION_STYLE: Record<MoveClassification, { text: string; bg: string }> = {
  Лучший: { text: 'text-emerald-400', bg: 'bg-emerald-500/15' },
  Хороший: { text: 'text-sky-400', bg: 'bg-sky-500/15' },
  Неточность: { text: 'text-amber-400', bg: 'bg-amber-500/15' },
  Ошибка: { text: 'text-orange-400', bg: 'bg-orange-500/15' },
  Зевок: { text: 'text-rose-400', bg: 'bg-rose-500/15' },
};

export const ReviewAndTrainer: React.FC<ReviewAndTrainerProps> = ({
  initialSanMoves,
  savedMistakes,
  onDeleteMistake,
  soundEnabled,
}) => {
  const [subMode, setSubMode] = useState<'review' | 'trainer'>('review');
  const [activeMoves, setActiveMoves] = useState<string[]>(
    initialSanMoves && initialSanMoves.length >= 2 ? initialSanMoves : SAMPLE_GAMES[0].moves
  );
  const [selectedPly, setSelectedPly] = useState<number>(0);

  // Trainer state
  const [puzzleIdx, setPuzzleIdx] = useState<number>(0);
  const [puzzleStatus, setPuzzleStatus] = useState<'solving' | 'solved' | 'wrong'>('solving');
  const [showHint, setShowHint] = useState<boolean>(false);

  useEffect(() => {
    if (initialSanMoves && initialSanMoves.length >= 2) {
      setActiveMoves(initialSanMoves);
      setSelectedPly(0);
    }
  }, [initialSanMoves]);

  const review: GameReviewResult = useMemo(() => {
    return analyzeGameHistory(activeMoves);
  }, [activeMoves]);

  // Combine mistakes from reviewed game + manually saved mistakes
  const puzzlePool = useMemo(() => {
    const fromReview = review.mistakes.map((m) => ({
      id: `rev-${m.ply}-${m.san}`,
      fen: m.fenBefore,
      bestMoveSan: m.bestMoveSan,
      bestFrom: m.bestMoveFrom,
      bestTo: m.bestMoveTo,
      explanation: m.explanation,
      sourceLabel: `Ход ${m.moveNumber} (${m.color === 'w' ? 'Белые' : 'Чёрные'}) · Вместо ${m.san}`,
      isSaved: false,
    }));

    const fromSaved = savedMistakes.map((s) => ({
      id: s.id,
      fen: s.fen,
      bestMoveSan: s.bestMoveSan,
      bestFrom: s.bestFrom,
      bestTo: s.bestTo,
      explanation: s.explanation,
      sourceLabel: 'Сохранено из симулятора',
      isSaved: true,
    }));

    return [...fromSaved, ...fromReview];
  }, [review.mistakes, savedMistakes]);

  const currentMove: ReviewedMove | null = review.moves[selectedPly] ?? null;
  const reviewFen = currentMove ? currentMove.fenAfter : new Chess().fen();
  const reviewArrows: BoardArrow[] = useMemo(() => {
    if (!currentMove) return [];
    const list: BoardArrow[] = [];
    if (currentMove.bestMoveSan !== currentMove.san) {
      list.push({
        from: currentMove.bestMoveFrom,
        to: currentMove.bestMoveTo,
        color: 'emerald',
        opacity: 0.9,
      });
      list.push({
        from: currentMove.from,
        to: currentMove.to,
        color: 'crimson',
        opacity: 0.72,
      });
    } else {
      list.push({
        from: currentMove.from,
        to: currentMove.to,
        color: 'emerald',
        opacity: 0.85,
      });
    }
    return list;
  }, [currentMove]);

  const activePuzzle = puzzlePool[puzzleIdx] ?? null;

  useEffect(() => {
    setPuzzleStatus('solving');
    setShowHint(false);
  }, [puzzleIdx, puzzlePool.length]);

  const handleTrainerMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (!activePuzzle || puzzleStatus === 'solved') return false;
    const game = new Chess(activePuzzle.fen);
    try {
      const played = game.move({ from, to, promotion: promotion || 'q' });
      if (!played) return false;
      if (
        played.san === activePuzzle.bestMoveSan ||
        (played.from === activePuzzle.bestFrom && played.to === activePuzzle.bestTo)
      ) {
        setPuzzleStatus('solved');
        playChessSound('success', soundEnabled);
      } else {
        setPuzzleStatus('wrong');
        playChessSound('error', soundEnabled);
      }
      return true;
    } catch {
      return false;
    }
  };

  // Build SVG evaluation chart path
  const chartPoints = useMemo(() => {
    if (review.moves.length === 0) return '';
    const w = 600;
    const h = 110;
    const step = w / Math.max(1, review.moves.length - 1);
    return review.moves
      .map((m, idx) => {
        const clamped = Math.max(-600, Math.min(600, m.evalAfter));
        const y = h / 2 - (clamped / 600) * (h / 2 - 8);
        return `${(idx * step).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [review.moves]);

  return (
    <section className="space-y-6">
      {/* Sub-navigation Switcher + Sample Game Loader */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#131C2E] border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubMode('review')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'review' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Разбор партии
          </button>
          <button
            type="button"
            onClick={() => setSubMode('trainer')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subMode === 'trainer' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            Тренажёр «Мои ошибки» ({puzzlePool.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Примеры партий:</span>
          {SAMPLE_GAMES.map((sg) => (
            <button
              key={sg.id}
              type="button"
              onClick={() => {
                setActiveMoves(sg.moves);
                setSelectedPly(0);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#131C2E] border border-slate-800 hover:border-slate-600 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              {sg.title.split(':')[0]}
            </button>
          ))}
        </div>
      </div>

      {subMode === 'review' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Review Board */}
          <div className="lg:col-span-6 space-y-4">
            <InteractiveBoard
              fen={reviewFen}
              arrows={reviewArrows}
              lastMove={currentMove ? { from: currentMove.from, to: currentMove.to } : null}
              interactive={false}
              evalCp={currentMove ? currentMove.evalAfter : 0}
              showEvalBar
            />

            {/* Step Controls */}
            <div className="flex items-center justify-between max-w-[556px] bg-[#131C2E] border border-slate-800 rounded-lg px-4 py-2.5">
              <button
                type="button"
                onClick={() => setSelectedPly((p) => Math.max(0, p - 1))}
                disabled={selectedPly === 0}
                className="flex items-center gap-1 text-xs font-medium text-slate-200 disabled:opacity-35 hover:text-emerald-400 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Назад</span>
              </button>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                Ход {selectedPly + 1} из {review.moves.length}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedPly((p) => Math.min(review.moves.length - 1, p + 1))
                }
                disabled={selectedPly >= review.moves.length - 1}
                className="flex items-center gap-1 text-xs font-medium text-slate-200 disabled:opacity-35 hover:text-emerald-400 transition-colors"
              >
                <span>Вперёд</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right: Accuracy Summary, Eval Chart & Move List */}
          <div className="lg:col-span-6 space-y-5">
            {/* Accuracy & Summary Grid */}
            <div className="rounded-xl bg-[#131C2E] border border-slate-800 p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-3.5">
                  <div className="text-xs text-slate-400">Точность белых</div>
                  <div className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
                    {review.whiteAccuracy}%
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    Ошибок: {review.counts.w['Ошибка']} · Зевков: {review.counts.w['Зевок']}
                  </div>
                </div>
                <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-3.5">
                  <div className="text-xs text-slate-400">Точность чёрных</div>
                  <div className="font-mono text-2xl font-bold text-white tabular-nums mt-1">
                    {review.blackAccuracy}%
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    Ошибок: {review.counts.b['Ошибка']} · Зевков: {review.counts.b['Зевок']}
                  </div>
                </div>
              </div>

              {/* SVG Evaluation Advantage Chart */}
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>График преимущества по ходам</span>
                  <span className="font-mono tabular-nums">
                    Оценка: {currentMove ? formatEval(currentMove.evalAfter, null) : '0.0'}
                  </span>
                </div>
                <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-2">
                  <svg viewBox="0 0 600 110" className="w-full h-24 overflow-visible">
                    <line
                      x1="0"
                      y1="55"
                      x2="600"
                      y2="55"
                      stroke="rgba(148,163,184,0.22)"
                      strokeDasharray="4 4"
                    />
                    {chartPoints && (
                      <polyline
                        fill="none"
                        stroke="#10B981"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                        points={chartPoints}
                      />
                    )}
                    {review.moves.map((m, idx) => {
                      const x =
                        (idx / Math.max(1, review.moves.length - 1)) * 600;
                      const clamped = Math.max(-600, Math.min(600, m.evalAfter));
                      const y = 55 - (clamped / 600) * 47;
                      const isActive = idx === selectedPly;
                      const dotColor =
                        m.classification === 'Зевок'
                          ? '#EF4444'
                          : m.classification === 'Ошибка'
                          ? '#F59E0B'
                          : '#10B981';
                      return (
                        <circle
                          key={m.ply}
                          cx={x}
                          cy={y}
                          r={isActive ? 5.5 : 3.2}
                          fill={dotColor}
                          className="cursor-pointer"
                          onClick={() => setSelectedPly(idx)}
                        />
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Current Move Diagnosis */}
              {currentMove && (
                <div className="bg-[#0B111E] border border-slate-800 rounded-lg p-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-base font-bold text-white">
                        {currentMove.moveNumber}.
                        {currentMove.color === 'b' ? '..' : ''} {currentMove.san}
                      </span>
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded ${
                          CLASSIFICATION_STYLE[currentMove.classification].bg
                        } ${CLASSIFICATION_STYLE[currentMove.classification].text}`}
                      >
                        {currentMove.classification}
                      </span>
                    </div>
                    {currentMove.cpLoss > 0 && (
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        Потеря: -{(currentMove.cpLoss / 100).toFixed(2)}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {currentMove.explanation}
                  </p>
                </div>
              )}
            </div>

            {/* Move Table */}
            <div className="rounded-xl bg-[#131C2E] border border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-300">Список ходов</h3>
                {review.mistakes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSubMode('trainer')}
                    className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Отработать ошибки ({review.mistakes.length})</span>
                  </button>
                )}
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/60">
                {review.moves.map((m, idx) => (
                  <button
                    key={m.ply}
                    type="button"
                    onClick={() => setSelectedPly(idx)}
                    className={`w-full flex items-center justify-between px-4 py-2 text-xs text-left transition-colors ${
                      idx === selectedPly ? 'bg-slate-800/80' : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span className="text-slate-500 w-7">
                        {m.moveNumber}
                        {m.color === 'b' ? '..' : '.'}
                      </span>
                      <span className="text-white font-semibold w-14">{m.san}</span>
                      <span className={CLASSIFICATION_STYLE[m.classification].text}>
                        {m.classification}
                      </span>
                    </div>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {formatEval(m.evalAfter, null)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Interactive Mistakes Trainer */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {activePuzzle ? (
            <>
              <div className="lg:col-span-6">
                <InteractiveBoard
                  fen={activePuzzle.fen}
                  orientation={new Chess(activePuzzle.fen).turn()}
                  interactive={puzzleStatus !== 'solved'}
                  allowedColor={new Chess(activePuzzle.fen).turn()}
                  showEvalBar={false}
                  highlightedSquare={showHint ? activePuzzle.bestFrom : null}
                  arrows={
                    puzzleStatus === 'solved'
                      ? [
                          {
                            from: activePuzzle.bestFrom,
                            to: activePuzzle.bestTo,
                            color: 'emerald',
                            opacity: 0.9,
                          },
                        ]
                      : []
                  }
                  onMove={handleTrainerMove}
                />
              </div>

              <div className="lg:col-span-6 space-y-5">
                <div className="rounded-xl bg-[#131C2E] border border-slate-800 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-400">
                        Задача {puzzleIdx + 1} из {puzzlePool.length} · {activePuzzle.sourceLabel}
                      </div>
                      <h3 className="font-display text-lg font-bold text-white mt-1">
                        Найдите сильнейший ход за{' '}
                        {new Chess(activePuzzle.fen).turn() === 'w' ? 'белых' : 'чёрных'}
                      </h3>
                    </div>
                    {activePuzzle.isSaved && (
                      <button
                        type="button"
                        onClick={() => onDeleteMistake(activePuzzle.id)}
                        aria-label="Удалить задачу"
                        className="p-2 rounded-lg bg-[#0B111E] border border-slate-800 hover:border-rose-500/50 text-slate-400 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {puzzleStatus === 'solving' && (
                    <p className="text-sm text-slate-300">
                      Сделайте лучший ход прямо на доске. Попробуйте найти идею без подсказки.
                    </p>
                  )}

                  {puzzleStatus === 'wrong' && (
                    <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        Неточный ход — это не лучшее продолжение. Попробуйте другой вариант или
                        используйте подсказку.
                      </div>
                    </div>
                  )}

                  {puzzleStatus === 'solved' && (
                    <div className="space-y-2 p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/35">
                      <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Отлично! Лучший ход: {activePuzzle.bestMoveSan}</span>
                      </div>
                      <p className="text-sm text-slate-200">{activePuzzle.explanation}</p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowHint(true)}
                        disabled={puzzleStatus === 'solved'}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B111E] border border-slate-800 hover:border-slate-600 disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors"
                      >
                        <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                        <span>Подсказать фигуру</span>
                      </button>
                      {puzzleStatus === 'wrong' && (
                        <button
                          type="button"
                          onClick={() => setPuzzleStatus('solving')}
                          className="px-3.5 py-2 rounded-lg bg-slate-800 text-xs font-medium text-white hover:bg-slate-700 transition-colors"
                        >
                          Сбросить попытку
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPuzzleIdx((i) => Math.max(0, i - 1))}
                        disabled={puzzleIdx === 0}
                        className="px-3 py-2 rounded-lg bg-[#0B111E] border border-slate-800 disabled:opacity-40 text-xs font-medium text-slate-300"
                      >
                        Предыдущая
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPuzzleIdx((i) => Math.min(puzzlePool.length - 1, i + 1))
                        }
                        disabled={puzzleIdx >= puzzlePool.length - 1}
                        className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-xs font-semibold transition-colors"
                      >
                        Следующая задача
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="lg:col-span-12 rounded-xl bg-[#131C2E] border border-slate-800 p-10 text-center space-y-3">
              <p className="text-sm text-slate-300">
                В текущей партии не обнаружено серьёзных ошибок, и в тренажёре пока нет сохранённых
                позиций.
              </p>
              <button
                type="button"
                onClick={() => setSubMode('review')}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold"
              >
                Вернуться к разбору
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

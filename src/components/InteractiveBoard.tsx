import React, { useMemo, useState } from 'react';
import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import { ChessPiece } from './ChessPiece';
import { formatEval } from '../engine/chessEngine';

export interface BoardArrow {
  from: Square;
  to: Square;
  color: 'emerald' | 'amber' | 'slate' | 'crimson' | 'diamond';
  opacity?: number;
  brilliant?: boolean;
}

export type BoardTheme = 'lichess' | 'chesscom' | 'slate';

interface InteractiveBoardProps {
  fen: string;
  orientation?: Color;
  theme?: BoardTheme;
  arrows?: BoardArrow[];
  lastMove?: { from: Square; to: Square } | null;
  interactive?: boolean;
  allowedColor?: Color | 'both';
  evalCp?: number;
  mateIn?: number | null;
  showEvalBar?: boolean;
  onMove?: (from: Square, to: Square, promotion?: PieceSymbol) => boolean | void;
  highlightedSquare?: Square | null;
}

const THEME_COLORS: Record<BoardTheme, { light: string; dark: string; coordLight: string; coordDark: string }> = {
  lichess: {
    light: '#F0D9B5',
    dark: '#B58863',
    coordLight: '#9A6F4D',
    coordDark: '#F0D9B5',
  },
  chesscom: {
    light: '#EEEED2',
    dark: '#769656',
    coordLight: '#5C7A40',
    coordDark: '#EEEED2',
  },
  slate: {
    light: '#CBD5E1',
    dark: '#475569',
    coordLight: '#334155',
    coordDark: '#E2E8F0',
  },
};

const ARROW_THEMES: Record<
  BoardArrow['color'],
  { start: string; mid: string; end: string; rim: string; glow: string }
> = {
  emerald: {
    start: '#047857',
    mid: '#10B981',
    end: '#6EE7B7',
    rim: '#022C22',
    glow: 'rgba(16, 185, 129, 0.55)',
  },
  diamond: {
    start: '#0369A1',
    mid: '#06B6D4',
    end: '#A5F3FC',
    rim: '#083344',
    glow: 'rgba(34, 211, 238, 0.65)',
  },
  amber: {
    start: '#B45309',
    mid: '#F59E0B',
    end: '#FDE68A',
    rim: '#451A03',
    glow: 'rgba(245, 158, 11, 0.45)',
  },
  slate: {
    start: '#475569',
    mid: '#94A3B8',
    end: '#E2E8F0',
    rim: '#0F172A',
    glow: 'rgba(148, 163, 184, 0.35)',
  },
  crimson: {
    start: '#B91C1C',
    mid: '#EF4444',
    end: '#FCA5A5',
    rim: '#450A0A',
    glow: 'rgba(239, 68, 68, 0.5)',
  },
};

function squareToCoords(sq: Square, orientation: Color): { x: number; y: number } {
  const file = sq.charCodeAt(0) - 97; // 0..7
  const rank = parseInt(sq[1], 10) - 1; // 0..7
  const col = orientation === 'w' ? file : 7 - file;
  const row = orientation === 'w' ? 7 - rank : rank;
  return {
    x: col * 100 + 50,
    y: row * 100 + 50,
  };
}

export const InteractiveBoard: React.FC<InteractiveBoardProps> = ({
  fen,
  orientation = 'w',
  theme = 'lichess',
  arrows = [],
  lastMove = null,
  interactive = true,
  allowedColor = 'both',
  evalCp = 0,
  mateIn = null,
  showEvalBar = true,
  onMove,
  highlightedSquare = null,
}) => {
  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square; color: Color } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const board = chess.board();
  const turn = chess.turn();
  const inCheck = chess.inCheck();

  const legalTargets = useMemo(() => {
    if (!selectedSq || !interactive) return new Map<Square, boolean>();
    const moves = chess.moves({ square: selectedSq, verbose: true });
    const map = new Map<Square, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSq, interactive]);

  // Compute eval bar fill percentage (White's share from 4% to 96%)
  const whiteHeightPct = useMemo(() => {
    if (mateIn !== null) {
      return mateIn > 0 ? 96 : 4;
    }
    // Smooth sigmoid mapping centipawns to percentage
    const pawns = evalCp / 100;
    const sigmoid = 1 / (1 + Math.exp(-0.42 * pawns));
    return Math.round(Math.max(4, Math.min(96, sigmoid * 100)));
  }, [evalCp, mateIn]);

  const files = orientation === 'w' ? ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] : ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'];
  const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];

  const handleSquareClick = (sq: Square) => {
    if (!interactive || !onMove) return;
    if (allowedColor !== 'both' && turn !== allowedColor) return;

    // If clicking a legal target from selectedSq
    if (selectedSq && legalTargets.has(sq)) {
      const piece = chess.get(selectedSq);
      const targetRank = sq[1];
      if (piece?.type === 'p' && ((piece.color === 'w' && targetRank === '8') || (piece.color === 'b' && targetRank === '1'))) {
        setPendingPromotion({ from: selectedSq, to: sq, color: piece.color });
        return;
      }
      onMove(selectedSq, sq);
      setSelectedSq(null);
      return;
    }

    const pieceOnSq = chess.get(sq);
    if (pieceOnSq && pieceOnSq.color === turn) {
      if (selectedSq === sq) {
        setSelectedSq(null);
      } else {
        setSelectedSq(sq);
      }
    } else {
      setSelectedSq(null);
    }
  };

  const handlePromote = (piece: PieceSymbol) => {
    if (!pendingPromotion || !onMove) return;
    onMove(pendingPromotion.from, pendingPromotion.to, piece);
    setPendingPromotion(null);
    setSelectedSq(null);
  };

  const themeColors = THEME_COLORS[theme];

  return (
    <div className="flex items-stretch gap-2.5 select-none">
      {showEvalBar && (
        <div
          className="w-7 rounded-md overflow-hidden border border-slate-700/80 bg-slate-900 flex flex-col justify-between relative shrink-0"
          aria-label={`Оценка позиции: ${formatEval(evalCp, mateIn)}`}
        >
          {/* Black background fills top, White bar rises from bottom (or inverted if orientation === 'b') */}
          <div className="absolute inset-0 bg-[#1E293B]" />
          <div
            className="absolute left-0 right-0 bg-slate-100 transition-transform duration-300 ease-out"
            style={{
              height: '100%',
              bottom: orientation === 'w' ? 0 : 'auto',
              top: orientation === 'b' ? 0 : 'auto',
              transformOrigin: orientation === 'w' ? 'bottom' : 'top',
              transform: `scaleY(${whiteHeightPct / 100})`,
            }}
          />
          <span
            className={`relative z-10 text-[10px] font-mono font-semibold tabular-nums text-center py-1.5 leading-none ${
              orientation === 'b' ? 'text-slate-900' : 'text-slate-200'
            }`}
          >
            {evalCp < 0 || (mateIn !== null && mateIn < 0) ? formatEval(evalCp, mateIn) : ''}
          </span>
          <span
            className={`relative z-10 text-[10px] font-mono font-semibold tabular-nums text-center py-1.5 leading-none ${
              orientation === 'w' ? 'text-slate-900' : 'text-slate-200'
            }`}
          >
            {evalCp >= 0 && !(mateIn !== null && mateIn < 0) ? formatEval(evalCp, mateIn) : ''}
          </span>
        </div>
      )}

      {/* 8x8 Board Container */}
      <div className="relative aspect-square w-full max-w-[520px] rounded-md overflow-hidden border border-slate-700/80 shadow-xl">
        <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
          {ranks.map((rank, rIdx) =>
            files.map((file, cIdx) => {
              const sq = `${file}${rank}` as Square;
              const boardRow = 8 - rank;
              const boardCol = file.charCodeAt(0) - 97;
              const piece = board[boardRow]?.[boardCol];
              const isLight = (boardRow + boardCol) % 2 === 0;
              const isSelected = selectedSq === sq;
              const isLastMove = lastMove && (lastMove.from === sq || lastMove.to === sq);
              const isTarget = legalTargets.has(sq);
              const isCaptureTarget = legalTargets.get(sq) === true;
              const isKingInCheck = inCheck && piece?.type === 'k' && piece.color === turn;
              const isHighlighted = highlightedSquare === sq;

              return (
                <button
                  key={sq}
                  type="button"
                  onClick={() => handleSquareClick(sq)}
                  aria-label={`Клетка ${sq}${piece ? `, фигура ${piece.type}` : ''}`}
                  className="relative flex items-center justify-center touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:z-20"
                  style={{
                    backgroundColor: isLight ? themeColors.light : themeColors.dark,
                  }}
                >
                  {/* Last Move Highlight */}
                  {isLastMove && (
                    <span className="absolute inset-0 bg-amber-300/35 pointer-events-none" />
                  )}

                  {/* Selected Square Highlight */}
                  {isSelected && (
                    <span className="absolute inset-0 bg-emerald-400/45 pointer-events-none" />
                  )}

                  {/* Puzzle / External Highlight */}
                  {isHighlighted && (
                    <span className="absolute inset-0 ring-3 ring-inset ring-emerald-400 bg-emerald-400/20 pointer-events-none" />
                  )}

                  {/* King in Check */}
                  {isKingInCheck && (
                    <span
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(239,68,68,0.35) 60%, transparent 100%)',
                      }}
                    />
                  )}

                  {/* Coordinates */}
                  {cIdx === 0 && (
                    <span
                      className="absolute top-0.5 left-1 text-[10px] font-mono font-semibold leading-none pointer-events-none"
                      style={{ color: isLight ? themeColors.coordLight : themeColors.coordDark }}
                    >
                      {rank}
                    </span>
                  )}
                  {rIdx === 7 && (
                    <span
                      className="absolute bottom-0.5 right-1 text-[10px] font-mono font-semibold leading-none pointer-events-none"
                      style={{ color: isLight ? themeColors.coordLight : themeColors.coordDark }}
                    >
                      {file}
                    </span>
                  )}

                  {/* Piece SVG */}
                  {piece && (
                    <span
                      key={lastMove?.to === sq ? `arr-${sq}-${piece.color}-${piece.type}` : `${sq}-${piece.color}-${piece.type}`}
                      className={`w-full h-full flex items-center justify-center ${
                        lastMove?.to === sq ? 'cp-piece-arrive' : ''
                      }`}
                    >
                      <ChessPiece type={piece.type} color={piece.color} />
                    </span>
                  )}

                  {/* Legal Move Indicator */}
                  {isTarget && !isCaptureTarget && (
                    <span className="absolute w-3.5 h-3.5 rounded-full bg-slate-900/28 pointer-events-none" />
                  )}
                  {isTarget && isCaptureTarget && (
                    <span className="absolute inset-1 rounded-full border-[3.5px] border-slate-900/30 pointer-events-none" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Jewel-Crafted SVG Arrow Overlay Layer */}
        {arrows.length > 0 && (
          <svg
            viewBox="0 0 800 800"
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          >
            <defs>
              <filter id="cp-arrow-glow" x="-25%" y="-25%" width="150%" height="150%">
                <feDropShadow dx="0" dy="3" stdDeviation="4.5" floodColor="#000000" floodOpacity="0.45" />
                <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#10B981" floodOpacity="0.28" />
              </filter>
              <filter id="cp-diamond-glow" x="-35%" y="-35%" width="170%" height="170%">
                <feDropShadow dx="0" dy="3" stdDeviation="5" floodColor="#000000" floodOpacity="0.5" />
                <feDropShadow dx="0" dy="0" stdDeviation="8" floodColor="#22D3EE" floodOpacity="0.55" />
              </filter>
            </defs>

            {arrows.map((arrow, idx) => {
              const start = squareToCoords(arrow.from, orientation);
              const end = squareToCoords(arrow.to, orientation);
              const dx = end.x - start.x;
              const dy = end.y - start.y;
              const absDx = Math.abs(dx);
              const absDy = Math.abs(dy);
              if (absDx === 0 && absDy === 0) return null;

              const palette = ARROW_THEMES[arrow.color];
              const gradId = `cp-grad-${idx}-${arrow.from}-${arrow.to}`;
              const isPrimary = idx === 0 || arrow.color === 'diamond';
              const shaftW = isPrimary ? 15 : 10;
              const headLen = isPrimary ? 34 : 26;
              const headW = isPrimary ? 24 : 18;

              // Detect Knight L-move (100x200 or 200x100)
              const isKnight =
                (Math.round(absDx) === 100 && Math.round(absDy) === 200) ||
                (Math.round(absDx) === 200 && Math.round(absDy) === 100);

              let shaftPath = '';
              let ux = 0;
              let uy = 0;
              let tipX = end.x;
              let tipY = end.y;

              if (isKnight) {
                // Long leg first, smooth rounded corner, short leg into arrowhead
                const longX = absDx > absDy;
                const cornerX = longX ? end.x : start.x;
                const cornerY = longX ? start.y : end.y;

                const leg1Len = Math.hypot(cornerX - start.x, cornerY - start.y);
                const u1x = (cornerX - start.x) / leg1Len;
                const u1y = (cornerY - start.y) / leg1Len;

                const leg2Len = Math.hypot(end.x - cornerX, end.y - cornerY);
                ux = (end.x - cornerX) / leg2Len;
                uy = (end.y - cornerY) / leg2Len;

                const startX = start.x + u1x * 14;
                const startY = start.y + u1y * 14;
                const rad = 26;
                const beforeCornerX = cornerX - u1x * rad;
                const beforeCornerY = cornerY - u1y * rad;
                const afterCornerX = cornerX + ux * rad;
                const afterCornerY = cornerY + uy * rad;

                tipX = end.x - ux * 10;
                tipY = end.y - uy * 10;
                const shaftEndX = tipX - ux * (headLen - 5);
                const shaftEndY = tipY - uy * (headLen - 5);

                shaftPath = `M ${startX} ${startY} L ${beforeCornerX} ${beforeCornerY} Q ${cornerX} ${cornerY} ${afterCornerX} ${afterCornerY} L ${shaftEndX} ${shaftEndY}`;
              } else {
                const len = Math.hypot(dx, dy);
                ux = dx / len;
                uy = dy / len;
                const startX = start.x + ux * 16;
                const startY = start.y + uy * 16;
                tipX = end.x - ux * 10;
                tipY = end.y - uy * 10;
                const shaftEndX = tipX - ux * (headLen - 5);
                const shaftEndY = tipY - uy * (headLen - 5);
                shaftPath = `M ${startX} ${startY} L ${shaftEndX} ${shaftEndY}`;
              }

              // Sculpted swept-chevron arrowhead geometry
              const px = -uy;
              const py = ux;
              const neckX = tipX - ux * (headLen - 4);
              const neckY = tipY - uy * (headLen - 4);
              const wingBaseX = tipX - ux * (headLen + 5);
              const wingBaseY = tipY - uy * (headLen + 5);
              const leftWingX = wingBaseX + px * headW;
              const leftWingY = wingBaseY + py * headW;
              const rightWingX = wingBaseX - px * headW;
              const rightWingY = wingBaseY - py * headW;

              const headPoints = `${tipX},${tipY} ${leftWingX},${leftWingY} ${neckX},${neckY} ${rightWingX},${rightWingY}`;

              return (
                <g
                  key={`${arrow.from}-${arrow.to}-${idx}`}
                  opacity={arrow.opacity ?? 0.94}
                  filter={arrow.brilliant ? 'url(#cp-diamond-glow)' : 'url(#cp-arrow-glow)'}
                >
                  <defs>
                    <linearGradient
                      id={gradId}
                      gradientUnits="userSpaceOnUse"
                      x1={start.x}
                      y1={start.y}
                      x2={end.x}
                      y2={end.y}
                    >
                      <stop offset="0%" stopColor={palette.start} />
                      <stop offset="55%" stopColor={palette.mid} />
                      <stop offset="100%" stopColor={palette.end} />
                    </linearGradient>
                  </defs>

                  {/* Origin & Target Rings for Primary / Brilliant Moves */}
                  {isPrimary && (
                    <>
                      <circle
                        cx={start.x}
                        cy={start.y}
                        r="14"
                        fill={palette.mid}
                        fillOpacity="0.22"
                        stroke={palette.end}
                        strokeOpacity="0.65"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx={end.x}
                        cy={end.y}
                        r="38"
                        fill="none"
                        stroke={`url(#${gradId})`}
                        strokeOpacity="0.55"
                        strokeWidth="3.5"
                        strokeDasharray={arrow.brilliant ? '8 5' : undefined}
                        className={arrow.brilliant ? 'cp-diamond-beat' : 'cp-arrow-head-pop'}
                      />
                    </>
                  )}

                  {/* Dark Contrast Outer Casing */}
                  <path
                    d={shaftPath}
                    fill="none"
                    stroke={palette.rim}
                    strokeOpacity="0.58"
                    strokeWidth={shaftW + 6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cp-arrow-shaft-draw"
                  />
                  <polygon
                    points={headPoints}
                    fill={palette.rim}
                    fillOpacity="0.58"
                    stroke={palette.rim}
                    strokeOpacity="0.58"
                    strokeWidth="5"
                    strokeLinejoin="round"
                    className="cp-arrow-head-pop"
                  />

                  {/* Luminous Directional Gradient Body */}
                  <path
                    d={shaftPath}
                    fill="none"
                    stroke={`url(#${gradId})`}
                    strokeWidth={shaftW}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cp-arrow-shaft-draw"
                  />
                  <polygon
                    points={headPoints}
                    fill={`url(#${gradId})`}
                    stroke={`url(#${gradId})`}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    className="cp-arrow-head-pop"
                  />

                  {/* Inner Glass Specular Spine */}
                  <path
                    d={shaftPath}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeOpacity={isPrimary ? '0.45' : '0.28'}
                    strokeWidth={isPrimary ? 3.5 : 2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cp-arrow-shaft-draw"
                  />

                  {/* Brilliant (!!) Diamond Badge at Target Corner */}
                  {arrow.brilliant && (
                    <g transform={`translate(${Math.min(768, end.x + 28)}, ${Math.max(32, end.y - 28)})`}>
                      <g className="cp-diamond-beat">
                        <polygon
                          points="0,-20 20,0 0,20 -20,0"
                          fill="#06B6D4"
                          stroke="#ECFEFF"
                          strokeWidth="2.5"
                        />
                        <text
                          x="0"
                          y="5"
                          textAnchor="middle"
                          fill="#042F2E"
                          fontSize="16"
                          fontWeight="900"
                          fontFamily="ui-monospace, monospace"
                        >
                          !!
                        </text>
                      </g>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {/* Promotion Modal Overlay */}
        {pendingPromotion && (
          <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px] z-30 flex items-center justify-center p-4">
            <div className="bg-[#131C2E] border border-slate-700 rounded-lg p-4 shadow-2xl">
              <p className="text-xs font-medium text-slate-300 mb-3 text-center">
                Выберите фигуру для превращения
              </p>
              <div className="flex items-center gap-2">
                {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePromote(p)}
                    className="w-14 h-14 rounded-md bg-slate-800 hover:bg-emerald-600/20 border border-slate-700 hover:border-emerald-500 flex items-center justify-center transition-colors"
                  >
                    <ChessPiece type={p} color={pendingPromotion.color} className="w-11 h-11" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

import { Chess, Move, PieceSymbol, Color, Square } from 'chess.js';

export interface CandidateMove {
  from: Square;
  to: Square;
  san: string;
  promotion?: PieceSymbol;
  evalCp: number; // White perspective in centipawns
  mateIn: number | null; // Positive = White mates, Negative = Black mates
  explanation: string;
  pvLine: string[];
  isBrilliant: boolean;
}

export interface PositionAnalysis {
  fen: string;
  turn: Color;
  evalCp: number;
  mateIn: number | null;
  candidates: CandidateMove[];
  depth: number;
  nodesEvaluated: number;
}

export type MoveClassification =
  | 'Лучший'
  | 'Хороший'
  | 'Неточность'
  | 'Ошибка'
  | 'Зевок';

export interface ReviewedMove {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  evalBefore: number;
  evalAfter: number;
  bestMoveSan: string;
  bestMoveFrom: Square;
  bestMoveTo: Square;
  cpLoss: number;
  classification: MoveClassification;
  explanation: string;
}

export interface GameReviewResult {
  moves: ReviewedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  mistakes: ReviewedMove[];
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-Square Tables (from White's perspective, rank 8 down to rank 1)
const PAWN_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 27, 27, 10, 5, 5,
  0, 0, 0, 24, 24, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -22, -22, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 8, 12, 12, 8, 0, -10,
  -10, 6, 6, 12, 12, 6, 6, -10,
  -10, 0, 12, 12, 12, 12, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 6, 0, 0, 0, 0, 6, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST = [
  0, 0, 0, 0, 0, 0, 0, 0,
  6, 12, 12, 12, 12, 12, 12, 6,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 6, 6, 0, 0, 0,
];

const QUEEN_PST = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MID_PST = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const PST_MAP: Record<PieceSymbol, number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
  k: KING_MID_PST,
};

const PIECE_NAMES_RU: Record<PieceSymbol, string> = {
  p: 'пешку',
  n: 'коня',
  b: 'слона',
  r: 'ладью',
  q: 'ферзя',
  k: 'короля',
};

const PIECE_NOM_RU: Record<PieceSymbol, string> = {
  p: 'пешка',
  n: 'конь',
  b: 'слон',
  r: 'ладья',
  q: 'ферзь',
  k: 'король',
};

export function evaluateBoard(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99000 : 99000;
  }
  if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) {
    return 0;
  }

  const board = chess.board();
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const pstIndex = sq.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const pieceScore = PIECE_VALUES[sq.type] + PST_MAP[sq.type][pstIndex];
      score += sq.color === 'w' ? pieceScore : -pieceScore;
    }
  }

  // Slight tempo bonus for side to move
  score += chess.turn() === 'w' ? 12 : -12;
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => {
    let scoreA = 0;
    let scoreB = 0;
    if (a.captured) {
      scoreA += 10 * PIECE_VALUES[a.captured] - PIECE_VALUES[a.piece];
    }
    if (b.captured) {
      scoreB += 10 * PIECE_VALUES[b.captured] - PIECE_VALUES[b.piece];
    }
    if (a.promotion) scoreA += PIECE_VALUES[a.promotion];
    if (b.promotion) scoreB += PIECE_VALUES[b.promotion];
    if (a.san.includes('+')) scoreA += 60;
    if (b.san.includes('+')) scoreB += 60;
    if (a.san === 'O-O' || a.san === 'O-O-O') scoreA += 45;
    if (b.san === 'O-O' || b.san === 'O-O-O') scoreB += 45;
    return scoreB - scoreA;
  });
}

function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  maximizing: boolean,
  qDepth: number,
  counter: { nodes: number }
): number {
  counter.nodes++;
  const standPat = evaluateBoard(chess);
  if (qDepth <= 0 || chess.isGameOver()) return standPat;

  if (maximizing) {
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;

    const captures = orderMoves(
      chess.moves({ verbose: true }).filter((m) => m.captured || m.promotion)
    );
    for (const move of captures) {
      chess.move(move);
      const score = quiescence(chess, alpha, beta, false, qDepth - 1, counter);
      chess.undo();
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  } else {
    if (standPat <= alpha) return alpha;
    if (beta > standPat) beta = standPat;

    const captures = orderMoves(
      chess.moves({ verbose: true }).filter((m) => m.captured || m.promotion)
    );
    for (const move of captures) {
      chess.move(move);
      const score = quiescence(chess, alpha, beta, true, qDepth - 1, counter);
      chess.undo();
      if (score <= alpha) return alpha;
      if (score < beta) beta = score;
    }
    return beta;
  }
}

function alphabeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  counter: { nodes: number }
): number {
  counter.nodes++;

  if (chess.isCheckmate()) {
    return maximizing ? -99000 - depth * 100 : 99000 + depth * 100;
  }
  if (chess.isDraw() || chess.isStalemate()) {
    return 0;
  }
  if (depth <= 0) {
    return quiescence(chess, alpha, beta, maximizing, 2, counter);
  }

  const moves = orderMoves(chess.moves({ verbose: true }));
  if (moves.length === 0) return evaluateBoard(chess);

  if (maximizing) {
    let maxEval = -Infinity;
    for (const move of moves) {
      chess.move(move);
      const ev = alphabeta(chess, depth - 1, alpha, beta, false, counter);
      chess.undo();
      if (ev > maxEval) maxEval = ev;
      if (ev > alpha) alpha = ev;
      if (beta <= alpha) break;
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (const move of moves) {
      chess.move(move);
      const ev = alphabeta(chess, depth - 1, alpha, beta, true, counter);
      chess.undo();
      if (ev < minEval) minEval = ev;
      if (ev < beta) beta = ev;
      if (beta <= alpha) break;
    }
    return minEval;
  }
}

function detectForkAfterMove(chess: Chess, toSquare: Square, attackerColor: Color): boolean {
  const enemyColor: Color = attackerColor === 'w' ? 'b' : 'w';
  // Temporarily check which enemy valuable squares are attacked by the moved piece
  const board = chess.board();
  let attackedValuableTargets = 0;

  // Save turn and examine attacks by switching turn if needed via FEN
  const fenParts = chess.fen().split(' ');
  fenParts[1] = attackerColor;
  fenParts[3] = '-';
  try {
    const probe = new Chess(fenParts.join(' '));
    const pseudoMoves = probe.moves({ square: toSquare, verbose: true });
    const seen = new Set<Square>();
    for (const pm of pseudoMoves) {
      if (seen.has(pm.to)) continue;
      seen.add(pm.to);
      const file = pm.to.charCodeAt(0) - 97;
      const rank = 8 - parseInt(pm.to[1], 10);
      const target = board[rank]?.[file];
      if (target && target.color === enemyColor && target.type !== 'p') {
        attackedValuableTargets++;
      }
    }
  } catch {
    return false;
  }

  return attackedValuableTargets >= 2;
}

export function explainMoveInRussian(fenBefore: string, move: Move): string {
  const chess = new Chess(fenBefore);
  chess.move(move);

  if (chess.isCheckmate()) {
    return `Ход ${move.san} ставит немедленный мат и завершает партию победой.`;
  }

  if (move.promotion) {
    return `Превращает пешку в ${PIECE_NAMES_RU[move.promotion]} на ${move.to}, создавая решающий материальный перевес.`;
  }

  const isFork = detectForkAfterMove(chess, move.to, move.color);
  if (chess.inCheck() && isFork) {
    return `Объявляет шах и одновременно создаёт вилку, выигрывая материал на следующем ходу.`;
  }

  if (isFork) {
    return `Создаёт тактическую вилку: ${PIECE_NOM_RU[move.piece]} с поля ${move.to} одновременно атакует две ценные фигуры.`;
  }

  if (move.san === 'O-O') {
    return `Короткая рокировка уводит короля в безопасное укрытие и подключает ладью к центру.`;
  }
  if (move.san === 'O-O-O') {
    return `Длинная рокировка прячет короля на ферзевый фланг и мгновенно выводит ладью на центральную линию d.`;
  }

  if (move.captured) {
    const capValue = PIECE_VALUES[move.captured];
    const moverValue = PIECE_VALUES[move.piece];
    if (capValue > moverValue) {
      return `Выгодный размен: забирает ${PIECE_NAMES_RU[move.captured]} на ${move.to}, получая чистый материальный перевес.`;
    }
    if (chess.inCheck()) {
      return `Забирает ${PIECE_NAMES_RU[move.captured]} с шахом, не давая сопернику времени на перегруппировку.`;
    }
    return `Ликвидирует активную ${PIECE_NAMES_RU[move.captured]} соперника на ${move.to} и упрощает позицию.`;
  }

  if (chess.inCheck()) {
    return `Объявляет точный шах на ${move.to}, нарушая координацию фигур соперника.`;
  }

  const centralSquares = new Set(['d4', 'e4', 'd5', 'e5']);
  const extendedCenter = new Set(['c4', 'c5', 'f4', 'f5', 'c3', 'd3', 'e3', 'f3', 'c6', 'd6', 'e6', 'f6']);

  if (centralSquares.has(move.to)) {
    return `Занимает ключевое центральное поле ${move.to}, захватывая пространство и открывая линии фигурам.`;
  }

  if (move.piece === 'n' || move.piece === 'b') {
    const homeRank = move.color === 'w' ? '1' : '8';
    if (move.from[1] === homeRank) {
      return `Развивает ${PIECE_NAMES_RU[move.piece]} на активную стоянку ${move.to}, усиливая контроль над центром.`;
    }
    if (extendedCenter.has(move.to)) {
      return `Переводит ${PIECE_NAMES_RU[move.piece]} ближе к центру на ${move.to}, создавая давление на лагерь соперника.`;
    }
  }

  if (move.piece === 'r') {
    return `Активизирует ладью на вертикали ${move.to[0]}, усиливая давление по открытым линиям.`;
  }

  if (move.piece === 'q') {
    return `Перестраивает ферзя на ${move.to}, связывая фланги и поддерживая атакующие угрозы.`;
  }

  if (move.piece === 'p') {
    const rankNum = parseInt(move.to[1], 10);
    if ((move.color === 'w' && rankNum >= 6) || (move.color === 'b' && rankNum <= 3)) {
      return `Продвигает опасную проходную пешку на ${move.to}, сковывая защиту соперника.`;
    }
    return `Укрепляет пешечную цепь ходом на ${move.to} и открывает коридоры для собственных фигур.`;
  }

  return `Улучшает координацию фигур и поддерживает устойчивое равновесие на доске.`;
}

function extractPvLine(fen: string, firstMove: Move, length = 3): string[] {
  const chess = new Chess(fen);
  const line: string[] = [firstMove.san];
  chess.move(firstMove);

  for (let i = 1; i < length; i++) {
    if (chess.isGameOver()) break;
    const moves = orderMoves(chess.moves({ verbose: true }));
    if (moves.length === 0) break;
    const isMax = chess.turn() === 'w';
    let best = moves[0];
    let bestScore = isMax ? -Infinity : Infinity;
    const dummyCounter = { nodes: 0 };

    for (const m of moves.slice(0, 8)) {
      chess.move(m);
      const sc = alphabeta(chess, 1, -Infinity, Infinity, !isMax, dummyCounter);
      chess.undo();
      if ((isMax && sc > bestScore) || (!isMax && sc < bestScore)) {
        bestScore = sc;
        best = m;
      }
    }
    line.push(best.san);
    chess.move(best);
  }

  return line;
}

function isSacrificialOrBrilliant(
  fenBefore: string,
  move: Move,
  evalCp: number,
  mateIn: number | null,
  gapToSecond: number
): { isBrilliant: boolean; reason: string | null } {
  const chess = new Chess(fenBefore);
  const turn = chess.turn();
  const maximizing = turn === 'w';
  const moverEval = maximizing ? evalCp : -evalCp;

  // Must actually be a winning or mating move (not a losing blunder)
  if (mateIn === null && moverEval < 110) {
    return { isBrilliant: false, reason: null };
  }

  chess.move(move);
  const capturedVal = move.captured ? PIECE_VALUES[move.captured] : 0;
  const movedVal = PIECE_VALUES[move.piece];

  // Check if opponent can immediately capture our moved piece on move.to
  const oppMoves = chess.moves({ verbose: true });
  const capturesOnTarget = oppMoves.filter((m) => m.to === move.to && m.captured);
  const isOfferedPiece =
    move.piece !== 'p' &&
    move.piece !== 'k' &&
    capturesOnTarget.length > 0 &&
    movedVal - capturedVal >= 140;

  // Also check if another valuable piece of ours (not just the moved one) was left hanging for tactical gain
  const highCaptureOnOther = oppMoves.some(
    (m) => m.captured && PIECE_VALUES[m.captured] >= 300 && PIECE_VALUES[m.captured] - capturedVal >= 160
  );

  const isSacrifice = isOfferedPiece || highCaptureOnOther;

  if (isSacrifice && mateIn !== null && ((maximizing && mateIn > 0) || (!maximizing && mateIn < 0))) {
    return {
      isBrilliant: true,
      reason: `Бриллиантовая жертва!! Ход ${move.san} отдаёт ${PIECE_NAMES_RU[move.piece]} ради форсированного мата.`,
    };
  }

  if (isSacrifice && moverEval >= 120) {
    return {
      isBrilliant: true,
      reason: `Бриллиантовый ход!! Жертвует материал на ${move.to}, вскрывая решающую тактическую атаку.`,
    };
  }

  // Sole brilliant tactical killer blow (huge gap over 2nd best + check/fork/mate)
  if (
    gapToSecond >= 220 &&
    moverEval >= 180 &&
    (chess.inCheck() || detectForkAfterMove(chess, move.to, turn) || mateIn !== null)
  ) {
    return {
      isBrilliant: true,
      reason: `Бриллиантовый тактический удар!! Единственный ход ${move.san}, создающий неотразимую угрозу.`,
    };
  }

  return { isBrilliant: false, reason: null };
}

export function analyzePosition(
  fen: string,
  depth = 2,
  maxCandidates = 3
): PositionAnalysis {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const maximizing = turn === 'w';
  const counter = { nodes: 0 };

  if (chess.isGameOver()) {
    return {
      fen,
      turn,
      evalCp: evaluateBoard(chess),
      mateIn: chess.isCheckmate() ? 0 : null,
      candidates: [],
      depth,
      nodesEvaluated: 1,
    };
  }

  const legalMoves = orderMoves(chess.moves({ verbose: true }));
  const scored: { move: Move; evalCp: number }[] = [];

  for (const move of legalMoves) {
    chess.move(move);
    const ev = alphabeta(
      chess,
      Math.max(0, depth - 1),
      -1000000,
      1000000,
      !maximizing,
      counter
    );
    chess.undo();
    scored.push({ move, evalCp: ev });
  }

  scored.sort((a, b) => (maximizing ? b.evalCp - a.evalCp : a.evalCp - b.evalCp));

  const top = scored.slice(0, Math.max(maxCandidates, 3));
  const bestEval = top[0]?.evalCp ?? 0;
  const secondEval = top[1]?.evalCp ?? bestEval;

  let bestMateIn: number | null = null;
  if (Math.abs(bestEval) > 90000) {
    const plyDist = Math.max(1, Math.round((99000 + depth * 100 - Math.abs(bestEval)) / 100) + 1);
    const movesToMate = Math.max(1, Math.ceil(plyDist / 2));
    bestMateIn = bestEval > 0 ? movesToMate : -movesToMate;
  }

  const candidates: CandidateMove[] = top.map((item, idx) => {
    let candMate: number | null = null;
    if (Math.abs(item.evalCp) > 90000) {
      const plyDist = Math.max(1, Math.round((99000 + depth * 100 - Math.abs(item.evalCp)) / 100) + 1);
      const movesToMate = Math.max(1, Math.ceil(plyDist / 2));
      candMate = item.evalCp > 0 ? movesToMate : -movesToMate;
    }

    const gap = idx === 0 ? Math.abs(item.evalCp - secondEval) : 0;
    const brilliantCheck = isSacrificialOrBrilliant(
      fen,
      item.move,
      item.evalCp,
      candMate,
      gap
    );

    return {
      from: item.move.from,
      to: item.move.to,
      san: item.move.san,
      promotion: item.move.promotion,
      evalCp: item.evalCp,
      mateIn: candMate,
      explanation: brilliantCheck.reason || explainMoveInRussian(fen, item.move),
      pvLine: extractPvLine(fen, item.move, 3),
      isBrilliant: brilliantCheck.isBrilliant,
    };
  });

  // Prioritize a verified Brilliant move if it's within 40cp of #1 or mating
  candidates.sort((a, b) => {
    if (a.isBrilliant !== b.isBrilliant) {
      const diff = Math.abs(a.evalCp - b.evalCp);
      if (diff <= 40 || (a.mateIn !== null && b.mateIn !== null)) {
        return a.isBrilliant ? -1 : 1;
      }
    }
    return maximizing ? b.evalCp - a.evalCp : a.evalCp - b.evalCp;
  });

  return {
    fen,
    turn,
    evalCp: candidates[0]?.evalCp ?? bestEval,
    mateIn: candidates[0]?.mateIn ?? bestMateIn,
    candidates: candidates.slice(0, maxCandidates),
    depth,
    nodesEvaluated: counter.nodes,
  };
}

export function formatEval(evalCp: number, mateIn: number | null): string {
  if (mateIn !== null) {
    if (mateIn === 0) return 'Мат';
    return mateIn > 0 ? `+M${mateIn}` : `-M${Math.abs(mateIn)}`;
  }
  const pawns = evalCp / 100;
  const clamped = Math.max(-19.9, Math.min(19.9, pawns));
  return `${clamped >= 0 ? '+' : ''}${clamped.toFixed(1)}`;
}

export function classifyCpLoss(cpLoss: number, isBestMove: boolean): MoveClassification {
  if (isBestMove || cpLoss <= 15) return 'Лучший';
  if (cpLoss <= 45) return 'Хороший';
  if (cpLoss <= 110) return 'Неточность';
  if (cpLoss <= 240) return 'Ошибка';
  return 'Зевок';
}

export function analyzeGameHistory(sanMoves: string[]): GameReviewResult {
  const chess = new Chess();
  const reviewed: ReviewedMove[] = [];

  const emptyCounts = (): Record<MoveClassification, number> => ({
    Лучший: 0,
    Хороший: 0,
    Неточность: 0,
    Ошибка: 0,
    Зевок: 0,
  });

  const counts = {
    w: emptyCounts(),
    b: emptyCounts(),
  };

  let whiteLossSum = 0;
  let whiteCount = 0;
  let blackLossSum = 0;
  let blackCount = 0;

  for (let i = 0; i < sanMoves.length; i++) {
    const fenBefore = chess.fen();
    const color = chess.turn();
    const moveNumber = Math.floor(i / 2) + 1;

    // Fast depth-2 analysis for game review responsiveness
    const analysisBefore = analyzePosition(fenBefore, 2, 1);
    const best = analysisBefore.candidates[0];
    const evalBefore = analysisBefore.evalCp;

    const played = chess.move(sanMoves[i]);
    if (!played) break;

    const fenAfter = chess.fen();
    const afterAnalysis = analyzePosition(fenAfter, 1, 1);
    const evalAfter = afterAnalysis.evalCp;

    // Centipawn loss from the mover's perspective
    let rawLoss = color === 'w' ? evalBefore - evalAfter : evalAfter - evalBefore;
    if (best && best.san === played.san) rawLoss = 0;
    const cpLoss = Math.max(0, Math.min(1200, Math.round(rawLoss)));

    const classification = classifyCpLoss(cpLoss, best?.san === played.san);
    counts[color][classification]++;

    if (color === 'w') {
      whiteLossSum += Math.min(400, cpLoss);
      whiteCount++;
    } else {
      blackLossSum += Math.min(400, cpLoss);
      blackCount++;
    }

    const explanation = best
      ? best.san === played.san
        ? best.explanation
        : `Сильнее было ${best.san}: ${best.explanation.charAt(0).toLowerCase()}${best.explanation.slice(1)}`
      : 'Позиция завершена.';

    reviewed.push({
      ply: i + 1,
      moveNumber,
      color,
      san: played.san,
      from: played.from,
      to: played.to,
      fenBefore,
      fenAfter,
      evalBefore,
      evalAfter,
      bestMoveSan: best?.san ?? played.san,
      bestMoveFrom: best?.from ?? played.from,
      bestMoveTo: best?.to ?? played.to,
      cpLoss,
      classification,
      explanation,
    });
  }

  const toAccuracy = (avgLoss: number) =>
    Math.max(35, Math.min(99.5, Math.round((100 - avgLoss * 0.22) * 10) / 10));

  const whiteAccuracy = whiteCount > 0 ? toAccuracy(whiteLossSum / whiteCount) : 100;
  const blackAccuracy = blackCount > 0 ? toAccuracy(blackLossSum / blackCount) : 100;

  const mistakes = reviewed.filter(
    (m) => m.classification === 'Ошибка' || m.classification === 'Зевок' || m.classification === 'Неточность'
  );

  return {
    moves: reviewed,
    whiteAccuracy,
    blackAccuracy,
    counts,
    mistakes,
  };
}

export interface SampleGame {
  id: string;
  title: string;
  subtitle: string;
  moves: string[];
}

export const SAMPLE_GAMES: SampleGame[] = [
  {
    id: 'italian-blunder',
    title: 'Итальянская партия: зевок вилки на f2',
    subtitle: '10 ходов · Классическая тактическая ошибка белых в дебюте',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5', 'Nxf7', 'Qxg2'],
  },
  {
    id: 'legal-trap',
    title: 'Дебютная ловушка и жертва ферзя',
    subtitle: '12 ходов · Наказание за жадный выпад слона и незащищённый центр',
    moves: ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6', 'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7'],
  },
  {
    id: 'sicilian-tactic',
    title: 'Сицилианская защита: просчёт на d5',
    subtitle: '10 ходов · Потеря темпа и удар по пункту f7',
    moves: ['e4', 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'e5', 'Nb5', 'a6'],
  },
];

export interface EloTier {
  elo: number;
  label: string;
  depth: number;
  noiseCp: number;
  candidatePool: number;
  thinkMs: number;
}

export const ELO_TIERS: EloTier[] = [
  { elo: 800, label: 'Новичок', depth: 1, noiseCp: 170, candidatePool: 6, thinkMs: 420 },
  { elo: 1200, label: 'Любитель', depth: 1, noiseCp: 85, candidatePool: 4, thinkMs: 500 },
  { elo: 1600, label: 'Клубный', depth: 2, noiseCp: 38, candidatePool: 3, thinkMs: 600 },
  { elo: 2000, label: 'КМС', depth: 3, noiseCp: 12, candidatePool: 2, thinkMs: 700 },
  { elo: 2400, label: 'Гроссмейстер', depth: 3, noiseCp: 0, candidatePool: 1, thinkMs: 820 },
];

export function getEloTier(elo: number): EloTier {
  let closest = ELO_TIERS[2];
  let bestDiff = Infinity;
  for (const t of ELO_TIERS) {
    const diff = Math.abs(t.elo - elo);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = t;
    }
  }
  return closest;
}

export function chooseMoveForElo(fen: string, elo: number): CandidateMove | null {
  const tier = getEloTier(elo);
  const analysis = analyzePosition(fen, tier.depth, tier.candidatePool);
  if (analysis.candidates.length === 0) return null;

  // Always take forced mate-in-1 at 1200+ Elo
  const best = analysis.candidates[0];
  if (elo >= 1200 && best.mateIn !== null && Math.abs(best.mateIn) === 1) {
    return best;
  }

  if (tier.noiseCp === 0 || analysis.candidates.length === 1) {
    return best;
  }

  const maximizing = analysis.turn === 'w';
  let chosen = best;
  let bestNoisyScore = maximizing ? -Infinity : Infinity;

  for (const cand of analysis.candidates) {
    // Never intentionally blunder a forced mate if Elo >= 1600
    if (elo >= 1600 && cand.mateIn !== null && ((maximizing && cand.mateIn < 0) || (!maximizing && cand.mateIn > 0))) {
      continue;
    }
    const jitter = (Math.random() * 2 - 1) * tier.noiseCp;
    const noisyEval = cand.evalCp + jitter;
    if ((maximizing && noisyEval > bestNoisyScore) || (!maximizing && noisyEval < bestNoisyScore)) {
      bestNoisyScore = noisyEval;
      chosen = cand;
    }
  }

  return chosen;
}

export interface MaterialSummary {
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  whiteAdvantage: number; // positive = white up pawns, negative = black up pawns
}

export function getCapturedAndMaterial(fen: string): MaterialSummary {
  const chess = new Chess(fen);
  const board = chess.board();

  const startCounts: Record<PieceSymbol, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
  const currentW: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  const currentB: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      if (sq.color === 'w') currentW[sq.type]++;
      else currentB[sq.type]++;
    }
  }

  const order: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];

  for (const pt of order) {
    const missingB = Math.max(0, startCounts[pt] - currentB[pt]);
    for (let i = 0; i < missingB; i++) capturedByWhite.push(pt);
    const missingW = Math.max(0, startCounts[pt] - currentW[pt]);
    for (let i = 0; i < missingW; i++) capturedByBlack.push(pt);
  }

  const matWeights: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let scoreW = 0;
  let scoreB = 0;
  for (const pt of order) {
    scoreW += currentW[pt] * matWeights[pt];
    scoreB += currentB[pt] * matWeights[pt];
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: scoreW - scoreB,
  };
}


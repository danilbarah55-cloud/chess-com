export interface ExtensionConfig {
  enabled: boolean;
  depth: number;
  showArrows: boolean;
  maxCandidates: number;
  autoExplain: boolean;
  soundEnabled: boolean;
  onlyMyTurn: boolean;
  targetElo: number;
  strongestOnly: boolean;
  autoMove: boolean;
  autoMoveDelayMs: number;
}

export interface ExtensionFile {
  path: string;
  language: 'json' | 'javascript' | 'html' | 'css' | 'text';
  description: string;
  content: string;
}

export function buildExtensionFiles(config: ExtensionConfig): ExtensionFile[] {
  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'ChessPilot — Шахматный навигатор',
      version: '1.1.0',
      description:
        'Онлайн-помощник для Lichess и Chess.com: мгновенные стрелки на доске, объяснение идей, легальный расчёт и тренажёр ошибок.',
      permissions: ['storage', 'activeTab', 'scripting'],
      host_permissions: [
        'https://*.lichess.org/*',
        'https://*.chess.com/*',
        'https://*.worldchess.com/*',
        'https://*.chessking.com/*',
      ],
      icons: {
        '16': 'icons/icon16.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
      action: {
        default_popup: 'popup.html',
        default_title: 'ChessPilot',
        default_icon: {
          '16': 'icons/icon16.png',
          '48': 'icons/icon48.png',
          '128': 'icons/icon128.png',
        },
      },
      background: {
        service_worker: 'background.js',
      },
      content_scripts: [
        {
          matches: [
            'https://*.lichess.org/*',
            'https://*.chess.com/*',
            'https://*.worldchess.com/*',
            'https://*.chessking.com/*',
          ],
          js: ['engine-lite.js', 'content.js'],
          css: ['content.css'],
          run_at: 'document_idle',
        },
      ],
    },
    null,
    2
  );

  const backgroundJs = `// ChessPilot Service Worker (Manifest V3)
const DEFAULT_SETTINGS = ${JSON.stringify(
    {
      enabled: config.enabled,
      depth: config.depth,
      showArrows: config.showArrows,
      maxCandidates: config.maxCandidates,
      autoExplain: config.autoExplain,
      soundEnabled: config.soundEnabled,
      onlyMyTurn: config.onlyMyTurn,
      targetElo: config.targetElo,
      strongestOnly: config.strongestOnly,
      autoMove: config.autoMove,
      autoMoveDelayMs: config.autoMoveDelayMs,
    },
    null,
    2
  )};

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(['settings', 'mistakes']);
  if (!existing.settings) {
    await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
  }
  if (!existing.mistakes) {
    await chrome.storage.local.set({ mistakes: [] });
  }
  updateBadge(existing.settings ? existing.settings.enabled : DEFAULT_SETTINGS.enabled);
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.settings && changes.settings.newValue) {
    updateBadge(changes.settings.newValue.enabled);
  }
});

function updateBadge(enabled) {
  chrome.action.setBadgeText({ text: enabled ? 'ON' : 'OFF' });
  chrome.action.setBadgeBackgroundColor({
    color: enabled ? '#10B981' : '#475569',
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'SAVE_MISTAKE') {
    chrome.storage.local.get(['mistakes'], (res) => {
      const list = Array.isArray(res.mistakes) ? res.mistakes : [];
      list.unshift({
        id: Date.now().toString(36),
        fen: msg.payload.fen,
        bestMove: msg.payload.bestMove,
        explanation: msg.payload.explanation,
        site: msg.payload.site || 'Web',
        createdAt: new Date().toISOString(),
      });
      chrome.storage.local.set({ mistakes: list.slice(0, 80) }, () => {
        sendResponse({ ok: true, total: Math.min(list.length, 80) });
      });
    });
    return true;
  }

  if (msg.type === 'OPEN_TRAINER') {
    chrome.tabs.create({ url: chrome.runtime.getURL('trainer.html') });
    sendResponse({ ok: true });
  }
});
`;

  const engineLiteJs = `// ChessPilot Legal-Move Alpha-Beta Engine (100% Local on User Hardware)
(function (global) {
  const PIECE_VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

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
  const KING_PST = [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ];
  const PST_MAP = { p: PAWN_PST, n: KNIGHT_PST, b: BISHOP_PST, r: ROOK_PST, q: QUEEN_PST, k: KING_PST };

  function parseFen(fen) {
    const parts = fen.split(' ');
    const placement = parts[0] || '';
    const turn = parts[1] === 'b' ? 'b' : 'w';
    const castling = parts[2] || '-';
    const rows = placement.split('/');
    const board = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let r = 0; r < 8; r++) {
      let c = 0;
      for (const ch of rows[r] || '') {
        if (/[1-8]/.test(ch)) {
          c += parseInt(ch, 10);
        } else {
          board[r][c] = {
            type: ch.toLowerCase(),
            color: ch === ch.toUpperCase() ? 'w' : 'b',
          };
          c++;
        }
      }
    }
    return { board, turn, castling };
  }

  function toSq(r, c) {
    return String.fromCharCode(97 + c) + (8 - r);
  }

  function findKing(board, color) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.color === color && p.type === 'k') return { r, c };
      }
    }
    return null;
  }

  function isSquareAttacked(board, r, c, byColor) {
    const pawnDir = byColor === 'w' ? 1 : -1;
    for (const dc of [-1, 1]) {
      const pr = r + pawnDir;
      const pc = c + dc;
      if (pr >= 0 && pr < 8 && pc >= 0 && pc < 8) {
        const p = board[pr][pc];
        if (p && p.color === byColor && p.type === 'p') return true;
      }
    }
    const knightOffsets = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (const [dr, dc] of knightOffsets) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[nr][nc];
        if (p && p.color === byColor && p.type === 'n') return true;
      }
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = board[nr][nc];
          if (p && p.color === byColor && p.type === 'k') return true;
        }
      }
    }
    const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
    for (const [dr, dc] of diag) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[nr][nc];
        if (p) {
          if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }
    const ortho = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, dc] of ortho) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[nr][nc];
        if (p) {
          if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }
    return false;
  }

  function makeMoveOnBoard(board, m) {
    const moved = board[m.fromR][m.fromC];
    const captured = board[m.toR][m.toC];
    board[m.toR][m.toC] = m.promotion ? { type: m.promotion, color: moved.color } : moved;
    board[m.fromR][m.fromC] = null;
    if (m.castle === 'K') {
      board[m.fromR][5] = board[m.fromR][7];
      board[m.fromR][7] = null;
    } else if (m.castle === 'Q') {
      board[m.fromR][3] = board[m.fromR][0];
      board[m.fromR][0] = null;
    }
    return { moved, captured };
  }

  function undoMoveOnBoard(board, m, undo) {
    board[m.fromR][m.fromC] = undo.moved;
    board[m.toR][m.toC] = undo.captured;
    if (m.castle === 'K') {
      board[m.fromR][7] = board[m.fromR][5];
      board[m.fromR][5] = null;
    } else if (m.castle === 'Q') {
      board[m.fromR][0] = board[m.fromR][3];
      board[m.fromR][3] = null;
    }
  }

  function generateLegalMoves(board, turn, castling) {
    const pseudo = [];
    const dirs = {
      n: [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]],
      b: [[-1,-1],[-1,1],[1,-1],[1,1]],
      r: [[-1,0],[1,0],[0,-1],[0,1]],
      q: [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]],
      k: [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]],
    };
    const enemy = turn === 'w' ? 'b' : 'w';

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p || p.color !== turn) continue;
        const from = toSq(r, c);

        if (p.type === 'p') {
          const step = turn === 'w' ? -1 : 1;
          const startRank = turn === 'w' ? 6 : 1;
          const promoRank = turn === 'w' ? 0 : 7;
          if (board[r + step] && !board[r + step][c]) {
            const nr = r + step;
            pseudo.push({
              fromR: r, fromC: c, toR: nr, toC: c, from, to: toSq(nr, c),
              piece: 'p', captured: null, promotion: nr === promoRank ? 'q' : null,
            });
            if (r === startRank && board[r + step * 2] && !board[r + step * 2][c]) {
              pseudo.push({
                fromR: r, fromC: c, toR: r + step * 2, toC: c, from, to: toSq(r + step * 2, c),
                piece: 'p', captured: null, promotion: null,
              });
            }
          }
          for (const dc of [-1, 1]) {
            const nr = r + step, nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const target = board[nr][nc];
              if (target && target.color === enemy) {
                pseudo.push({
                  fromR: r, fromC: c, toR: nr, toC: nc, from, to: toSq(nr, nc),
                  piece: 'p', captured: target.type, promotion: nr === promoRank ? 'q' : null,
                });
              }
            }
          }
        } else if (p.type === 'n' || p.type === 'k') {
          for (const [dr, dc] of dirs[p.type]) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
            const target = board[nr][nc];
            if (!target || target.color !== turn) {
              pseudo.push({
                fromR: r, fromC: c, toR: nr, toC: nc, from, to: toSq(nr, nc),
                piece: p.type, captured: target ? target.type : null, promotion: null,
              });
            }
          }
          // Castling
          if (p.type === 'k' && c === 4 && ((turn === 'w' && r === 7) || (turn === 'b' && r === 0))) {
            const kFlag = turn === 'w' ? 'K' : 'k';
            const qFlag = turn === 'w' ? 'Q' : 'q';
            if (castling.includes(kFlag) && !board[r][5] && !board[r][6] && board[r][7]?.type === 'r' && board[r][7]?.color === turn) {
              if (!isSquareAttacked(board, r, 4, enemy) && !isSquareAttacked(board, r, 5, enemy) && !isSquareAttacked(board, r, 6, enemy)) {
                pseudo.push({
                  fromR: r, fromC: 4, toR: r, toC: 6, from, to: toSq(r, 6),
                  piece: 'k', captured: null, castle: 'K', promotion: null,
                });
              }
            }
            if (castling.includes(qFlag) && !board[r][3] && !board[r][2] && !board[r][1] && board[r][0]?.type === 'r' && board[r][0]?.color === turn) {
              if (!isSquareAttacked(board, r, 4, enemy) && !isSquareAttacked(board, r, 3, enemy) && !isSquareAttacked(board, r, 2, enemy)) {
                pseudo.push({
                  fromR: r, fromC: 4, toR: r, toC: 2, from, to: toSq(r, 2),
                  piece: 'k', captured: null, castle: 'Q', promotion: null,
                });
              }
            }
          }
        } else {
          for (const [dr, dc] of dirs[p.type]) {
            let nr = r + dr, nc = c + dc;
            while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              const target = board[nr][nc];
              if (!target) {
                pseudo.push({
                  fromR: r, fromC: c, toR: nr, toC: nc, from, to: toSq(nr, nc),
                  piece: p.type, captured: null, promotion: null,
                });
              } else {
                if (target.color === enemy) {
                  pseudo.push({
                    fromR: r, fromC: c, toR: nr, toC: nc, from, to: toSq(nr, nc),
                    piece: p.type, captured: target.type, promotion: null,
                  });
                }
                break;
              }
              nr += dr; nc += dc;
            }
          }
        }
      }
    }

    // Filter out moves leaving own King in check
    const legal = [];
    for (const m of pseudo) {
      const undo = makeMoveOnBoard(board, m);
      const king = findKing(board, turn);
      const safe = king ? !isSquareAttacked(board, king.r, king.c, enemy) : true;
      undoMoveOnBoard(board, m, undo);
      if (safe) legal.push(m);
    }

    // MVV-LVA move ordering
    legal.sort((a, b) => {
      let sa = a.captured ? 10 * PIECE_VALUES[a.captured] - PIECE_VALUES[a.piece] : 0;
      let sb = b.captured ? 10 * PIECE_VALUES[b.captured] - PIECE_VALUES[b.piece] : 0;
      if (a.promotion) sa += 800;
      if (b.promotion) sb += 800;
      if (a.castle) sa += 50;
      if (b.castle) sb += 50;
      return sb - sa;
    });
    return legal;
  }

  function evaluate(board, turn) {
    let score = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const idx = p.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
        const val = PIECE_VALUES[p.type] + PST_MAP[p.type][idx];
        score += p.color === 'w' ? val : -val;
      }
    }
    score += turn === 'w' ? 10 : -10;
    return score;
  }

  function quiescence(board, turn, alpha, beta, qDepth) {
    const standPat = evaluate(board, turn);
    const maximizing = turn === 'w';
    if (qDepth <= 0) return standPat;

    if (maximizing) {
      if (standPat >= beta) return beta;
      if (alpha < standPat) alpha = standPat;
      const captures = generateLegalMoves(board, turn, '').filter((m) => m.captured || m.promotion);
      for (const m of captures) {
        const undo = makeMoveOnBoard(board, m);
        const sc = quiescence(board, 'b', alpha, beta, qDepth - 1);
        undoMoveOnBoard(board, m, undo);
        if (sc >= beta) return beta;
        if (sc > alpha) alpha = sc;
      }
      return alpha;
    } else {
      if (standPat <= alpha) return alpha;
      if (beta > standPat) beta = standPat;
      const captures = generateLegalMoves(board, turn, '').filter((m) => m.captured || m.promotion);
      for (const m of captures) {
        const undo = makeMoveOnBoard(board, m);
        const sc = quiescence(board, 'w', alpha, beta, qDepth - 1);
        undoMoveOnBoard(board, m, undo);
        if (sc <= alpha) return alpha;
        if (sc < beta) beta = sc;
      }
      return beta;
    }
  }

  function alphabeta(board, turn, depth, alpha, beta) {
    const enemy = turn === 'w' ? 'b' : 'w';
    if (depth <= 0) {
      const k = findKing(board, turn);
      if (k && isSquareAttacked(board, k.r, k.c, enemy)) {
        const checkReplies = generateLegalMoves(board, turn, '');
        if (!checkReplies.length) {
          return turn === 'w' ? -99000 : 99000;
        }
      }
      return quiescence(board, turn, alpha, beta, 2);
    }
    const moves = generateLegalMoves(board, turn, '');
    if (!moves.length) {
      const k = findKing(board, turn);
      if (k && isSquareAttacked(board, k.r, k.c, enemy)) {
        return turn === 'w' ? -99000 - depth * 100 : 99000 + depth * 100;
      }
      return 0;
    }

    const maximizing = turn === 'w';
    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        const undo = makeMoveOnBoard(board, m);
        const ev = alphabeta(board, 'b', depth - 1, alpha, beta);
        undoMoveOnBoard(board, m, undo);
        if (ev > best) best = ev;
        if (ev > alpha) alpha = ev;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of moves) {
        const undo = makeMoveOnBoard(board, m);
        const ev = alphabeta(board, 'w', depth - 1, alpha, beta);
        undoMoveOnBoard(board, m, undo);
        if (ev < best) best = ev;
        if (ev < beta) beta = ev;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function formatSan(m, givesCheck, isMate) {
    if (m.castle === 'K') return 'O-O' + (isMate ? '#' : givesCheck ? '+' : '');
    if (m.castle === 'Q') return 'O-O-O' + (isMate ? '#' : givesCheck ? '+' : '');
    const pChar = m.piece === 'p' ? (m.captured ? m.from[0] : '') : m.piece.toUpperCase();
    const cap = m.captured ? 'x' : '';
    const promo = m.promotion ? '=' + m.promotion.toUpperCase() : '';
    const suffix = isMate ? '#' : givesCheck ? '+' : '';
    return pChar + cap + m.to + promo + suffix;
  }

  function explainMove(board, m, turn, givesCheck, isMate) {
    const names = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
    if (isMate) return 'Ход ставит немедленный мат и завершает партию победой.';
    if (m.promotion) return 'Превращает пешку в ферзя на ' + m.to + ', создавая решающий перевес.';
    if (m.castle === 'K') return 'Короткая рокировка прячет короля и подключает ладью к игре.';
    if (m.castle === 'Q') return 'Длинная рокировка уводит короля и активизирует ладью на линии d.';
    if (m.captured) {
      if (PIECE_VALUES[m.captured] > PIECE_VALUES[m.piece]) {
        return 'Выгодное взятие: забирает ' + names[m.captured] + ' на ' + m.to + ', получая материальный перевес.';
      }
      if (givesCheck) return 'Забирает ' + names[m.captured] + ' на ' + m.to + ' с шахом, не давая передышки сопернику.';
      return 'Ликвидирует ' + names[m.captured] + ' соперника на ' + m.to + ' и упрощает позицию.';
    }
    if (givesCheck) return 'Объявляет точный шах на ' + m.to + ', перехватывая инициативу.';
    if (['d4', 'e4', 'd5', 'e5'].includes(m.to)) {
      return 'Занимает ключевое центральное поле ' + m.to + ' и открывает линии для фигур.';
    }
    if (m.piece === 'n' || m.piece === 'b') {
      return 'Выводит лёгкую фигуру на активную позицию ' + m.to + ' ближе к центру.';
    }
    if (m.piece === 'r' || m.piece === 'q') {
      return 'Активизирует тяжёлую фигуру на ' + m.to + ' для контроля открытых линий.';
    }
    return 'Укрепляет позицию и улучшает координацию фигур ходом на ' + m.to + '.';
  }

  function analyzeFen(fen, depth = 3, maxCandidates = 1, strongestOnly = true) {
    const { board, turn, castling } = parseFen(fen);
    const enemy = turn === 'w' ? 'b' : 'w';
    const legalMoves = generateLegalMoves(board, turn, castling);
    const maximizing = turn === 'w';

    if (!legalMoves.length) {
      return { turn, evalCp: 0, mateIn: null, candidates: [] };
    }

    const searchDepth = Math.max(1, Math.min(2, (depth || 3) - 1));
    const scored = [];
    const ruNames = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };

    for (const m of legalMoves) {
      const undo = makeMoveOnBoard(board, m);
      const ev = alphabeta(board, enemy, searchDepth, -1000000, 1000000);
      const enemyKing = findKing(board, enemy);
      const givesCheck = enemyKing ? isSquareAttacked(board, enemyKing.r, enemyKing.c, turn) : false;
      const oppMoves = generateLegalMoves(board, enemy, '');
      const isMate = givesCheck && oppMoves.length === 0;

      const movedVal = PIECE_VALUES[m.piece] || 0;
      const capturedVal = m.captured ? (PIECE_VALUES[m.captured] || 0) : 0;
      const isOfferedPiece =
        m.piece !== 'p' &&
        m.piece !== 'k' &&
        movedVal - capturedVal >= 140 &&
        oppMoves.some((om) => om.to === m.to);
      const highCaptureOnOther = oppMoves.some(
        (om) => om.captured && (PIECE_VALUES[om.captured] || 0) >= 300 && (PIECE_VALUES[om.captured] || 0) - capturedVal >= 160
      );
      const isSacrifice = isOfferedPiece || highCaptureOnOther;

      let mateIn = null;
      if (isMate) {
        mateIn = turn === 'w' ? 1 : -1;
      } else if (Math.abs(ev) > 90000) {
        const plyDist = Math.max(1, Math.round((99000 + searchDepth * 100 - Math.abs(ev)) / 100) + 1);
        const movesToMate = Math.max(1, Math.ceil(plyDist / 2));
        mateIn = ev > 0 ? movesToMate : -movesToMate;
      }

      const explanation = explainMove(board, m, turn, givesCheck, isMate);
      undoMoveOnBoard(board, m, undo);

      scored.push({
        from: m.from,
        to: m.to,
        san: formatSan(m, givesCheck, isMate),
        piece: m.piece,
        evalCp: ev,
        mateIn,
        givesCheck,
        isMate,
        isSacrifice,
        explanation,
        isBrilliant: false,
      });
    }

    scored.sort((a, b) => (maximizing ? b.evalCp - a.evalCp : a.evalCp - b.evalCp));

    const secondEval = scored[1] ? scored[1].evalCp : scored[0].evalCp;
    const pool = scored.slice(0, Math.max(maxCandidates || 2, 3));
    pool.forEach((c, idx) => {
      const moverEval = maximizing ? c.evalCp : -c.evalCp;
      const isForcedMateForMover = c.mateIn !== null && ((maximizing && c.mateIn > 0) || (!maximizing && c.mateIn < 0));
      const gap = idx === 0 ? Math.abs(c.evalCp - secondEval) : 0;

      if (c.isSacrifice && isForcedMateForMover) {
        c.isBrilliant = true;
        c.explanation = 'Бриллиантовая жертва!! Ход ' + c.san + ' отдаёт ' + (ruNames[c.piece] || 'фигуру') + ' ради форсированного мата.';
      } else if (c.isSacrifice && moverEval >= 120) {
        c.isBrilliant = true;
        c.explanation = 'Бриллиантовый ход!! Жертвует материал на ' + c.to + ', вскрывая решающую тактическую атаку.';
      } else if (gap >= 220 && moverEval >= 180 && (c.givesCheck || c.mateIn !== null)) {
        c.isBrilliant = true;
        c.explanation = 'Бриллиантовый тактический удар!! Единственный ход ' + c.san + ', создающий неотразимую угрозу.';
      }
    });

    pool.sort((a, b) => {
      if (a.isBrilliant !== b.isBrilliant) {
        const diff = Math.abs(a.evalCp - b.evalCp);
        if (diff <= 40 || (a.mateIn !== null && b.mateIn !== null)) {
          return a.isBrilliant ? -1 : 1;
        }
      }
      return maximizing ? b.evalCp - a.evalCp : a.evalCp - b.evalCp;
    });

    const best = pool[0];
    let top;
    if (strongestOnly) {
      top = pool.filter((c) => c === best || Math.abs(c.evalCp - best.evalCp) <= 8).slice(0, 1);
    } else {
      top = pool.filter((c) => Math.abs(c.evalCp - best.evalCp) <= 45).slice(0, maxCandidates || 2);
    }

    return {
      turn,
      evalCp: best ? best.evalCp : 0,
      mateIn: best ? best.mateIn : null,
      candidates: (top.length ? top : [best]).map((c) => ({
        from: c.from,
        to: c.to,
        san: c.san,
        evalCp: c.evalCp,
        mateIn: c.mateIn,
        explanation: c.explanation,
        isBrilliant: c.isBrilliant,
      })),
    };
  }

  global.ChessPilotEngine = { analyzeFen };
})(window);
`;

  const contentJs = `// ChessPilot Online Content Script — Strongest Moves, Auto-Move with Delay & SVG Arrows
(function () {
  let settings = ${JSON.stringify({
    enabled: config.enabled,
    depth: config.depth,
    showArrows: config.showArrows,
    maxCandidates: config.maxCandidates,
    autoExplain: config.autoExplain,
    soundEnabled: config.soundEnabled,
    onlyMyTurn: config.onlyMyTurn,
    targetElo: config.targetElo,
    strongestOnly: config.strongestOnly,
    autoMove: config.autoMove,
    autoMoveDelayMs: config.autoMoveDelayMs,
  })};

  let lastKey = '';
  let lastArrowsKey = '';
  let panelEl = null;
  let arrowSvg = null;
  let customBoardEl = null;
  let observedBoard = null;
  let boardObserver = null;
  let resizeObserver = null;
  let debounceTimer = null;
  let autoMoveTimer = null;
  let lastAutoMovedFen = '';
  let lastAnalysisState = null;
  let collapsed = false;

  function loadSettings() {
    if (!chrome?.storage?.local) return;
    chrome.storage.local.get(['settings'], (res) => {
      if (res && res.settings) {
        settings = { ...settings, ...res.settings };
      }
      scheduleAnalyze(0);
    });
  }

  function detectBoardElement() {
    if (customBoardEl && document.contains(customBoardEl)) return customBoardEl;
    const wc = document.querySelector('wc-chess-board');
    if (wc) return wc;
    return (
      document.querySelector('cg-board') ||
      document.querySelector('chess-board') ||
      document.querySelector('.board') ||
      null
    );
  }

  function inferCastling(grid) {
    let c = '';
    if (grid[7][4] === 'K') {
      if (grid[7][7] === 'R') c += 'K';
      if (grid[7][0] === 'R') c += 'Q';
    }
    if (grid[0][4] === 'k') {
      if (grid[0][7] === 'r') c += 'k';
      if (grid[0][0] === 'r') c += 'q';
    }
    return c || '-';
  }

  function getLichessSquare(el, boardRect, sqSize, flipped) {
    const tr = (el.style && el.style.transform) || '';
    const m = tr.match(/translate(?:3d)?\\(\\s*([-\\d.]+)px\\s*,\\s*([-\\d.]+)px/);
    let cRaw, rRaw;
    if (m) {
      cRaw = Math.round(parseFloat(m[1]) / sqSize);
      rRaw = Math.round(parseFloat(m[2]) / sqSize);
    } else {
      const r = el.getBoundingClientRect();
      cRaw = Math.round((r.left - boardRect.left) / sqSize);
      rRaw = Math.round((r.top - boardRect.top) / sqSize);
    }
    return {
      col: flipped ? 7 - cRaw : cRaw,
      row: flipped ? 7 - rRaw : rRaw,
    };
  }

  function extractFenFromLichess(boardEl) {
    const pieces = boardEl.querySelectorAll('piece');
    if (!pieces.length) return null;
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const rect = boardEl.getBoundingClientRect();
    if (!rect.width) return null;
    const sqSize = rect.width / 8;
    const wrap = boardEl.closest('.cg-wrap') || boardEl.parentElement;
    const flipped = Boolean(wrap && wrap.classList.contains('orientation-black'));
    const myColor = flipped ? 'b' : 'w';

    const mapType = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
    pieces.forEach((p) => {
      const cls = p.className || '';
      if (cls.includes('ghost') || cls.includes('fading')) return;
      const color = cls.includes('white') ? 'w' : cls.includes('black') ? 'b' : null;
      if (!color) return;
      let type = null;
      for (const [k, v] of Object.entries(mapType)) {
        if (cls.includes(k)) { type = v; break; }
      }
      if (!type) return;
      const pos = getLichessSquare(p, rect, sqSize, flipped);
      if (pos.row >= 0 && pos.row < 8 && pos.col >= 0 && pos.col < 8) {
        grid[pos.row][pos.col] = color === 'w' ? type.toUpperCase() : type;
      }
    });

    // Accurate online turn detection for Lichess:
    // 1. Check piece standing on last-move highlight square
    let turn = null;
    const lastMoveSqs = boardEl.querySelectorAll('square.last-move');
    if (lastMoveSqs.length > 0) {
      for (const sqEl of lastMoveSqs) {
        const pos = getLichessSquare(sqEl, rect, sqSize, flipped);
        const occupant = grid[pos.row]?.[pos.col];
        if (occupant) {
          const lastMover = occupant === occupant.toUpperCase() ? 'w' : 'b';
          turn = lastMover === 'w' ? 'b' : 'w';
          break;
        }
      }
    }

    // 2. Fallback: count move ply nodes in Lichess move list
    if (!turn) {
      const plyNodes = document.querySelectorAll('l4x kwdb, .tview2 move, rm6 l4x kwdb');
      if (plyNodes.length > 0) {
        turn = plyNodes.length % 2 === 0 ? 'w' : 'b';
      }
    }

    // 3. Fallback: running clock
    if (!turn) {
      const bottomRunning = document.querySelector('.rclock-bottom.running');
      const topRunning = document.querySelector('.rclock-top.running');
      if (bottomRunning) turn = myColor;
      else if (topRunning) turn = myColor === 'w' ? 'b' : 'w';
      else turn = 'w';
    }

    const rows = grid.map((r) => {
      let out = '', empty = 0;
      for (const cell of r) {
        if (!cell) empty++;
        else { if (empty) { out += empty; empty = 0; } out += cell; }
      }
      if (empty) out += empty;
      return out;
    });

    return {
      fen: rows.join('/') + ' ' + turn + ' ' + inferCastling(grid) + ' - 0 1',
      flipped,
      turn,
      myColor,
    };
  }

  function extractFenFromChessCom(boardEl) {
    const root = boardEl.shadowRoot || boardEl;
    const pieces = root.querySelectorAll('.piece');
    if (!pieces.length) return null;
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const flipped =
      boardEl.classList.contains('flipped') ||
      boardEl.hasAttribute('flipped') ||
      Boolean(root.querySelector('.flipped'));
    const myColor = flipped ? 'b' : 'w';
    const rect = boardEl.getBoundingClientRect();
    const sqSize = rect.width ? rect.width / 8 : 60;

    pieces.forEach((p) => {
      let typeChar = null;
      let file = null;
      let rank = null;
      p.classList.forEach((c) => {
        if (/^[wb][pnbrqk]$/.test(c)) {
          typeChar = c[0] === 'w' ? c[1].toUpperCase() : c[1];
        }
        if (/^square-\\d\\d$/.test(c)) {
          const code = c.replace('square-', '');
          file = parseInt(code[0], 10) - 1;
          rank = parseInt(code[1], 10) - 1;
        }
      });
      if (!typeChar) return;
      if (file === null || rank === null) {
        const pRect = p.getBoundingClientRect();
        const colRaw = Math.round((pRect.left - rect.left) / sqSize);
        const rowRaw = Math.round((pRect.top - rect.top) / sqSize);
        file = flipped ? 7 - colRaw : colRaw;
        rank = flipped ? rowRaw : 7 - rowRaw;
      }
      const row = 7 - rank;
      if (row >= 0 && row < 8 && file >= 0 && file < 8) {
        grid[row][file] = typeChar;
      }
    });

    // Accurate online turn detection for Chess.com:
    // 1. Check occupant on .highlight last-move squares
    let turn = null;
    const highlights = root.querySelectorAll('.highlight');
    for (const hl of highlights) {
      let f = null, r = null;
      hl.classList.forEach((c) => {
        if (/^square-\\d\\d$/.test(c)) {
          const code = c.replace('square-', '');
          f = parseInt(code[0], 10) - 1;
          r = parseInt(code[1], 10) - 1;
        }
      });
      if (f !== null && r !== null) {
        const occ = grid[7 - r]?.[f];
        if (occ) {
          const lastMover = occ === occ.toUpperCase() ? 'w' : 'b';
          turn = lastMover === 'w' ? 'b' : 'w';
          break;
        }
      }
    }

    // 2. Fallback: active turn clock
    if (!turn) {
      const bottomActive = document.querySelector('.clock-bottom.clock-player-turn');
      const topActive = document.querySelector('.clock-top.clock-player-turn');
      if (bottomActive) turn = myColor;
      else if (topActive) turn = myColor === 'w' ? 'b' : 'w';
    }

    // 3. Fallback: move list count
    if (!turn) {
      const plies = document.querySelectorAll('wc-simple-move-list .node, .move-list .node');
      if (plies.length > 0) turn = plies.length % 2 === 0 ? 'w' : 'b';
      else turn = 'w';
    }

    const rows = grid.map((r) => {
      let out = '', empty = 0;
      for (const cell of r) {
        if (!cell) empty++;
        else { if (empty) { out += empty; empty = 0; } out += cell; }
      }
      if (empty) out += empty;
      return out;
    });

    return {
      fen: rows.join('/') + ' ' + turn + ' ' + inferCastling(grid) + ' - 0 1',
      flipped,
      turn,
      myColor,
    };
  }

  function ensurePanel() {
    if (panelEl && document.body.contains(panelEl)) return panelEl;
    panelEl = document.createElement('aside');
    panelEl.id = 'chesspilot-panel';
    panelEl.innerHTML = \`
      <div class="cp-header" id="cp-drag-handle" title="Перетащите панель">
        <div class="cp-title-wrap">
          <span class="cp-title">ChessPilot</span>
          <span class="cp-turn" id="cp-turn-badge">Онлайн</span>
        </div>
        <div class="cp-head-right">
          <span class="cp-eval" id="cp-eval-val">0.0</span>
          <button type="button" class="cp-collapse-btn" id="cp-collapse-btn" title="Свернуть">—</button>
        </div>
      </div>
      <div class="cp-eval-bar"><div class="cp-eval-fill" id="cp-eval-fill"></div></div>
      <div class="cp-body" id="cp-body">
        <div class="cp-best-box">
          <div class="cp-best-label" id="cp-best-label">Лучший ход</div>
          <div class="cp-best-move" id="cp-best-move">—</div>
          <p class="cp-explain" id="cp-explain">Ожидание позиции на доске...</p>
        </div>
        <div class="cp-alts" id="cp-alts"></div>
        <div class="cp-actions">
          <button type="button" id="cp-save-mistake">В тренажёр</button>
          <button type="button" id="cp-open-trainer">Мои ошибки</button>
        </div>
      </div>
    \`;
    document.body.appendChild(panelEl);

    panelEl.querySelector('#cp-open-trainer').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'OPEN_TRAINER' });
    });

    panelEl.querySelector('#cp-collapse-btn').addEventListener('click', () => {
      collapsed = !collapsed;
      panelEl.querySelector('#cp-body').style.display = collapsed ? 'none' : 'block';
      panelEl.querySelector('#cp-collapse-btn').textContent = collapsed ? '+' : '—';
    });

    // Make panel draggable
    const handle = panelEl.querySelector('#cp-drag-handle');
    let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = panelEl.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      panelEl.style.right = 'auto';
      panelEl.style.bottom = 'auto';
      panelEl.style.left = origLeft + 'px';
      panelEl.style.top = origTop + 'px';
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      panelEl.style.left = Math.max(8, Math.min(window.innerWidth - 290, origLeft + e.clientX - startX)) + 'px';
      panelEl.style.top = Math.max(8, Math.min(window.innerHeight - 60, origTop + e.clientY - startY)) + 'px';
    });
    window.addEventListener('mouseup', () => { dragging = false; });

    return panelEl;
  }

  function drawArrows(boardEl, candidates, flipped) {
    if (!settings.showArrows || !boardEl || !candidates || !candidates.length) {
      if (arrowSvg) arrowSvg.style.display = 'none';
      lastArrowsKey = '';
      return;
    }

    const rect = boardEl.getBoundingClientRect();
    if (!rect.width) return;

    if (!arrowSvg || !document.body.contains(arrowSvg)) {
      arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      arrowSvg.setAttribute('id', 'chesspilot-arrows');
      arrowSvg.setAttribute('viewBox', '0 0 800 800');
      document.body.appendChild(arrowSvg);
      lastArrowsKey = '';
    }

    arrowSvg.style.display = 'block';
    arrowSvg.style.position = 'fixed';
    arrowSvg.style.left = rect.left + 'px';
    arrowSvg.style.top = rect.top + 'px';
    arrowSvg.style.width = rect.width + 'px';
    arrowSvg.style.height = rect.height + 'px';
    arrowSvg.style.pointerEvents = 'none';
    arrowSvg.style.zIndex = '99990';

    const arrowsKey = flipped + '|' + candidates.map((c) => c.from + c.to + (c.isBrilliant ? '!' : '')).join(',');
    if (arrowsKey === lastArrowsKey) return;
    lastArrowsKey = arrowsKey;

    const sqToXY = (sq) => {
      const f = sq.charCodeAt(0) - 97;
      const r = parseInt(sq[1], 10) - 1;
      const col = flipped ? 7 - f : f;
      const row = flipped ? r : 7 - r;
      return { x: col * 100 + 50, y: row * 100 + 50 };
    };

    const THEMES = {
      diamond: { start: '#0369A1', mid: '#06B6D4', end: '#A5F3FC', rim: '#083344' },
      emerald: { start: '#047857', mid: '#10B981', end: '#6EE7B7', rim: '#022C22' },
      amber: { start: '#B45309', mid: '#F59E0B', end: '#FDE68A', rim: '#451A03' },
      slate: { start: '#475569', mid: '#94A3B8', end: '#E2E8F0', rim: '#0F172A' },
    };

    let defs = \`
      <filter id="cp-arrow-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="3" stdDeviation="4.5" flood-color="#000000" flood-opacity="0.45"/>
        <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#10B981" flood-opacity="0.35"/>
      </filter>
      <filter id="cp-diamond-glow" x="-35%" y="-35%" width="170%" height="170%">
        <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#000000" flood-opacity="0.5"/>
        <feDropShadow dx="0" dy="0" stdDeviation="8" flood-color="#22D3EE" flood-opacity="0.6"/>
      </filter>
    \`;

    let bodies = '';

    candidates.forEach((cand, idx) => {
      const s = sqToXY(cand.from);
      const e = sqToXY(cand.to);
      const dx = e.x - s.x;
      const dy = e.y - s.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      if (absDx === 0 && absDy === 0) return;

      const themeKey = cand.isBrilliant ? 'diamond' : idx === 0 ? 'emerald' : idx === 1 ? 'amber' : 'slate';
      const pal = THEMES[themeKey];
      const isPrimary = idx === 0 || cand.isBrilliant;
      const shaftW = isPrimary ? 15 : 10;
      const headLen = isPrimary ? 34 : 26;
      const headW = isPrimary ? 24 : 18;
      const gradId = \`cp-grad-\${idx}-\${cand.from}-\${cand.to}\`;

      defs += \`
        <linearGradient id="\${gradId}" gradientUnits="userSpaceOnUse" x1="\${s.x}" y1="\${s.y}" x2="\${e.x}" y2="\${e.y}">
          <stop offset="0%" stop-color="\${pal.start}"/>
          <stop offset="55%" stop-color="\${pal.mid}"/>
          <stop offset="100%" stop-color="\${pal.end}"/>
        </linearGradient>
      \`;

      const isKnight =
        (Math.round(absDx) === 100 && Math.round(absDy) === 200) ||
        (Math.round(absDx) === 200 && Math.round(absDy) === 100);

      let shaftPath = '';
      let ux = 0, uy = 0, tipX = e.x, tipY = e.y;

      if (isKnight) {
        const longX = absDx > absDy;
        const cornerX = longX ? e.x : s.x;
        const cornerY = longX ? s.y : e.y;
        const leg1Len = Math.hypot(cornerX - s.x, cornerY - s.y) || 1;
        const u1x = (cornerX - s.x) / leg1Len;
        const u1y = (cornerY - s.y) / leg1Len;
        const leg2Len = Math.hypot(e.x - cornerX, e.y - cornerY) || 1;
        ux = (e.x - cornerX) / leg2Len;
        uy = (e.y - cornerY) / leg2Len;

        const startX = s.x + u1x * 14;
        const startY = s.y + u1y * 14;
        const rad = 26;
        const bX = cornerX - u1x * rad;
        const bY = cornerY - u1y * rad;
        const aX = cornerX + ux * rad;
        const aY = cornerY + uy * rad;

        tipX = e.x - ux * 10;
        tipY = e.y - uy * 10;
        const shaftEndX = tipX - ux * (headLen - 5);
        const shaftEndY = tipY - uy * (headLen - 5);

        shaftPath = \`M \${startX} \${startY} L \${bX} \${bY} Q \${cornerX} \${cornerY} \${aX} \${aY} L \${shaftEndX} \${shaftEndY}\`;
      } else {
        const len = Math.hypot(dx, dy) || 1;
        ux = dx / len;
        uy = dy / len;
        const startX = s.x + ux * 16;
        const startY = s.y + uy * 16;
        tipX = e.x - ux * 10;
        tipY = e.y - uy * 10;
        const shaftEndX = tipX - ux * (headLen - 5);
        const shaftEndY = tipY - uy * (headLen - 5);
        shaftPath = \`M \${startX} \${startY} L \${shaftEndX} \${shaftEndY}\`;
      }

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
      const headPoints = \`\${tipX},\${tipY} \${leftWingX},\${leftWingY} \${neckX},\${neckY} \${rightWingX},\${rightWingY}\`;

      const rings = isPrimary
        ? \`<circle cx="\${s.x}" cy="\${s.y}" r="14" fill="\${pal.mid}" fill-opacity="0.22" stroke="\${pal.end}" stroke-opacity="0.65" stroke-width="2.5" class="cp-arrow-head"/>
           <circle cx="\${e.x}" cy="\${e.y}" r="38" fill="none" stroke="url(#\${gradId})" stroke-opacity="0.58" stroke-width="3.5" \${cand.isBrilliant ? 'stroke-dasharray="8 5" class="cp-diamond-seal"' : 'class="cp-arrow-head"'}/>\`
        : '';

      const badge = cand.isBrilliant
        ? \`<g transform="translate(\${Math.min(768, e.x + 28)}, \${Math.max(32, e.y - 28)})">
             <g class="cp-diamond-seal">
               <polygon points="0,-20 20,0 0,20 -20,0" fill="#06B6D4" stroke="#ECFEFF" stroke-width="2.5"/>
               <text x="0" y="5" text-anchor="middle" fill="#042F2E" font-size="16" font-weight="900" font-family="ui-monospace, monospace">!!</text>
             </g>
           </g>\`
        : '';

      bodies += \`
        <g opacity="\${isPrimary ? 0.95 : 0.62}" filter="url(#\${cand.isBrilliant ? 'cp-diamond-glow' : 'cp-arrow-glow'})">
          \${rings}
          <path class="cp-arrow-shaft" d="\${shaftPath}" fill="none" stroke="\${pal.rim}" stroke-opacity="0.58" stroke-width="\${shaftW + 6}" stroke-linecap="round" stroke-linejoin="round"/>
          <polygon class="cp-arrow-head" points="\${headPoints}" fill="\${pal.rim}" fill-opacity="0.58" stroke="\${pal.rim}" stroke-opacity="0.58" stroke-width="5" stroke-linejoin="round"/>
          <path class="cp-arrow-shaft" d="\${shaftPath}" fill="none" stroke="url(#\${gradId})" stroke-width="\${shaftW}" stroke-linecap="round" stroke-linejoin="round"/>
          <polygon class="cp-arrow-head" points="\${headPoints}" fill="url(#\${gradId})" stroke="url(#\${gradId})" stroke-width="2" stroke-linejoin="round"/>
          <path class="cp-arrow-shaft" d="\${shaftPath}" fill="none" stroke="#FFFFFF" stroke-opacity="\${isPrimary ? 0.45 : 0.28}" stroke-width="\${isPrimary ? 3.5 : 2}" stroke-linecap="round" stroke-linejoin="round"/>
          \${badge}
        </g>
      \`;
    });

    arrowSvg.innerHTML = \`<defs>\${defs}</defs>\${bodies}\`;
  }

  function attachBoardObservers(boardEl) {
    if (observedBoard === boardEl) return;
    observedBoard = boardEl;
    if (boardObserver) boardObserver.disconnect();
    if (resizeObserver) resizeObserver.disconnect();

    const target = boardEl.shadowRoot || boardEl;
    boardObserver = new MutationObserver(() => scheduleAnalyze(70));
    boardObserver.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });

    resizeObserver = new ResizeObserver(() => {
      if (lastAnalysisState) {
        drawArrows(boardEl, lastAnalysisState.candidates, lastAnalysisState.flipped);
      }
    });
    resizeObserver.observe(boardEl);
  }

  function scheduleAnalyze(delay = 80) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(renderState, delay);
  }

  function renderState() {
    if (!settings.enabled) {
      if (panelEl) panelEl.style.display = 'none';
      if (arrowSvg) arrowSvg.style.display = 'none';
      return;
    }

    const boardEl = detectBoardElement();
    if (!boardEl || !window.ChessPilotEngine) return;
    attachBoardObservers(boardEl);

    const extracted = boardEl.tagName.toLowerCase() === 'cg-board'
      ? extractFenFromLichess(boardEl)
      : extractFenFromChessCom(boardEl);

    if (!extracted) return;

    const panel = ensurePanel();
    panel.style.display = 'block';

    const isMyTurn = extracted.turn === extracted.myColor;
    const turnBadge = panel.querySelector('#cp-turn-badge');
    turnBadge.textContent = isMyTurn
      ? 'Ваш ход (' + (extracted.myColor === 'w' ? 'Белые' : 'Чёрные') + ')'
      : 'Ход соперника';
    turnBadge.style.color = isMyTurn ? '#10B981' : '#94A3B8';

    if (settings.onlyMyTurn && !isMyTurn) {
      clearTimeout(autoMoveTimer);
      lastKey = '';
      lastArrowsKey = '';
      lastAnalysisState = null;
      if (arrowSvg) arrowSvg.style.display = 'none';
      panel.classList.remove('cp-brilliant-mode');
      panel.querySelector('#cp-best-move').textContent = '…';
      panel.querySelector('#cp-explain').textContent = 'Ожидание хода соперника. Подсказка появится сразу в ваш ход.';
      panel.querySelector('#cp-alts').innerHTML = '';
      return;
    }

    const cacheKey = extracted.fen + '|' + settings.depth + '|' + settings.strongestOnly + '|' + settings.maxCandidates + '|' + settings.showArrows;
    if (cacheKey === lastKey && lastAnalysisState) {
      drawArrows(boardEl, lastAnalysisState.candidates, extracted.flipped);
      return;
    }
    lastKey = cacheKey;

    const result = window.ChessPilotEngine.analyzeFen(
      extracted.fen,
      settings.depth,
      settings.maxCandidates,
      settings.strongestOnly !== false
    );

    lastAnalysisState = { candidates: result.candidates, flipped: extracted.flipped };

    const best = result.candidates[0];
    const evalText = result.mateIn
      ? (result.mateIn > 0 ? '+M' : '-M') + Math.abs(result.mateIn)
      : (result.evalCp >= 0 ? '+' : '') + (result.evalCp / 100).toFixed(1);

    const bestBoxEl = panel.querySelector('.cp-best-box');
    const bestLabelEl = panel.querySelector('#cp-best-label');
    const bestMoveEl = panel.querySelector('#cp-best-move');
    const evalFillEl = panel.querySelector('#cp-eval-fill');
    const isBrilliant = Boolean(best && best.isBrilliant);

    const pct = result.mateIn
      ? result.mateIn > 0 ? 96 : 4
      : Math.round(Math.max(4, Math.min(96, (1 / (1 + Math.exp(-0.42 * (result.evalCp / 100)))) * 100)));

    panel.classList.toggle('cp-brilliant-mode', isBrilliant);
    panel.querySelector('#cp-eval-val').textContent = evalText;
    panel.querySelector('#cp-eval-val').style.color = isBrilliant ? '#22D3EE' : '#10B981';
    if (evalFillEl) {
      evalFillEl.style.width = pct + '%';
      evalFillEl.style.background = isBrilliant
        ? 'linear-gradient(90deg, #06B6D4, #67E8F9)'
        : 'linear-gradient(90deg, #059669, #34D399)';
    }

    bestLabelEl.textContent = isBrilliant ? '!! Бриллиантовый ход' : 'Сильнейший ход';
    bestLabelEl.style.color = isBrilliant ? '#67E8F9' : '#94A3B8';
    bestMoveEl.textContent = best ? (isBrilliant ? best.san + ' !!' : best.san) : '—';
    bestMoveEl.style.color = isBrilliant ? '#22D3EE' : '#10B981';
    bestBoxEl.style.borderColor = isBrilliant ? 'rgba(34, 211, 238, 0.55)' : 'rgba(16, 185, 129, 0.32)';
    bestBoxEl.style.background = isBrilliant ? 'linear-gradient(135deg, rgba(6, 182, 212, 0.16), #1E293B)' : '#1E293B';
    panel.querySelector('#cp-explain').textContent =
      settings.autoExplain && best ? best.explanation : 'Показан сильнейший ход.';

    const altsEl = panel.querySelector('#cp-alts');
    if (settings.autoMove && isMyTurn && best) {
      const delayMs = Math.max(250, Math.min(4000, Number(settings.autoMoveDelayMs) || 900));
      const delaySec = (delayMs / 1000).toFixed(1);
      altsEl.innerHTML = \`
        <div class="cp-alt-row" style="border:1px solid \${isBrilliant ? 'rgba(34,211,238,0.45)' : 'rgba(16,185,129,0.35)'};color:\${isBrilliant ? '#67E8F9' : '#6EE7B7'};">
          <span>Автоход \${best.san}</span><span>через \${delaySec} с</span>
        </div>
        <div class="cp-auto-bar"><div class="cp-auto-fill" style="background:\${isBrilliant ? '#22D3EE' : '#10B981'};animation-duration:\${delayMs}ms"></div></div>
      \`;
      scheduleAutoMove(boardEl, best, extracted.flipped, extracted.fen);
    } else {
      clearTimeout(autoMoveTimer);
      altsEl.innerHTML = result.candidates
        .slice(1)
        .map(
          (c) =>
            \`<div class="cp-alt-row"><span>\${c.san}</span><span class="cp-alt-eval">\${c.evalCp >= 0 ? '+' : ''}\${(c.evalCp / 100).toFixed(1)}</span></div>\`
        )
        .join('');
    }

    const saveBtn = panel.querySelector('#cp-save-mistake');
    saveBtn.onclick = () => {
      if (!best) return;
      chrome.runtime.sendMessage(
        {
          type: 'SAVE_MISTAKE',
          payload: {
            fen: extracted.fen,
            bestMove: best.san,
            explanation: best.explanation,
            site: window.location.hostname,
          },
        },
        () => {
          saveBtn.textContent = 'Сохранено';
          setTimeout(() => (saveBtn.textContent = 'В тренажёр'), 1500);
        }
      );
    };

    drawArrows(boardEl, result.candidates, extracted.flipped);
  }

  function clickSquare(boardEl, sq, flipped) {
    const rect = boardEl.getBoundingClientRect();
    if (!rect.width) return;
    const f = sq.charCodeAt(0) - 97;
    const r = parseInt(sq[1], 10) - 1;
    const col = flipped ? 7 - f : f;
    const row = flipped ? r : 7 - r;
    const x = rect.left + (col + 0.5) * (rect.width / 8);
    const y = rect.top + (row + 0.5) * (rect.height / 8);
    const target = (boardEl.shadowRoot && boardEl.shadowRoot.elementFromPoint(x, y)) || document.elementFromPoint(x, y) || boardEl;

    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((evType) => {
      const Ctor = evType.startsWith('pointer') ? PointerEvent : MouseEvent;
      target.dispatchEvent(
        new Ctor(evType, {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: x,
          clientY: y,
          button: 0,
          buttons: evType.includes('down') ? 1 : 0,
        })
      );
    });
  }

  function scheduleAutoMove(boardEl, best, flipped, fenKey) {
    if (lastAutoMovedFen === fenKey) return;
    clearTimeout(autoMoveTimer);
    const delay = Math.max(250, Math.min(4000, Number(settings.autoMoveDelayMs) || 900));
    autoMoveTimer = setTimeout(() => {
      if (!settings.enabled || !settings.autoMove) return;
      lastAutoMovedFen = fenKey;
      clickSquare(boardEl, best.from, flipped);
      setTimeout(() => {
        clickSquare(boardEl, best.to, flipped);
      }, 55);
    }, delay);
  }

  function enableManualPicker() {
    document.body.style.cursor = 'crosshair';
    const handler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      customBoardEl = e.target.closest('cg-board, wc-chess-board, chess-board, .board, div, table') || e.target;
      document.body.style.cursor = '';
      document.removeEventListener('click', handler, true);
      lastKey = '';
      scheduleAnalyze(0);
    };
    document.addEventListener('click', handler, true);
  }

  window.addEventListener('scroll', () => {
    const boardEl = detectBoardElement();
    if (boardEl && lastAnalysisState) drawArrows(boardEl, lastAnalysisState.candidates, lastAnalysisState.flipped);
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyP') {
      settings.enabled = !settings.enabled;
      if (chrome?.storage?.local) chrome.storage.local.set({ settings });
      scheduleAnalyze(0);
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'SETTINGS_UPDATED') {
      settings = { ...settings, ...msg.settings };
      lastKey = '';
      scheduleAnalyze(0);
    } else if (msg.type === 'PICK_BOARD') {
      enableManualPicker();
    }
  });

  loadSettings();
  setInterval(renderState, 500);
})();
`;

  const contentCss = `#chesspilot-panel {
  position: fixed;
  right: 20px;
  bottom: 24px;
  width: 286px;
  background: #0F172A;
  color: #F1F5F9;
  border: 1px solid rgba(148, 163, 184, 0.24);
  border-radius: 10px;
  padding: 12px 14px;
  font-family: system-ui, -apple-system, sans-serif;
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.52);
  z-index: 99999;
}

#chesspilot-panel .cp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  cursor: move;
  user-select: none;
}

#chesspilot-panel .cp-title-wrap {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

#chesspilot-panel .cp-title {
  font-weight: 700;
  font-size: 14px;
  color: #FFFFFF;
}

#chesspilot-panel .cp-turn {
  font-size: 11px;
  font-weight: 600;
}

#chesspilot-panel .cp-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

#chesspilot-panel .cp-eval {
  font-family: ui-monospace, monospace;
  font-size: 13px;
  font-weight: 700;
  color: #10B981;
  font-variant-numeric: tabular-nums;
}

#chesspilot-panel .cp-collapse-btn {
  width: 22px;
  height: 22px;
  padding: 0;
  line-height: 20px;
  text-align: center;
  border-radius: 5px;
}

#chesspilot-panel .cp-best-box {
  background: #1E293B;
  border: 1px solid rgba(16, 185, 129, 0.32);
  border-radius: 8px;
  padding: 10px;
  margin-bottom: 10px;
}

#chesspilot-panel .cp-best-label {
  font-size: 11px;
  color: #94A3B8;
  margin-bottom: 2px;
}

#chesspilot-panel .cp-best-move {
  font-family: ui-monospace, monospace;
  font-size: 20px;
  font-weight: 700;
  color: #10B981;
  margin-bottom: 4px;
}

#chesspilot-panel .cp-explain {
  margin: 0;
  font-size: 12px;
  line-height: 1.45;
  color: #CBD5E1;
}

#chesspilot-panel .cp-alts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
}

#chesspilot-panel .cp-alt-row {
  display: flex;
  justify-content: space-between;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: #CBD5E1;
  padding: 4px 8px;
  background: rgba(30, 41, 59, 0.65);
  border-radius: 6px;
}

#chesspilot-panel .cp-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

#chesspilot-panel button {
  background: #1E293B;
  color: #E2E8F0;
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 6px;
  padding: 7px 8px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

#chesspilot-panel button:hover {
  border-color: #10B981;
  color: #FFFFFF;
}

#chesspilot-panel.cp-brilliant-mode {
  border-color: rgba(34, 211, 238, 0.52);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.58), 0 0 26px rgba(34, 211, 238, 0.22);
}

#chesspilot-panel .cp-eval-bar {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: #1E293B;
  overflow: hidden;
  margin-bottom: 10px;
}

#chesspilot-panel .cp-eval-fill {
  width: 50%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #059669, #34D399);
  transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1);
}

#chesspilot-panel .cp-auto-bar {
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: #1E293B;
  overflow: hidden;
  margin-top: 2px;
}

#chesspilot-panel .cp-auto-fill {
  width: 100%;
  height: 100%;
  transform-origin: left center;
  animation-name: cpExtCountdown;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

@keyframes cpExtArrowDraw {
  0% { stroke-dashoffset: 1100; }
  100% { stroke-dashoffset: 0; }
}

@keyframes cpExtFadePop {
  0% { opacity: 0; }
  45% { opacity: 0.35; }
  100% { opacity: 1; }
}

@keyframes cpExtDiamondBeat {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.1); }
}

@keyframes cpExtCountdown {
  0% { transform: scaleX(1); }
  100% { transform: scaleX(0); }
}

#chesspilot-arrows .cp-arrow-shaft {
  stroke-dasharray: 1100;
  stroke-dashoffset: 0;
  animation: cpExtArrowDraw 360ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

#chesspilot-arrows .cp-arrow-head {
  animation: cpExtFadePop 320ms ease-out forwards;
}

#chesspilot-arrows .cp-diamond-seal {
  transform-box: fill-box;
  transform-origin: center;
  animation: cpExtDiamondBeat 1.8s ease-in-out infinite;
}
`;

  const popupHtml = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <title>ChessPilot</title>
  <link rel="stylesheet" href="popup.css" />
</head>
<body>
  <div class="popup-root">
    <header class="popup-header">
      <div class="brand-lockup">
        <span class="brand-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M5 19L19 5M19 5H10M19 5V14" stroke="#10B981" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </span>
        <div>
          <div class="brand">ChessPilot</div>
          <div class="brand-sub">Онлайн-навигатор</div>
        </div>
      </div>
      <label class="switch" title="Включить / отключить расширение">
        <input type="checkbox" id="toggle-enabled" />
        <span class="slider"></span>
      </label>
    </header>

    <section class="card">
      <div class="card-title-row">
        <span>Точность расчёта (Эло)</span>
        <span class="mono-tag" id="elo-badge">2000 Эло</span>
      </div>
      <div class="elo-grid" id="elo-grid">
        <button type="button" class="elo-btn" data-elo="1200">1200</button>
        <button type="button" class="elo-btn" data-elo="1600">1600</button>
        <button type="button" class="elo-btn" data-elo="2000">2000</button>
        <button type="button" class="elo-btn" data-elo="2400">2400</button>
      </div>
      <div class="depth-row">
        <span>Глубина поиска</span>
        <div class="seg" id="depth-seg">
          <button type="button" class="seg-btn" data-depth="2">Быстро</button>
          <button type="button" class="seg-btn" data-depth="3">Точно</button>
        </div>
      </div>
    </section>

    <section class="card">
      <label class="toggle-row">
        <div>
          <div class="row-title">Только сильнейший ход</div>
          <div class="row-sub">Скрывать слабые варианты</div>
        </div>
        <input type="checkbox" id="toggle-strongest-only" class="chk" />
      </label>

      <div class="divider"></div>

      <label class="toggle-row">
        <div>
          <div class="row-title">Автоход с задержкой</div>
          <div class="row-sub">Автоматически ходит в ваш ход</div>
        </div>
        <input type="checkbox" id="toggle-automove" class="chk" />
      </label>

      <div class="delay-box" id="delay-box">
        <div class="delay-head">
          <span>Задержка перед ходом</span>
          <span class="mono-tag" id="delay-value">0.9 с</span>
        </div>
        <input type="range" id="range-delay" min="300" max="3000" step="100" value="900" />
        <div class="delay-presets">
          <button type="button" class="chip-btn" data-delay="400">0.4 с</button>
          <button type="button" class="chip-btn" data-delay="900">0.9 с</button>
          <button type="button" class="chip-btn" data-delay="1500">1.5 с</button>
          <button type="button" class="chip-btn" data-delay="2500">2.5 с</button>
        </div>
      </div>
    </section>

    <section class="card compact">
      <label class="checkbox-row">
        <input type="checkbox" id="toggle-only-my-turn" class="chk" />
        <span>Подсказывать только в мой ход</span>
      </label>
      <label class="checkbox-row">
        <input type="checkbox" id="toggle-arrows" class="chk" />
        <span>Стрелки на доске</span>
      </label>
      <label class="checkbox-row">
        <input type="checkbox" id="toggle-explain" class="chk" />
        <span>Объяснять идею хода</span>
      </label>
    </section>

    <div class="actions">
      <button id="btn-pick-board" class="btn-secondary">Выбрать доску</button>
      <button id="btn-open-trainer" class="btn-primary">Мои ошибки</button>
    </div>
    <p class="hotkey-hint">Быстрое скрытие: Alt + P</p>
  </div>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupCss = `* { box-sizing: border-box; }
body {
  margin: 0;
  background: #0B111E;
  color: #F1F5F9;
  font-family: system-ui, -apple-system, sans-serif;
  width: 332px;
}

.popup-root {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.popup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 2px 10px;
  border-bottom: 1px solid rgba(148, 163, 184, 0.14);
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #131C2E;
  border: 1px solid rgba(16, 185, 129, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
}

.brand {
  font-size: 15px;
  font-weight: 700;
  color: #FFFFFF;
  line-height: 1.1;
}

.brand-sub {
  font-size: 11px;
  color: #94A3B8;
  margin-top: 2px;
}

.card {
  background: #131C2E;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 10px;
  padding: 11px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.card.compact {
  gap: 8px;
}

.card-title-row, .depth-row, .delay-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #CBD5E1;
}

.mono-tag {
  font-family: ui-monospace, monospace;
  font-size: 11px;
  font-weight: 700;
  color: #10B981;
  font-variant-numeric: tabular-nums;
}

.elo-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.elo-btn {
  background: #0B111E;
  color: #94A3B8;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 7px;
  padding: 6px 4px;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.elo-btn.active {
  background: #10B981;
  color: #06281E;
  border-color: #10B981;
  font-weight: 700;
}

.seg {
  display: flex;
  background: #0B111E;
  padding: 2px;
  border-radius: 7px;
  border: 1px solid rgba(148, 163, 184, 0.16);
  gap: 2px;
}

.seg-btn {
  background: transparent;
  color: #94A3B8;
  border: none;
  border-radius: 5px;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.seg-btn.active {
  background: #1E293B;
  color: #FFFFFF;
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
}

.row-title {
  font-size: 12.5px;
  font-weight: 600;
  color: #F1F5F9;
}

.row-sub {
  font-size: 11px;
  color: #64748B;
  margin-top: 1px;
}

.divider {
  height: 1px;
  background: rgba(148, 163, 184, 0.12);
}

.delay-box {
  background: #0B111E;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 8px;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

input[type="range"] {
  width: 100%;
  accent-color: #10B981;
  cursor: pointer;
}

.delay-presets {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
}

.chip-btn {
  background: #131C2E;
  color: #CBD5E1;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 5px;
  padding: 4px;
  font-family: ui-monospace, monospace;
  font-size: 11px;
  cursor: pointer;
}

.chip-btn.active {
  border-color: #10B981;
  color: #10B981;
}

.checkbox-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #CBD5E1;
  cursor: pointer;
}

.chk {
  width: 15px;
  height: 15px;
  accent-color: #10B981;
  cursor: pointer;
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.btn-primary, .btn-secondary {
  padding: 9px 10px;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  border: 1px solid transparent;
}

.btn-primary {
  background: #10B981;
  color: #06281E;
}

.btn-secondary {
  background: #131C2E;
  color: #E2E8F0;
  border-color: rgba(148, 163, 184, 0.24);
}

.hotkey-hint {
  margin: 0;
  text-align: center;
  font-size: 11px;
  color: #64748B;
}

.switch {
  position: relative;
  display: inline-block;
  width: 40px;
  height: 22px;
}

.switch input { opacity: 0; width: 0; height: 0; }

.slider {
  position: absolute;
  inset: 0;
  background: #334155;
  border-radius: 999px;
  cursor: pointer;
  transition: 0.2s;
}

.slider:before {
  content: "";
  position: absolute;
  width: 16px;
  height: 16px;
  left: 3px;
  bottom: 3px;
  background: #fff;
  border-radius: 50%;
  transition: 0.2s;
}

input:checked + .slider {
  background: #10B981;
}

input:checked + .slider:before {
  transform: translateX(18px);
}
`;

  const popupJs = `document.addEventListener('DOMContentLoaded', async () => {
  const elEnabled = document.getElementById('toggle-enabled');
  const elEloBadge = document.getElementById('elo-badge');
  const eloBtns = Array.from(document.querySelectorAll('.elo-btn'));
  const depthBtns = Array.from(document.querySelectorAll('.seg-btn'));
  const elStrongest = document.getElementById('toggle-strongest-only');
  const elAutoMove = document.getElementById('toggle-automove');
  const elDelayBox = document.getElementById('delay-box');
  const elRangeDelay = document.getElementById('range-delay');
  const elDelayValue = document.getElementById('delay-value');
  const delayBtns = Array.from(document.querySelectorAll('.chip-btn'));
  const elOnlyMyTurn = document.getElementById('toggle-only-my-turn');
  const elArrows = document.getElementById('toggle-arrows');
  const elExplain = document.getElementById('toggle-explain');
  const btnPick = document.getElementById('btn-pick-board');
  const btnTrainer = document.getElementById('btn-open-trainer');

  const stored = await chrome.storage.local.get(['settings']);
  let settings = stored.settings || {
    enabled: true,
    targetElo: 2000,
    depth: 3,
    strongestOnly: true,
    autoMove: false,
    autoMoveDelayMs: 900,
    onlyMyTurn: true,
    showArrows: true,
    maxCandidates: 1,
    autoExplain: true,
  };

  function syncUI() {
    elEnabled.checked = Boolean(settings.enabled);
    elEloBadge.textContent = (settings.targetElo || 2000) + ' Эло';
    eloBtns.forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.elo) === Number(settings.targetElo || 2000));
    });
    depthBtns.forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.depth) === Number(settings.depth || 3));
    });
    elStrongest.checked = settings.strongestOnly !== false;
    elAutoMove.checked = Boolean(settings.autoMove);
    const delayMs = Number(settings.autoMoveDelayMs || 900);
    elRangeDelay.value = String(delayMs);
    elDelayValue.textContent = (delayMs / 1000).toFixed(1) + ' с';
    elDelayBox.style.opacity = settings.autoMove ? '1' : '0.45';
    delayBtns.forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.delay) === delayMs);
    });
    elOnlyMyTurn.checked = settings.onlyMyTurn !== false;
    elArrows.checked = Boolean(settings.showArrows);
    elExplain.checked = Boolean(settings.autoExplain);
  }

  async function saveAndNotify() {
    syncUI();
    await chrome.storage.local.set({ settings });
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'SETTINGS_UPDATED', settings }).catch(() => {});
    }
  }

  elEnabled.addEventListener('change', () => { settings.enabled = elEnabled.checked; saveAndNotify(); });
  elStrongest.addEventListener('change', () => { settings.strongestOnly = elStrongest.checked; saveAndNotify(); });
  elAutoMove.addEventListener('change', () => { settings.autoMove = elAutoMove.checked; saveAndNotify(); });
  elOnlyMyTurn.addEventListener('change', () => { settings.onlyMyTurn = elOnlyMyTurn.checked; saveAndNotify(); });
  elArrows.addEventListener('change', () => { settings.showArrows = elArrows.checked; saveAndNotify(); });
  elExplain.addEventListener('change', () => { settings.autoExplain = elExplain.checked; saveAndNotify(); });

  elRangeDelay.addEventListener('input', () => {
    settings.autoMoveDelayMs = Number(elRangeDelay.value);
    saveAndNotify();
  });

  eloBtns.forEach((b) => {
    b.addEventListener('click', () => {
      settings.targetElo = Number(b.dataset.elo);
      settings.depth = settings.targetElo >= 2000 ? 3 : 2;
      saveAndNotify();
    });
  });

  depthBtns.forEach((b) => {
    b.addEventListener('click', () => {
      settings.depth = Number(b.dataset.depth);
      saveAndNotify();
    });
  });

  delayBtns.forEach((b) => {
    b.addEventListener('click', () => {
      settings.autoMoveDelayMs = Number(b.dataset.delay);
      settings.autoMove = true;
      saveAndNotify();
    });
  });

  btnPick.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'PICK_BOARD' }).catch(() => {});
      window.close();
    }
  });

  btnTrainer.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'OPEN_TRAINER' });
  });

  syncUI();
});
`;

  const trainerHtml = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <title>ChessPilot — Мои ошибки</title>
  <style>
    body { margin: 0; background: #0B111E; color: #F1F5F9; font-family: system-ui, sans-serif; padding: 32px; }
    .container { max-width: 820px; margin: 0 auto; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    p.sub { color: #94A3B8; font-size: 14px; margin-bottom: 24px; }
    .card { background: #131C2E; border: 1px solid rgba(148,163,184,0.18); border-radius: 10px; padding: 16px; margin-bottom: 12px; }
    .fen { font-family: ui-monospace, monospace; font-size: 12px; color: #94A3B8; word-break: break-all; margin: 6px 0; }
    .best { font-family: ui-monospace, monospace; font-size: 15px; color: #10B981; font-weight: 700; }
    button { background: #1E293B; color: #E2E8F0; border: 1px solid rgba(148,163,184,0.25); padding: 6px 12px; border-radius: 6px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="container">
    <h1>Тренажёр моих ошибок</h1>
    <p class="sub">Сохранённые позиции из ваших онлайн-партий на Lichess и Chess.com.</p>
    <div id="list"></div>
  </div>
  <script src="trainer.js"></script>
</body>
</html>
`;

  const trainerJs = `document.addEventListener('DOMContentLoaded', async () => {
  const listEl = document.getElementById('list');
  const res = await chrome.storage.local.get(['mistakes']);
  const mistakes = Array.isArray(res.mistakes) ? res.mistakes : [];

  if (!mistakes.length) {
    listEl.innerHTML = '<div class="card">Пока нет сохранённых позиций. Нажмите «В тренажёр» на панели во время игры или разбора.</div>';
    return;
  }

  listEl.innerHTML = mistakes
    .map(
      (m) => \`
    <div class="card">
      <div><strong>\${m.site}</strong> · \${new Date(m.createdAt).toLocaleDateString('ru-RU')}</div>
      <div class="fen">\${m.fen}</div>
      <div class="best">Лучший ход: \${m.bestMove}</div>
      <p>\${m.explanation}</p>
    </div>\`
    )
    .join('');
});
`;

  const readmeTxt = `ChessPilot — Установка расширения для онлайн-помощи в Chrome / Edge / Яндекс Браузере
==================================================================================

1. Распакуйте скачанный архив chesspilot-extension.zip в отдельную папку.
2. Откройте браузер и перейдите по адресу: chrome://extensions
3. В правом верхнем углу включите тумблер «Режим разработчика» (Developer mode).
4. Нажмите «Загрузить распакованное расширение» (Load unpacked) и выберите распакованную папку.
5. Откройте онлайн-партию на Lichess.org или Chess.com — расширение автоматически определит ваш цвет, очередь хода и сразу покажет стрелки на доске и объяснение в ваш ход.

Горячая клавиша: Alt + P быстро скрывает или возвращает панель и стрелки прямо во время игры.
`;

  return [
    {
      path: 'manifest.json',
      language: 'json',
      description: 'Манифест Manifest V3 с поддержкой Lichess, Chess.com, WorldChess и ChessKing.',
      content: manifestJson,
    },
    {
      path: 'background.js',
      language: 'javascript',
      description: 'Фоновый сервис-воркер для настроек, индикатора ON/OFF и базы ошибок.',
      content: backgroundJs,
    },
    {
      path: 'engine-lite.js',
      language: 'javascript',
      description: 'Локальный движок с проверкой легальности ходов, рокировок, шахов и Alpha-Beta поиском.',
      content: engineLiteJs,
    },
    {
      path: 'content.js',
      language: 'javascript',
      description: 'Онлайн-наблюдатель доски (MutationObserver), точное определение очереди хода, SVG-стрелки и перетаскиваемая панель.',
      content: contentJs,
    },
    {
      path: 'content.css',
      language: 'css',
      description: 'Стили плавающей перетаскиваемой панели поверх шахматных сайтов.',
      content: contentCss,
    },
    {
      path: 'popup.html',
      language: 'html',
      description: 'Разметка всплывающего окна расширения с режимом «Только в мой ход».',
      content: popupHtml,
    },
    {
      path: 'popup.css',
      language: 'css',
      description: 'Оформление всплывающего окна управления.',
      content: popupCss,
    },
    {
      path: 'popup.js',
      language: 'javascript',
      description: 'Логика синхронизации настроек между popup и активной вкладкой.',
      content: popupJs,
    },
    {
      path: 'trainer.html',
      language: 'html',
      description: 'Внутренняя страница тренажёра сохранённых ошибок.',
      content: trainerHtml,
    },
    {
      path: 'trainer.js',
      language: 'javascript',
      description: 'Скрипт загрузки и отображения позиций из chrome.storage.local.',
      content: trainerJs,
    },
    {
      path: 'README_INSTALL.txt',
      language: 'text',
      description: 'Пошаговая инструкция по установке и горячим клавишам.',
      content: readmeTxt,
    },
  ];
}

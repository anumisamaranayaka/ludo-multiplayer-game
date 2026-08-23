import React, { useEffect, useMemo, useState } from 'react';
import { database } from '../firebase';
import { ref, update } from 'firebase/database';
import './Board.css';

const COLORS = ['green', 'yellow', 'blue', 'red'];

const COLOR_META = {
  green: { label: 'Green', hex: '#22c55e', start: 0 },
  yellow: { label: 'Yellow', hex: '#facc15', start: 13 },
  blue: { label: 'Blue', hex: '#3b82f6', start: 26 },
  red: { label: 'Red', hex: '#ef4444', start: 39 },
};

// Exactly 52 physical shared-track cells.
// Relative positions 1-51 are shared-track movement. Position 52 enters
// the FIRST coloured home tile. This keeps every dice step exactly one tile.
const MAIN_PATH = [
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0],
];

const YARD_POSITIONS = {
  green: [[1, 1], [1, 4], [4, 1], [4, 4]],
  yellow: [[1, 10], [1, 13], [4, 10], [4, 13]],
  red: [[10, 1], [10, 4], [13, 1], [13, 4]],
  blue: [[10, 10], [10, 13], [13, 10], [13, 13]],
};

// Relative positions 52-56 are the five coloured home tiles.
// 57 is the centre/home. The shared-track path has exactly 52 cells, so
// there is no extra physical tile that can make tokens appear to reverse.
const HOME_PATHS = {
  green: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  yellow: [[5, 7], [4, 7], [3, 7], [2, 7], [1, 7]],
  blue: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  red: [[9, 7], [10, 7], [11, 7], [12, 7], [13, 7]],
};

const SAFE_GLOBAL_INDEXES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

function colorClass(color) {
  return `color-${color}`;
}

function getGlobalIndex(color, relativePosition) {
  if (relativePosition < 1 || relativePosition > 52) return null;
  const start = COLOR_META[color]?.start ?? 0;
  return (start + relativePosition - 1) % 52;
}

function getCoordinateForToken(color, relativePosition, tokenIndex) {
  if (relativePosition === 0) return YARD_POSITIONS[color]?.[tokenIndex] ?? null;
  if (relativePosition >= 1 && relativePosition <= 51) {
    return MAIN_PATH[getGlobalIndex(color, relativePosition)];
  }
  if (relativePosition >= 52 && relativePosition <= 56) {
    return HOME_PATHS[color]?.[relativePosition - 52] ?? null;
  }
  if (relativePosition === 57) return [7, 7];
  return null;
}

function getCellType(row, col) {
  // Four 6x6 yards.
  if (row < 6 && col < 6) return 'yard-green';
  if (row < 6 && col > 8) return 'yard-yellow';
  if (row > 8 && col < 6) return 'yard-red';
  if (row > 8 && col > 8) return 'yard-blue';

  // Centre.
  if (row === 7 && col === 7) return 'center-middle';
  if (HOME_PATHS.green.some(([r, c]) => r === row && c === col)) return 'home-green';
  if (HOME_PATHS.yellow.some(([r, c]) => r === row && c === col)) return 'home-yellow';
  if (HOME_PATHS.blue.some(([r, c]) => r === row && c === col)) return 'home-blue';
  if (HOME_PATHS.red.some(([r, c]) => r === row && c === col)) return 'home-red';

  // Shared path cells.
  const pathIndex = MAIN_PATH.findIndex(([r, c]) => r === row && c === col);
  if (pathIndex !== -1) {
    if ([0, 13, 26, 39].includes(pathIndex)) return 'path-start';
    if (SAFE_GLOBAL_INDEXES.has(pathIndex)) return 'path-safe';
    return 'path-white';
  }

  return 'empty-cell';
}

export default function Board({
  roomCode,
  players = {},
  currentPlayerKey,
  currentTurn,
  diceValue = 0,
  numPlayers = 4,
}) {
  const [isRolling, setIsRolling] = useState(false);
  const [displayDice, setDisplayDice] = useState(diceValue || 0);
  const [hasRolled, setHasRolled] = useState(false);
  const [message, setMessage] = useState('');
  const [movingToken, setMovingToken] = useState(null);

  const isMyTurn = currentPlayerKey === currentTurn;
  const me = players[currentPlayerKey];
  const currentTurnPlayer = players[currentTurn];

  useEffect(() => {
    if (!isRolling) setDisplayDice(Number(diceValue) || 0);
  }, [diceValue, isRolling]);

  useEffect(() => {
    setHasRolled(false);
    setMessage('');
    setMovingToken(null);
  }, [currentTurn]);

  const playerKeys = useMemo(() => {
    return Object.keys(players).filter((key) => players[key]);
  }, [players]);

  const nextPlayerKey = () => {
    const activeKeys = playerKeys;
    if (!activeKeys.length) return currentTurn;
    const index = activeKeys.indexOf(currentTurn);
    return activeKeys[(index + 1) % activeKeys.length];
  };

  const isSafePosition = (color, relativePosition) => {
    if (relativePosition < 1 || relativePosition > 51) return false;
    const global = getGlobalIndex(color, relativePosition);
    return global !== null && SAFE_GLOBAL_INDEXES.has(global);
  };

  const getLegalMoves = () => {
    if (!isMyTurn || !hasRolled || !me?.tokens) return [];

    const dice = Number(diceValue);
    return me.tokens
      .map((pos, index) => {
        if (pos === 57) return null;
        if (pos === 0) return dice === 6 ? { index, newPosition: 1 } : null;
        const target = pos + dice;
        if (target > 57) return null;
        return { index, newPosition: target };
      })
      .filter(Boolean);
  };

  const legalMoves = getLegalMoves();
  const legalIndexes = new Set(legalMoves.map((move) => move.index));

  const setTurn = async (nextKey) => {
    await update(ref(database, `rooms/${roomCode}`), {
      currentTurn: nextKey,
      diceValue: 0,
    });
  };

  const rollDice = async () => {
    if (isRolling || !isMyTurn || hasRolled || !me) return;

    setIsRolling(true);
    setMessage('');

    let count = 0;
    const timer = setInterval(() => {
      setDisplayDice(Math.floor(Math.random() * 6) + 1);
      count += 1;

      if (count >= 10) {
        clearInterval(timer);
        const finalDice = Math.floor(Math.random() * 6) + 1;

        setDisplayDice(finalDice);
        setIsRolling(false);
        setHasRolled(true);

        update(ref(database, `rooms/${roomCode}`), {
          diceValue: finalDice,
        }).catch((error) => console.error('Dice update failed:', error));

        // If no legal move exists, skip automatically after a short delay.
        const possibleMoves = (me.tokens || [])
          .map((pos) => {
            if (pos === 57) return false;
            if (pos === 0) return finalDice === 6;
            return pos + finalDice <= 57;
          })
          .some(Boolean);

        if (!possibleMoves) {
          setMessage('No valid move — turn skipped.');
          setTimeout(async () => {
            setHasRolled(false);
            await setTurn(finalDice === 6 ? currentPlayerKey : nextPlayerKey());
          }, 700);
        }
      }
    }, 90);
  };

  const handleTokenClick = async (playerKey, tokenIndex) => {
    if (!isMyTurn || !hasRolled || playerKey !== currentPlayerKey) return;
    if (!legalIndexes.has(tokenIndex)) {
      setMessage('That token cannot move with this dice value.');
      return;
    }

    const player = players[currentPlayerKey];
    if (!player?.tokens) return;

    const dice = Number(diceValue);
    const oldTokens = [...player.tokens];
    const oldPosition = oldTokens[tokenIndex];
    const newPosition = oldPosition === 0 ? 1 : oldPosition + dice;

    if (newPosition > 57) return;

    setMovingToken(tokenIndex);

    const newTokens = [...oldTokens];
    newTokens[tokenIndex] = newPosition;

    // Capture only on the shared path, never in a safe square.
    let captured = null;
    if (newPosition >= 1 && newPosition <= 51 && !isSafePosition(player.color, newPosition)) {
      const landingGlobal = getGlobalIndex(player.color, newPosition);

      for (const [enemyKey, enemy] of Object.entries(players)) {
        if (enemyKey === currentPlayerKey || !enemy?.tokens) continue;

        const enemyTokens = [...enemy.tokens];
        for (let i = 0; i < enemyTokens.length; i += 1) {
          const enemyPos = enemyTokens[i];
          if (
            enemyPos >= 1 &&
            enemyPos <= 51 &&
            getGlobalIndex(enemy.color, enemyPos) === landingGlobal
          ) {
            enemyTokens[i] = 0;
            captured = { enemyKey, enemyTokens, tokenIndex: i };
            break;
          }
        }
        if (captured) break;
      }
    }

    try {
      await update(ref(database, `rooms/${roomCode}/players/${currentPlayerKey}`), {
        tokens: newTokens,
      });

      if (captured) {
        await update(ref(database, `rooms/${roomCode}/players/${captured.enemyKey}`), {
          tokens: captured.enemyTokens,
        });
      }

      const won = newTokens.every((pos) => pos === 57);

      if (won) {
        await update(ref(database, `rooms/${roomCode}`), {
          status: 'finished',
          winner: currentPlayerKey,
          winnerName: player.name || currentPlayerKey,
          diceValue: 0,
        });
        setMessage('🏆 You won the game!');
        return;
      }

      // 6 or capture = extra turn.
      const extraTurn = dice === 6 || Boolean(captured);
      setHasRolled(false);
      setMovingToken(null);
      setMessage(captured ? '💥 Token captured! Extra turn.' : '');

      await update(ref(database, `rooms/${roomCode}`), {
        currentTurn: extraTurn ? currentPlayerKey : nextPlayerKey(),
        diceValue: 0,
      });
    } catch (error) {
      console.error('Move failed:', error);
      setMessage('Move failed. Please try again.');
      setMovingToken(null);
    }
  };

  const rematch = async () => {
    const updates = {
      status: 'playing',
      winner: null,
      winnerName: null,
      diceValue: 0,
      currentTurn: playerKeys[0] || 'player1',
    };

    playerKeys.forEach((key) => {
      updates[`players/${key}/tokens`] = [0, 0, 0, 0];
    });

    await update(ref(database, `rooms/${roomCode}`), updates);
  };

  const tokensOnCell = (row, col) => {
    const result = [];

    Object.entries(players).forEach(([playerKey, player]) => {
      if (!player?.tokens) return;

      player.tokens.forEach((position, tokenIndex) => {
        const coords = getCoordinateForToken(
          player.color,
          Number(position),
          tokenIndex
        );

        if (coords && coords[0] === row && coords[1] === col) {
          result.push({
            playerKey,
            tokenIndex,
            color: player.color,
            name: player.name || playerKey,
          });
        }
      });
    });

    return result;
  };

  if (players[currentPlayerKey] && Object.values(players).some((p) => p?.tokens?.some((x) => x > 0))) {
    // Normal play; this condition intentionally has no side effects.
  }

  return (
    <div className="game-board-container">
      <div className="board-header">
        <div>
          <div className="game-title-small">🎲 LUDO ARENA</div>
          <div className="turn-subtitle">
            {isMyTurn ? 'Your turn' : `${currentTurnPlayer?.name || 'Player'}'s turn`}
          </div>
        </div>
        <span className="room-badge">ROOM {roomCode}</span>
      </div>

      <div className="player-strip">
        {playerKeys.map((key) => {
          const player = players[key];
          const active = key === currentTurn;
          const mine = key === currentPlayerKey;

          return (
            <div
              key={key}
              className={`mini-player-card ${active ? 'active-turn' : ''} ${mine ? 'is-me' : ''}`}
            >
              <span className={`player-dot ${colorClass(player.color)}`} />
              <span className="mini-player-name">
                {player.name || key}
                {mine ? ' • You' : ''}
              </span>
              {active && <span className="turn-dot">●</span>}
            </div>
          );
        })}
      </div>

      <div className="game-status-banner">
        <span className={isMyTurn ? 'status-your-turn' : 'status-waiting'}>
          {isMyTurn
            ? hasRolled
              ? `🎯 Choose a highlighted token • Dice ${diceValue}`
              : '🎲 Roll the dice'
            : `⏳ Waiting for ${currentTurnPlayer?.name || currentTurn}`}
        </span>
        {message && <span className="game-message">{message}</span>}
      </div>

      <div className="ludo-board-wrapper">
        <div className="ludo-board" aria-label="Ludo board">
          {Array.from({ length: 225 }).map((_, index) => {
            const row = Math.floor(index / 15);
            const col = index % 15;
            const type = getCellType(row, col);
            const cellTokens = tokensOnCell(row, col);

            const isStartCell =
              type === 'path-start';

            return (
              <div key={index} className={`cell ${type}`}>
                {isStartCell && <span className="start-mark">◆</span>}

                {cellTokens.map((token) => {
                  const mine = token.playerKey === currentPlayerKey;
                  const canMove =
                    mine &&
                    isMyTurn &&
                    hasRolled &&
                    legalIndexes.has(token.tokenIndex);

                  return (
                    <button
                      key={`${token.playerKey}-${token.tokenIndex}`}
                      type="button"
                      className={`token-pawn ${colorClass(token.color)} ${
                        canMove ? 'movable-token' : ''
                      } ${movingToken === token.tokenIndex ? 'moving-token' : ''}`}
                      onClick={() => handleTokenClick(token.playerKey, token.tokenIndex)}
                      disabled={!canMove}
                      title={canMove ? 'Move this token' : token.name}
                      aria-label={`${token.name} ${token.tokenIndex + 1}`}
                    >
                      <span className="token-shine" />
                    </button>
                  );
                })}
              </div>
            );
          })}

          <div className="center-home">
            <div className="center-triangle green-triangle" />
            <div className="center-triangle yellow-triangle" />
            <div className="center-triangle blue-triangle" />
            <div className="center-triangle red-triangle" />
            <div className="home-badge">HOME</div>
          </div>
        </div>
      </div>

      <div className="board-bottom">
        <div className={`dice-box ${isRolling ? 'rolling-3d' : ''}`}>
          {displayDice ? displayDice : '–'}
        </div>

        <button
          type="button"
          className="dice-btn"
          onClick={rollDice}
          disabled={isRolling || !isMyTurn || hasRolled}
        >
          {isRolling
            ? 'Rolling…'
            : hasRolled
              ? 'Choose Token'
              : isMyTurn
                ? 'ROLL DICE 🎲'
                : 'WAIT FOR TURN'}
        </button>
      </div>

      <div className="board-help">
        <span>⭐ Safe cells cannot be captured</span>
        <span>•</span>
        <span>6 gets a bonus turn</span>
        <span>•</span>
        <span>Capture gets a bonus turn</span>
      </div>

      {players[currentPlayerKey]?.tokens?.every((pos) => pos === 57) && (
        <div className="winner-panel">
          <div className="winner-icon">🏆</div>
          <h2>YOU WIN!</h2>
          <p>All 4 tokens reached HOME.</p>
          <button type="button" className="rematch-btn" onClick={rematch}>
            🔄 PLAY AGAIN
          </button>
        </div>
      )}

      {/* Global winner overlay is controlled by App through room status. */}
      {Object.keys(players).length === 0 && (
        <div className="empty-state">Waiting for players…</div>
      )}
    </div>
  );
}

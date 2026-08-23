import React, { useEffect, useState } from 'react';
import { database } from './firebase';
import {
  ref,
  set,
  get,
  child,
  onValue,
  update,
  onDisconnect,
  remove,
} from 'firebase/database';
import Board from './components/Board';
import './App.css';

const COLORS = ['green', 'yellow', 'blue', 'red'];

function App() {
  const [playerName, setPlayerName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [numPlayers, setNumPlayers] = useState(4);

  const [inRoom, setInRoom] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [roomPlayers, setRoomPlayers] = useState({});
  const [currentPlayerKey, setCurrentPlayerKey] = useState('');
  const [gameStatus, setGameStatus] = useState('waiting');

  const [diceValue, setDiceValue] = useState(0);
  const [currentTurn, setCurrentTurn] = useState('player1');
  const [winnerName, setWinnerName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {};
  }, []);

  const listenToRoom = (code) => {
    const roomRef = ref(database, `rooms/${code}`);

    return onValue(roomRef, (snapshot) => {
      const data = snapshot.val();

      if (!data) {
        setInRoom(false);
        setRoomPlayers({});
        setGameStatus('waiting');
        return;
      }

      setRoomPlayers(data.players || {});
      setGameStatus(data.status || 'waiting');
      setDiceValue(Number(data.diceValue) || 0);
      setCurrentTurn(data.currentTurn || 'player1');
      setWinnerName(data.winnerName || '');
    });
  };

  const setupPlayerDisconnect = async (code, playerKey) => {
    const playerRef = ref(database, `rooms/${code}/players/${playerKey}`);
    await onDisconnect(playerRef).remove();
  };

  const generateRoomCode = async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const code = Math.floor(1000 + Math.random() * 9000).toString();
      const snapshot = await get(ref(database, `rooms/${code}`));
      if (!snapshot.exists()) return code;
    }
    throw new Error('Could not generate a unique room code.');
  };

  const createRoom = async () => {
    setError('');

    if (!playerName.trim()) {
      setError('Please enter your name.');
      return;
    }

    try {
      const newRoomCode = await generateRoomCode();
      const roomRef = ref(database, `rooms/${newRoomCode}`);

      const roomData = {
        host: playerName.trim(),
        hostKey: 'player1',
        numPlayers,
        status: 'waiting',
        diceValue: 0,
        currentTurn: 'player1',
        winner: '',
        winnerName: '',
        players: {
          player1: {
            name: playerName.trim(),
            color: 'green',
            ready: true,
            tokens: [0, 0, 0, 0],
          },
        },
      };

      await set(roomRef, roomData);
      await setupPlayerDisconnect(newRoomCode, 'player1');

      setRoomCode(newRoomCode);
      setCurrentPlayerKey('player1');
      setIsHost(true);
      setInRoom(true);

      listenToRoom(newRoomCode);
    } catch (err) {
      console.error(err);
      setError('Could not create the room. Please try again.');
    }
  };

  const joinRoom = async () => {
    setError('');

    if (!playerName.trim() || !roomCode.trim()) {
      setError('Enter your name and room code.');
      return;
    }

    const code = roomCode.trim();
    if (!/^\d{4}$/.test(code)) {
      setError('Room code must be 4 digits.');
      return;
    }

    try {
      const roomSnapshot = await get(child(ref(database), `rooms/${code}`));

      if (!roomSnapshot.exists()) {
        setError('Room not found.');
        return;
      }

      const roomData = roomSnapshot.val();

      if (roomData.status !== 'waiting') {
        setError('This game has already started.');
        return;
      }

      const players = roomData.players || {};
      const playerKeys = Object.keys(players);

      if (playerKeys.length >= Number(roomData.numPlayers || 4)) {
        setError('This room is full.');
        return;
      }

      const availableNumber = [1, 2, 3, 4].find(
        (n) => !players[`player${n}`]
      );

      if (!availableNumber) {
        setError('No player slot is available.');
        return;
      }

      const newPlayerKey = `player${availableNumber}`;
      const assignedColor = COLORS[availableNumber - 1];

      await set(ref(database, `rooms/${code}/players/${newPlayerKey}`), {
        name: playerName.trim(),
        color: assignedColor,
        ready: false,
        tokens: [0, 0, 0, 0],
      });

      await setupPlayerDisconnect(code, newPlayerKey);

      setRoomCode(code);
      setCurrentPlayerKey(newPlayerKey);
      setIsHost(false);
      setInRoom(true);

      listenToRoom(code);
    } catch (err) {
      console.error(err);
      setError('Could not join the room.');
    }
  };

  const toggleReady = async () => {
    const currentPlayer = roomPlayers[currentPlayerKey];
    if (!currentPlayer || gameStatus !== 'waiting') return;

    await update(
      ref(database, `rooms/${roomCode}/players/${currentPlayerKey}`),
      { ready: !currentPlayer.ready }
    );
  };

  const startGame = async () => {
    const players = roomPlayers;
    const keys = Object.keys(players);

    if (keys.length < 2) {
      setError('At least 2 players are required.');
      return;
    }

    const allReady = keys.every((key) => players[key]?.ready);

    if (!allReady) {
      setError('Every connected player must be Ready.');
      return;
    }

    const firstTurn = keys[0];

    await update(ref(database, `rooms/${roomCode}`), {
      status: 'playing',
      currentTurn: firstTurn,
      diceValue: 0,
      winner: '',
      winnerName: '',
    });
  };

  const leaveRoom = async () => {
    try {
      if (roomCode && currentPlayerKey) {
        await remove(
          ref(database, `rooms/${roomCode}/players/${currentPlayerKey}`)
        );
      }
    } catch (err) {
      console.error(err);
    }

    setInRoom(false);
    setRoomPlayers({});
    setRoomCode('');
    setCurrentPlayerKey('');
    setIsHost(false);
    setGameStatus('waiting');
    setWinnerName('');
    setError('');
  };

  const rematch = async () => {
    const keys = Object.keys(roomPlayers);

    const updates = {
      status: 'playing',
      currentTurn: keys[0] || 'player1',
      diceValue: 0,
      winner: '',
      winnerName: '',
    };

    keys.forEach((key) => {
      updates[`players/${key}/tokens`] = [0, 0, 0, 0];
    });

    await update(ref(database, `rooms/${roomCode}`), updates);
  };

  return (
    <div className="app-container">
      <div className="app-glow glow-one" />
      <div className="app-glow glow-two" />

      <header className="app-header">
        <div className="brand-mark">🎲</div>
        <div>
          <h1 className="title">LUDO ARENA</h1>
          <p className="subtitle">Real-time multiplayer board battle</p>
        </div>
      </header>

      {!inRoom ? (
        <div className="home-layout">
          <div className="hero-card">
            <div className="hero-badge">⚡ ONLINE MULTIPLAYER</div>
            <h2>Play Ludo.<br /><span>Challenge Friends.</span></h2>
            <p>
              Create a private room, invite your friends with a 4-digit code,
              and race your four tokens to HOME.
            </p>

            <div className="feature-row">
              <span>🎲 Real-time dice</span>
              <span>💥 Captures</span>
              <span>🏆 Victory</span>
            </div>
          </div>

          <div className="card home-card">
            <div className="section-title">
              <span>👤</span>
              <div>
                <h2>Enter the Arena</h2>
                <p>Choose a name to continue</p>
              </div>
            </div>

            {error && <div className="error-box">⚠️ {error}</div>}

            <div className="input-group">
              <label>Your Name</label>
              <input
                type="text"
                maxLength={18}
                placeholder="e.g. Anumi"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                className="input-field"
              />
            </div>

            <div className="mode-card">
              <div>
                <span className="mode-icon">👥</span>
                <div>
                  <strong>Players</strong>
                  <small>Choose room size</small>
                </div>
              </div>

              <select
                value={numPlayers}
                onChange={(e) => setNumPlayers(Number(e.target.value))}
                className="player-select"
              >
                <option value={2}>2 Players</option>
                <option value={4}>4 Players</option>
              </select>
            </div>

            <button onClick={createRoom} className="btn primary-btn">
              CREATE ROOM <span>→</span>
            </button>

            <div className="or-divider"><span>OR</span></div>

            <div className="join-row">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder="4-digit room code"
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.replace(/\D/g, '').slice(0, 4))
                }
                className="input-field"
              />
              <button onClick={joinRoom} className="btn secondary-btn">
                JOIN
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className={`room-shell ${gameStatus === 'playing' || gameStatus === 'finished' ? 'wide' : ''}`}>
          {gameStatus === 'waiting' && (
            <div className="card waiting-card">
              <div className="room-top">
                <div>
                  <span className="eyebrow">PRIVATE ROOM</span>
                  <h2>Waiting for players</h2>
                </div>
                <button className="icon-btn" onClick={leaveRoom} title="Leave room">✕</button>
              </div>

              <div className="big-room-code">
                <span>{roomCode}</span>
                <button
                  onClick={() => navigator.clipboard?.writeText(roomCode)}
                  title="Copy room code"
                >
                  📋
                </button>
              </div>

              <p className="room-hint">
                Share this code with your friends.
              </p>

              {error && <div className="error-box">⚠️ {error}</div>}

              <div className="players-list">
                {Object.entries(roomPlayers).map(([key, player]) => (
                  <div key={key} className="player-item">
                    <div className="player-main">
                      <span
                        className="player-avatar"
                        style={{ backgroundColor: player.color }}
                      >
                        {player.name?.charAt(0)?.toUpperCase() || '?'}
                      </span>
                      <div>
                        <strong>{player.name}</strong>
                        <small>
                          {key === currentPlayerKey ? 'You' : 'Player'}
                        </small>
                      </div>
                    </div>

                    <span className={`ready-pill ${player.ready ? 'ready' : ''}`}>
                      {player.ready ? '● READY' : '○ WAITING'}
                    </span>
                  </div>
                ))}
              </div>

              <button
                onClick={toggleReady}
                className={`btn ready-btn ${
                  roomPlayers[currentPlayerKey]?.ready ? 'cancel-ready' : ''
                }`}
              >
                {roomPlayers[currentPlayerKey]?.ready
                  ? '✓ READY — CLICK TO CANCEL'
                  : 'I AM READY'}
              </button>

              {isHost && (
                <button
                  onClick={startGame}
                  className="btn start-btn"
                >
                  START GAME 🚀
                </button>
              )}

              {!isHost && (
                <p className="host-hint">The host will start the game when everyone is ready.</p>
              )}
            </div>
          )}

          {gameStatus === 'playing' && (
            <Board
              roomCode={roomCode}
              players={roomPlayers}
              currentPlayerKey={currentPlayerKey}
              currentTurn={currentTurn}
              diceValue={diceValue}
              numPlayers={numPlayers}
            />
          )}

          {gameStatus === 'finished' && (
            <div className="finished-shell">
              <div className="finished-card">
                <div className="confetti">✦ ✧ ✦</div>
                <div className="trophy">🏆</div>
                <span className="eyebrow">GAME OVER</span>
                <h2>{winnerName || 'Winner'} WON!</h2>
                <p>All four tokens reached HOME.</p>

                <div className="final-players">
                  {Object.entries(roomPlayers).map(([key, player]) => (
                    <div
                      key={key}
                      className="final-player"
                    >
                      <span
                        className="player-avatar"
                        style={{ backgroundColor: player.color }}
                      >
                        {player.name?.charAt(0)?.toUpperCase() || '?'}
                      </span>
                      <span>{player.name}</span>
                    </div>
                  ))}
                </div>

                <button className="btn start-btn" onClick={rematch}>
                  🔄 REMATCH
                </button>
                <button className="btn ghost-btn" onClick={leaveRoom}>
                  LEAVE ROOM
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;

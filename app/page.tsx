'use client';

import { useState, useEffect, useRef, useCallback, FormEvent } from 'react';
import GameSounds from './utils/sounds';
import Timer from './components/Timer';
import WordDisplay from './components/WordDisplay';
import { speakWord } from './utils/speechUtils';
import DifficultySelector from './components/DifficultySelector';
import RoundSelector from './components/RoundSelector';
import GameTitle from './components/GameTitle';

interface Player {
  id: string;
  username: string;
  score: number;
}

interface AttemptResult {
  id: number;
  playerId: string;
  playerName: string;
  word: string;
  attempt: string;
  correct: boolean;
  timedOut: boolean;
}

interface Game {
  roomId: string;
  host: string;
  players: Player[];
  status: 'waiting' | 'playing' | 'completed';
  currentRound: number;
  totalRounds: number;
  difficulty: string;
  currentTurn: number;
  turnSequence: number;
  timeRemaining: number;
  currentWord?: string;
  currentDefinition?: string;
  currentPartOfSpeech?: string;
  lastAttemptResult?: AttemptResult | null;
  winner?: Player | null;
}

const getApiUrl = (path: string): string => {
  const baseUrl = (process.env.NEXT_PUBLIC_SERVER_URL || '').replace(/\/$/, '');
  return `${baseUrl}${path}`;
};

export default function Home() {
  const [username, setUsername] = useState<string>('');
  const [sessionId, setSessionId] = useState<string>('');
  const [screen, setScreen] = useState<'welcome' | 'lobby' | 'waiting' | 'game' | 'victory'>('welcome');
  const [gameCode, setGameCode] = useState<string>('');
  const [currentGame, setCurrentGame] = useState<Game | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [creatingGame, setCreatingGame] = useState(false);
  const [submittingAttempt, setSubmittingAttempt] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [currentWord, setCurrentWord] = useState<string>('');
  const [wordDefinition, setWordDefinition] = useState<string>('');
  const [partOfSpeech, setPartOfSpeech] = useState<string>('');
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [attemptResult, setAttemptResult] = useState<AttemptResult | null>(null);
  const [message, setMessage] = useState<string>('');
  const [spellAttempt, setSpellAttempt] = useState<string>('');
  const [speechEnabled, setSpeechEnabled] = useState<boolean>(true);
  const [wordDifficulty, setWordDifficulty] = useState<string>('mixed');
  const [gameRounds, setGameRounds] = useState<number>(5);
  const [winner, setWinner] = useState<Player | null>(null);

  const speechEnabledRef = useRef<boolean>(speechEnabled);
  const lastTurnSeqRef = useRef<number>(0);
  const lastAttemptIdRef = useRef<number>(0);
  const lastTimerWarnSeqRef = useRef<number>(0);
  const completedRoomRef = useRef<string>('');
  const pronounceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    speechEnabledRef.current = speechEnabled;
  }, [speechEnabled]);

  useEffect(() => {
    GameSounds.initialize();
    return () => {
      if (pronounceTimeoutRef.current) {
        clearTimeout(pronounceTimeoutRef.current);
      }
    };
  }, []);

  const resetGameTracking = useCallback(() => {
    lastTurnSeqRef.current = 0;
    lastAttemptIdRef.current = 0;
    lastTimerWarnSeqRef.current = 0;
    completedRoomRef.current = '';
    if (pronounceTimeoutRef.current) {
      clearTimeout(pronounceTimeoutRef.current);
      pronounceTimeoutRef.current = null;
    }
    setCurrentWord('');
    setWordDefinition('');
    setPartOfSpeech('');
    setAttemptResult(null);
    setMessage('');
    setTimeRemaining(0);
    setWinner(null);
  }, []);

  const applyGameState = useCallback((game: Game) => {
    setCurrentGame(game);
    setTimeRemaining(game.timeRemaining ?? 0);

    if (game.status === 'waiting') {
      if (game.difficulty) setWordDifficulty(game.difficulty);
      if (game.totalRounds) setGameRounds(game.totalRounds);
    }

    if (game.lastAttemptResult && game.lastAttemptResult.id !== lastAttemptIdRef.current) {
      lastAttemptIdRef.current = game.lastAttemptResult.id;
      setAttemptResult(game.lastAttemptResult);

      if (game.lastAttemptResult.correct) {
        GameSounds.playCorrect();
        setMessage('');
      } else if (game.lastAttemptResult.timedOut) {
        setMessage(`Time's up! The word was "${game.lastAttemptResult.word}"`);
      } else {
        GameSounds.playIncorrect();
        setMessage('');
      }
    }

    if (game.status === 'playing') {
      setScreen('game');
      setCurrentWord(game.currentWord || '');
      setWordDefinition(game.currentDefinition || '');
      setPartOfSpeech(game.currentPartOfSpeech || '');

      if (game.turnSequence && game.turnSequence !== lastTurnSeqRef.current) {
        lastTurnSeqRef.current = game.turnSequence;

        if (pronounceTimeoutRef.current) {
          clearTimeout(pronounceTimeoutRef.current);
        }

        const wordToSpeak = game.currentWord;
        if (wordToSpeak) {
          pronounceTimeoutRef.current = setTimeout(() => {
            if (speechEnabledRef.current) {
              speakWord(wordToSpeak);
            }
          }, 1000);
        }
      }

      if (
        game.timeRemaining > 0 &&
        game.timeRemaining <= 11 &&
        game.turnSequence &&
        lastTimerWarnSeqRef.current !== game.turnSequence
      ) {
        lastTimerWarnSeqRef.current = game.turnSequence;
        GameSounds.playTimer();
      }
    } else if (game.status === 'completed') {
      if (completedRoomRef.current !== game.roomId) {
        completedRoomRef.current = game.roomId;
        const gameWinner = game.winner || null;
        setWinner(gameWinner);
        if (gameWinner) {
          setMessage(`Game over! ${gameWinner.username} wins with ${gameWinner.score} points!`);
        }
        GameSounds.playVictory();
        setScreen('victory');
      }
    }
  }, []);

  // Verify existing session once on mount
  useEffect(() => {
    const verifySession = async () => {
      setSessionLoading(true);
      try {
        const storedSessionId = localStorage.getItem('wordzSessionId');
        if (!storedSessionId) {
          setSessionLoading(false);
          return;
        }

        const response = await fetch(getApiUrl('/api/sessions/verify'), {
          headers: {
            'x-session-id': storedSessionId,
          },
        });

        const data = await response.json();

        if (response.ok && data.valid) {
          setUsername(data.username);
          setSessionId(data.sessionId);
          setScreen('lobby');
        } else {
          localStorage.removeItem('wordzSessionId');
          localStorage.removeItem('wordzUsername');
        }
      } catch (error) {
        console.error('Session verification error:', error);
      } finally {
        setSessionLoading(false);
      }
    };

    verifySession();
  }, []);

  // Poll game state while in waiting room or active game
  useEffect(() => {
    if ((screen !== 'waiting' && screen !== 'game') || !currentGame?.roomId) {
      return;
    }

    const roomId = currentGame.roomId;
    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const response = await fetch(getApiUrl(`/api/games/${roomId}`), {
          cache: 'no-store',
        });
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled && data.game) {
          applyGameState(data.game);
        }
      } catch (error) {
        console.error('Error polling game state:', error);
      } finally {
        inFlight = false;
      }
    };

    const interval = setInterval(poll, 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [screen, currentGame?.roomId, applyGameState]);

  const handleUsernameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage('');

    if (username.trim()) {
      try {
        const response = await fetch(getApiUrl('/api/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ username: username.trim() }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Failed to register');
        }

        setSessionId(data.sessionId);
        setUsername(data.username);
        setScreen('lobby');

        localStorage.setItem('wordzSessionId', data.sessionId);
        localStorage.setItem('wordzUsername', data.username);
      } catch (error) {
        console.error('Registration error:', error);
        setErrorMessage(error instanceof Error ? error.message : 'Unknown error occurred');
      } finally {
        setIsLoading(false);
      }
    } else {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    if (currentGame?.roomId && sessionId) {
      fetch(getApiUrl(`/api/games/${currentGame.roomId}/leave`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      }).catch(() => {});
    }

    localStorage.removeItem('wordzSessionId');
    localStorage.removeItem('wordzUsername');
    resetGameTracking();
    setCurrentGame(null);
    setGameCode('');
    setSessionId('');
    setUsername('');
    setScreen('welcome');
  };

  const handleCreateGame = async () => {
    if (!sessionId) {
      setErrorMessage('You must register before creating a game');
      return;
    }

    setCreatingGame(true);
    setErrorMessage('');
    resetGameTracking();

    try {
      const response = await fetch(getApiUrl('/api/games'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username,
          sessionId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create game');
      }

      setCurrentGame(data.game);
      setGameCode(data.roomId);
      setWordDifficulty(data.game.difficulty || 'mixed');
      setGameRounds(data.game.totalRounds || 5);
      setScreen('waiting');

      localStorage.setItem('wordzLastGameRoom', data.roomId);
    } catch (error) {
      console.error('Game creation error:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Unknown error occurred');
    } finally {
      setCreatingGame(false);
    }
  };

  const handleJoinGame = async (e: FormEvent) => {
    e.preventDefault();
    if (!gameCode.trim() || !sessionId) return;

    setErrorMessage('');
    resetGameTracking();

    try {
      const normalizedCode = gameCode.trim().toUpperCase();
      const response = await fetch(getApiUrl(`/api/games/${normalizedCode}/join`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username,
          sessionId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to join game');
      }

      setGameCode(data.game.roomId);
      setScreen(data.game.status === 'playing' ? 'game' : 'waiting');
      applyGameState(data.game);
    } catch (error) {
      console.error('Join game error:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Failed to join game');
    }
  };

  const handleSpellingAttempt = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentGame || !spellAttempt.trim() || submittingAttempt) return;

    setSubmittingAttempt(true);
    setErrorMessage('');
    const attempt = spellAttempt.trim();
    setSpellAttempt('');

    try {
      const response = await fetch(getApiUrl(`/api/games/${currentGame.roomId}/attempt`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId,
          attempt,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to submit attempt');
      }

      if (data.game) {
        applyGameState(data.game);
      }
    } catch (error) {
      console.error('Attempt error:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Failed to submit attempt');
    } finally {
      setSubmittingAttempt(false);
    }
  };

  const handleStartGame = async () => {
    if (!currentGame?.roomId || !sessionId) return;

    setErrorMessage('');
    try {
      const response = await fetch(getApiUrl(`/api/games/${currentGame.roomId}/start`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId,
          difficulty: wordDifficulty,
          rounds: gameRounds,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to start game');
      }

      if (data.game) {
        applyGameState(data.game);
      }
    } catch (error) {
      console.error('Start game error:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Failed to start game');
    }
  };

  const toggleSpeech = () => {
    setSpeechEnabled(!speechEnabled);
    if (speechEnabled && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const handleDifficultyChange = async (difficulty: string) => {
    setWordDifficulty(difficulty);
    if (!currentGame?.roomId || !sessionId) return;

    try {
      const response = await fetch(getApiUrl(`/api/games/${currentGame.roomId}/settings`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, difficulty }),
      });
      const data = await response.json();
      if (response.ok && data.game) {
        setCurrentGame(data.game);
      }
    } catch (error) {
      console.error('Error updating difficulty:', error);
    }
  };

  const handleRoundsChange = async (rounds: number) => {
    setGameRounds(rounds);
    if (!currentGame?.roomId || !sessionId) return;

    try {
      const response = await fetch(getApiUrl(`/api/games/${currentGame.roomId}/settings`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, rounds }),
      });
      const data = await response.json();
      if (response.ok && data.game) {
        setCurrentGame(data.game);
      }
    } catch (error) {
      console.error('Error updating rounds:', error);
    }
  };

  const handleReturnToLobby = () => {
    resetGameTracking();
    setCurrentGame(null);
    setGameCode('');
    setErrorMessage('');
    setScreen('lobby');
  };

  const renderLogoutButton = () => (
    <button
      onClick={handleLogout}
      className="mt-8 text-sm text-red-500 hover:text-red-700 mx-auto block skribbl-button skribbl-button-danger"
      style={{ fontSize: '0.9rem', padding: '0.5rem 1rem' }}
    >
      Log Out
    </button>
  );

  const renderScreen = () => {
    switch (screen) {
      case 'welcome':
        return (
          <>
            <GameTitle className="mb-16" />

            <div className="max-w-md mx-auto skribbl-card">
              <form onSubmit={handleUsernameSubmit}>
                <div className="mb-4">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="skribbl-input"
                    placeholder="Enter your name"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="w-full skribbl-button"
                  disabled={isLoading}
                >
                  {isLoading ? 'Registering...' : 'Continue'}
                </button>
              </form>
              {errorMessage && (
                <div className="mt-4 skribbl-message skribbl-message-error">
                  {errorMessage}
                </div>
              )}
            </div>
          </>
        );

      case 'lobby':
        return (
          <div className="max-w-md mx-auto">
            <GameTitle />

            <div className="skribbl-card p-8">
              <h1 className="skribbl-header">Game Lobby</h1>
              <div className="mb-6">
                <button
                  onClick={handleCreateGame}
                  className="w-full skribbl-button mb-4"
                  disabled={creatingGame}
                >
                  {creatingGame ? 'Creating Game...' : 'Create New Game'}
                </button>
                <p className="text-center text-gray-500 mb-4 font-medium">- OR -</p>
                <form onSubmit={handleJoinGame}>
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      value={gameCode}
                      onChange={(e) => setGameCode(e.target.value.toUpperCase())}
                      className="flex-1 skribbl-input"
                      placeholder="Enter game code"
                      required
                    />
                    <button
                      type="submit"
                      className="skribbl-button skribbl-button-secondary"
                    >
                      Join
                    </button>
                  </div>
                </form>
              </div>
              {errorMessage && (
                <p className="skribbl-message skribbl-message-error">{errorMessage}</p>
              )}
              {renderLogoutButton()}
            </div>
          </div>
        );

      case 'waiting':
        return (
          <div className="max-w-5xl mx-auto">
            <GameTitle />

            <div className="skribbl-card p-8 relative">
              <h1 className="skribbl-header">Waiting Room</h1>

              <div className="flex flex-col md:flex-row gap-6">
                <div className="md:w-1/3">
                  <h2 className="font-semibold mb-2">Players ({currentGame?.players.length || 0}):</h2>
                  <ul className="skribbl-list">
                    {currentGame?.players.map((player) => (
                      <li key={player.id} className="skribbl-list-item flex justify-between items-center">
                        <span className="truncate mr-2">{player.username}</span>
                        {player.id === currentGame.host && (
                          <span className="shrink-0 skribbl-badge skribbl-badge-host">Host</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="md:w-2/3">
                  <div className="flex flex-col md:flex-row gap-6">
                    <div className="md:w-1/2 flex flex-col">
                      <div className="mb-4">
                        <p className="text-center text-black mb-2">Game Code:</p>
                        <div className="skribbl-game-code">{gameCode}</div>
                        <p className="text-center text-sm text-black font-medium">
                          Share this code with friends to join your game
                        </p>
                      </div>

                      {currentGame?.host === sessionId && (
                        <div className="mt-auto">
                          <div className="flex justify-center mt-4">
                            <button
                              className="skribbl-button skribbl-button-success w-auto px-8"
                              disabled={currentGame.players.length < 2}
                              onClick={handleStartGame}
                            >
                              {currentGame.players.length < 2
                                ? 'Need at least 2 players'
                                : 'Start Game'}
                            </button>
                          </div>

                          <p className="text-xs text-black font-medium mt-2 text-center">
                            {wordDifficulty !== 'mixed'
                              ? `Game will use ${wordDifficulty} difficulty words`
                              : 'Game will use a mix of all difficulty levels'} with {gameRounds} rounds
                          </p>
                        </div>
                      )}
                    </div>

                    {currentGame?.host === sessionId && (
                      <div className="md:w-1/2">
                        <div className="skribbl-message h-full">
                          <h2 className="font-semibold mb-4">Game Settings</h2>

                          <DifficultySelector
                            onSelect={handleDifficultyChange}
                            selectedDifficulty={wordDifficulty}
                          />

                          <RoundSelector
                            onSelect={handleRoundsChange}
                            selectedRounds={gameRounds}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {errorMessage && (
                    <div className="mt-4 skribbl-message skribbl-message-error">
                      {errorMessage}
                    </div>
                  )}
                </div>
              </div>

              {renderLogoutButton()}
            </div>
          </div>
        );

      case 'game': {
        const isActivePlayer = sessionId === currentGame?.players[currentGame?.currentTurn]?.id;

        return (
          <div className="max-w-6xl mx-auto">
            <GameTitle />

            <div className="flex flex-col md:flex-row gap-6">
              <div className="md:w-1/4">
                <div className="skribbl-card p-4">
                  <h2 className="text-lg font-semibold mb-2">Players</h2>
                  <ul className="skribbl-list">
                    {currentGame?.players.map((player) => (
                      <li key={player.id} className="skribbl-list-item flex justify-between items-center">
                        <div className="flex items-center flex-1 min-w-0 mr-2">
                          <span className="font-medium truncate">{player.username}</span>
                          {player.id === currentGame.players[currentGame.currentTurn]?.id && (
                            <span className="ml-2 shrink-0 skribbl-badge skribbl-badge-turn">
                              {player.id === sessionId ? 'You' : 'Turn'}
                            </span>
                          )}
                        </div>
                        <span className="font-bold shrink-0">{player.score} pts</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="md:w-3/4">
                <div className="skribbl-card p-8 relative">
                  <h1 className="skribbl-header">Spelling Game</h1>

                  <div className="mb-4 text-center">
                    <p className="text-black font-medium">
                      Round <span className="font-bold">{currentGame?.currentRound || 0}</span> of <span className="font-bold">{currentGame?.totalRounds || 5}</span>
                    </p>
                  </div>

                  <Timer timeRemaining={timeRemaining} maxTime={30} />

                  <WordDisplay
                    word={currentWord}
                    partOfSpeech={partOfSpeech}
                    definition={wordDefinition}
                    isActivePlayer={isActivePlayer}
                  />

                  <div className="mb-6 text-center">
                    {currentGame && currentGame.players && currentGame.players[currentGame.currentTurn] && (
                      <p className="font-medium">
                        Current player: <span className="font-bold">{currentGame.players[currentGame.currentTurn].username}</span>
                        {isActivePlayer && <span className="ml-2 skribbl-badge skribbl-badge-you">You&apos;re up!</span>}
                      </p>
                    )}
                  </div>

                  {isActivePlayer && (
                    <form onSubmit={handleSpellingAttempt} className="mb-8">
                      <div className="mb-4">
                        <div className="flex justify-between items-center mb-2">
                          <label htmlFor="attempt" className="block text-gray-700 font-medium">Your Spelling</label>
                        </div>
                        <input
                          id="attempt"
                          type="text"
                          value={spellAttempt}
                          onChange={(e) => setSpellAttempt(e.target.value)}
                          className="skribbl-input"
                          placeholder="Type your spelling here"
                          autoComplete="off"
                          autoFocus
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full skribbl-button"
                        disabled={submittingAttempt}
                      >
                        {submittingAttempt ? 'Submitting...' : 'Submit'}
                      </button>
                    </form>
                  )}

                  {!isActivePlayer && (
                    <div className="mb-8 skribbl-message skribbl-message-info text-center">
                      <p>Waiting for {currentGame?.players[currentGame?.currentTurn]?.username} to spell the word...</p>
                    </div>
                  )}

                  {attemptResult && (
                    <div className={`mb-8 skribbl-message ${attemptResult.correct ? 'skribbl-message-success' : 'skribbl-message-error'}`}>
                      <p className="font-semibold">
                        {attemptResult.playerName}&apos;s attempt:
                      </p>
                      <p className="my-1">
                        Word: <span className="font-medium">{attemptResult.word}</span>
                      </p>
                      <p className="my-1">
                        Spelling: <span className={`font-medium ${attemptResult.correct ? 'text-green-600' : 'text-red-600'}`}>{attemptResult.attempt}</span>
                      </p>
                      <p className={`mt-2 ${attemptResult.correct ? 'text-green-600' : 'text-red-600'}`}>
                        {attemptResult.correct ? 'Correct!' : attemptResult.timedOut ? "Time's up!" : 'Incorrect'}
                      </p>
                    </div>
                  )}

                  {message && (
                    <div className="mb-8 skribbl-message skribbl-message-info">
                      <p className="text-black">{message}</p>
                    </div>
                  )}

                  {errorMessage && (
                    <div className="mb-8 skribbl-message skribbl-message-error">
                      <p className="text-black">{errorMessage}</p>
                    </div>
                  )}

                  <div className="absolute top-4 right-4">
                    <button
                      onClick={toggleSpeech}
                      className="p-2 rounded-full bg-gray-100 hover:bg-gray-200 border-2 border-black"
                      title={speechEnabled ? 'Mute pronunciation' : 'Enable pronunciation'}
                    >
                      {speechEnabled ? (
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071a1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414z" clipRule="evenodd" />
                        </svg>
                      ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM12.293 7.293a1 1 0 011.414 1.414L10.414 12l3.293 3.293a1 1 0 01-1.414 1.414L9 13.414l-3.293 3.293a1 1 0 01-1.414-1.414L7.586 12 4.293 8.707a1 1 0 011.414-1.414L9 10.586l3.293-3.293z" clipRule="evenodd" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      }

      case 'victory':
        return (
          <div className="max-w-5xl mx-auto">
            <GameTitle />

            <div className="skribbl-card p-8 relative">
              <h1 className="skribbl-header mb-6">Game Over!</h1>

              <div className="flex flex-col items-center mb-8">
                <div className="mb-6">
                  <div className="relative inline-block">
                    <svg className="w-24 h-24 text-yellow-400" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118l-2.799-2.034c-.784-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" clipRule="evenodd" />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-white font-bold text-xl">1</span>
                    </div>
                  </div>
                </div>

                <h2 className="text-2xl font-bold mb-2">
                  🎉 {winner?.username} wins! 🎉
                </h2>
                <p className="text-lg text-gray-700 mb-6">
                  Final score: <span className="font-bold">{winner?.score}</span> points
                </p>
              </div>

              <div className="mb-8">
                <h3 className="font-semibold mb-3 text-lg">Final Rankings</h3>
                <ul className="skribbl-list">
                  {currentGame?.players
                    .slice()
                    .sort((a, b) => b.score - a.score)
                    .map((player, index) => (
                      <li key={player.id} className="skribbl-list-item flex justify-between items-center">
                        <div className="flex items-center flex-1 min-w-0 mr-2">
                          <span className="mr-3 font-bold shrink-0">{index + 1}.</span>
                          <span className="font-medium truncate">{player.username}</span>
                          {index === 0 && (
                            <span className="ml-2 shrink-0 skribbl-badge skribbl-badge-success">
                              Winner!
                            </span>
                          )}
                          {player.id === sessionId && (
                            <span className="ml-2 shrink-0 skribbl-badge skribbl-badge-you">
                              You
                            </span>
                          )}
                        </div>
                        <span className="font-bold shrink-0">{player.score} pts</span>
                      </li>
                    ))}
                </ul>
              </div>

              <div className="flex flex-col sm:flex-row justify-center gap-4">
                <button
                  onClick={handleReturnToLobby}
                  className="skribbl-button skribbl-button-primary w-full sm:w-auto"
                >
                  Return to Lobby
                </button>
                <button
                  onClick={handleLogout}
                  className="skribbl-button skribbl-button-secondary w-full sm:w-auto"
                >
                  Log Out
                </button>
              </div>
            </div>
          </div>
        );

      default:
        return <div>Loading...</div>;
    }
  };

  if (sessionLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <GameTitle className="mb-8" />
        <div className="skribbl-card p-6 text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-black">Verifying session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      {renderScreen()}
    </div>
  );
}

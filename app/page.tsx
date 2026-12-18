'use client'; // This is needed for client-side components in Next.js App Router

import { useState, useEffect, useRef, FormEvent } from 'react';
import io, { Socket } from 'socket.io-client';
import GameSounds from './utils/sounds';
import Timer from './components/Timer';
import WordDisplay from './components/WordDisplay';
import { speakWord } from './utils/speechUtils';
import DifficultySelector from './components/DifficultySelector';
import RoundSelector from './components/RoundSelector';
import GameTitle from './components/GameTitle';

// Define interfaces for TypeScript
interface Player {
  id: string;
  username: string;
  score: number;
}

interface Game {
  roomId: string;
  host: string;
  players: Player[];
  status: string;
  currentRound: number;
  totalRounds: number;
  currentTurn: number;
  currentWord?: string;
  guessedWords: string[];
  roundWords: string[];
}

// Add this helper function near the top of the file after imports
const getApiUrl = (path: string): string => {
  const baseUrl = process.env.NEXT_PUBLIC_SERVER_URL || 'https://wordz-production.up.railway.app';
  return `${baseUrl}${path}`;
};

export default function Home() {
  // State with proper TypeScript types
  const [username, setUsername] = useState<string>('');
  const [sessionId, setSessionId] = useState<string>('');
  const [screen, setScreen] = useState<'welcome' | 'lobby' | 'waiting' | 'game' | 'victory'>('welcome');
  const [gameCode, setGameCode] = useState<string>('');
  const [currentGame, setCurrentGame] = useState<Game | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [creatingGame, setCreatingGame] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [currentWord, setCurrentWord] = useState<string>('');
  const [wordDefinition, setWordDefinition] = useState<string>('');
  const [partOfSpeech, setPartOfSpeech] = useState<string>('');
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [attemptResult, setAttemptResult] = useState<{
    playerId: string;
    playerName: string;
    word: string;
    attempt: string;
    correct: boolean;
    timedOut: boolean;
  } | null>(null);
  const [message, setMessage] = useState<string>('');
  const [spellAttempt, setSpellAttempt] = useState<string>('');
  const [speechEnabled, setSpeechEnabled] = useState<boolean>(true);
  const [wordDifficulty, setWordDifficulty] = useState<string>('mixed');
  const [gameRounds, setGameRounds] = useState<number>(5); // Default to 5 rounds
  const [winner, setWinner] = useState<Player | null>(null);

  // Refs to avoid stale closures inside Socket.IO event listeners
  const socketRef = useRef<Socket | null>(null);
  const sessionIdRef = useRef<string>(sessionId);
  const currentGameRef = useRef<Game | null>(currentGame);
  const speechEnabledRef = useRef<boolean>(speechEnabled);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    currentGameRef.current = currentGame;
  }, [currentGame]);

  useEffect(() => {
    speechEnabledRef.current = speechEnabled;
  }, [speechEnabled]);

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
        
        // Verify the session with the server
        const response = await fetch(getApiUrl('/api/sessions/verify'), {
          headers: {
            'x-session-id': storedSessionId
          }
        });
        
        const data = await response.json();
        
        if (response.ok && data.valid) {
          // Session is valid
          setUsername(data.username);
          setSessionId(data.sessionId);
          setScreen('lobby');
          
          // Update socket connection with session info if needed
          if (socketRef.current) {
            socketRef.current.auth = { sessionId: data.sessionId };
          }
        } else {
          // Session is invalid or expired, clear it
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

  // Connect to socket on component mount
  useEffect(() => {
    // Initialize sounds
    GameSounds.initialize();

    // Get stored session before connecting
    const storedSessionId = localStorage.getItem('wordzSessionId');
    
    // Update this URL to your Railway backend
    const socketUrl = process.env.NEXT_PUBLIC_SERVER_URL || 'https://wordz-production.up.railway.app';
    
    // Connect to the socket server with session if available
    const newSocket = io(socketUrl, {
      auth: storedSessionId ? { sessionId: storedSessionId } : {}
    });
    
    socketRef.current = newSocket;

    let pronounceTimeout: ReturnType<typeof setTimeout> | null = null;

    // Debug socket connection and events
    newSocket.on('connect', () => {
      console.log('Socket connected with ID:', newSocket.id);
    });

    newSocket.on('disconnect', (reason) => {
      console.log('Socket disconnected:', reason);
    });

    // Socket event listeners
    newSocket.on('user_registered', (data: { sessionId: string }) => {
      setSessionId(data.sessionId);
      setScreen('lobby');
    });

    newSocket.on('game_created', (data: { game: Game; roomId: string }) => {
      setCurrentGame(data.game);
      setGameCode(data.roomId);
      setScreen('waiting');
    });

    newSocket.on('player_joined', (data: { player: Player; game: Game }) => {
      console.log('Player joined event received:', data);
      setCurrentGame(data.game);
      
      // If the joining player is the current user, switch to waiting room screen
      if (data.player.id === sessionIdRef.current) {
        setScreen('waiting');
      }
    });

    newSocket.on('player_left', (data: { playerId: string; game: Game }) => {
      setCurrentGame(data.game);
    });

    newSocket.on('game_joined', (data: { game: Game }) => {
      console.log('Successfully joined game:', data);
      setCurrentGame(data.game);
      setGameCode(data.game.roomId);
      setScreen('waiting');
    });

    newSocket.on('error', (data: { message: string }) => {
      setErrorMessage(data.message);
    });
    
    newSocket.on('session_expired', () => {
      // Handle expired session
      localStorage.removeItem('wordzSessionId');
      localStorage.removeItem('wordzUsername');
      setSessionId('');
      setUsername('');
      setScreen('welcome');
      setErrorMessage('Your session has expired. Please log in again.');
    });

    // Words are now revealed to all players with auto-pronunciation
    newSocket.on('word_revealed', (data) => {
      setCurrentWord(data.word);
      setWordDefinition(data.definition);
      setPartOfSpeech(data.partOfSpeech);
      
      if (pronounceTimeout) {
        clearTimeout(pronounceTimeout);
      }

      // Auto-pronounce the word with a 1-second delay
      // For active player, this is critical since they can't see the word!
      pronounceTimeout = setTimeout(() => {
        if (speechEnabledRef.current) {
          speakWord(data.word);
        }
      }, 1000);
    });

    // Timer updates
    newSocket.on('timer_update', (data) => {
      setTimeRemaining(data.timeRemaining);
      
      // Play timer sound when 11 seconds remain
      if (data.timeRemaining === 11) {
        GameSounds.playTimer();
      }
    });

    // Attempt results include more details
    newSocket.on('attempt_result', (data) => {
      const { playerId, playerName, word, attempt, correct, timedOut } = data;
      setAttemptResult({ playerId, playerName, word, attempt, correct, timedOut });
      
      if (correct) {
        GameSounds.playCorrect();
      } else if (timedOut) {
        setMessage(`Time's up! The word was "${word}"`);
      } else {
        GameSounds.playIncorrect();
      }
    });

    // Game started event
    newSocket.on('game_started', (data: { game: Game; activePlayer: Player }) => {
      setCurrentGame(data.game);
      setScreen('game');
      
      if (data.game.currentWord) {
        setCurrentWord(data.game.currentWord);
      }
    });

    // Round completed event
    newSocket.on('round_completed', (data: { game: Game; nextPlayer: Player }) => {
      setCurrentGame(data.game);
      setMessage(`Round complete! ${data.nextPlayer.username}'s turn next.`);
      // Reset state for next round
      setCurrentWord('');
      setWordDefinition('');
      setPartOfSpeech('');
      setAttemptResult(null);
    });

    // Game ended event
    newSocket.on('game_ended', (data: { game: Game; winner: Player }) => {
      setCurrentGame(data.game);
      setWinner(data.winner);
      setMessage(`Game over! ${data.winner.username} wins with ${data.winner.score} points!`);
      
      // Play victory sound
      GameSounds.playVictory();
      
      // Switch to victory screen instead of automatically going to lobby
      setScreen('victory');
    });

    newSocket.on('check_room_response', (data) => {
      const activeGame = currentGameRef.current;
      if (!data.members || data.members.length === 0 || !activeGame) {
        return;
      }
      
      const currentPlayers = activeGame.players.map(p => p.id);
      const roomMemberIds: string[] = data.members
        .map((m: { sessionId?: string; id?: string }) => m.sessionId || m.id)
        .filter((id: string | undefined): id is string => Boolean(id));
      
      const needsUpdate = roomMemberIds.some(id => !currentPlayers.includes(id));
      
      if (needsUpdate) {
        newSocket.emit('request_game_state', { roomId: activeGame.roomId });
      }
    });

    // Add handler for game state updates
    newSocket.on('game_state_update', (data) => {
      if (data.game) {
        setCurrentGame(data.game);
      }
    });

    newSocket.on('game_settings_updated', (data: { game: Game; settings: { difficulty?: string; rounds?: number } }) => {
      setCurrentGame(data.game);
      
      if (data.settings.difficulty) {
        setWordDifficulty(data.settings.difficulty);
      }

      if (data.settings?.rounds) {
        setGameRounds(data.settings.rounds);
      }
    });

    // Clean up on component unmount
    return () => {
      if (pronounceTimeout) {
        clearTimeout(pronounceTimeout);
      }
      newSocket.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Add this useEffect to poll for game state updates
  useEffect(() => {
    // Skip if not in waiting room or no current game
    if (screen !== 'waiting' || !currentGame?.roomId) {
      return;
    }
    
    // Poll every 3 seconds
    const interval = setInterval(() => {
      socketRef.current?.emit('check_room', { roomId: currentGame.roomId });
    }, 3000);
    
    return () => {
      clearInterval(interval);
    };
  }, [screen, currentGame?.roomId]);

  // Handle username submission
  const handleUsernameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage('');

    if (username.trim()) {
      try {
        // Call API endpoint instead of Socket.IO
        const response = await fetch(getApiUrl('/api/users'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ username }),
        });
        
        const data = await response.json();
        
        if (!response.ok) {
          throw new Error(data.error || 'Failed to register');
        }
        
        // Update state with response data
        setSessionId(data.sessionId);
        setScreen('lobby');
        
        // Store session data in localStorage
        localStorage.setItem('wordzSessionId', data.sessionId);
        localStorage.setItem('wordzUsername', username);
        
        // Update socket connection with session info
        if (socketRef.current) {
          socketRef.current.auth = { sessionId: data.sessionId };
          socketRef.current.disconnect().connect();
        }
      } catch (error) {
        console.error('Registration error:', error);
        setErrorMessage(error instanceof Error ? error.message : 'Unknown error occurred');
      } finally {
        setIsLoading(false);
      }
    }
  };

  // Handle logout
  const handleLogout = () => {
    localStorage.removeItem('wordzSessionId');
    localStorage.removeItem('wordzUsername');
    setSessionId('');
    setUsername('');
    setScreen('welcome');
    
    // Reconnect socket without auth
    if (socketRef.current) {
      socketRef.current.auth = {};
      socketRef.current.disconnect().connect();
    }
  };

  // Update the handleCreateGame function
  const handleCreateGame = async () => {
    if (!sessionId) {
      setErrorMessage('You must register before creating a game');
      return;
    }
  
    setCreatingGame(true);
    setErrorMessage('');
  
    try {
      const response = await fetch(getApiUrl('/api/games'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ 
          username, 
          sessionId 
        }),
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create game');
      }
      
      setCurrentGame(data.game);
      setGameCode(data.roomId);
      setScreen('waiting');
      
      // CRITICAL: Make the host explicitly join the room after creating the game
      if (socketRef.current) {
        socketRef.current.emit('join_room', { roomId: data.roomId, sessionId });
      }
      
      // Store game code for easy access
      localStorage.setItem('wordzLastGameRoom', data.roomId);
    } catch (error) {
      console.error('Game creation error:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Unknown error occurred');
    } finally {
      setCreatingGame(false);
    }
  };

  // Handle joining a game
  const handleJoinGame = (e: FormEvent) => {
    e.preventDefault();
    if (socketRef.current && gameCode) {
      setErrorMessage(''); // Clear any previous errors
      
      socketRef.current.emit('join_game', { 
        roomId: gameCode, 
        username,
        sessionId
      });
    }
  };

  // Handle spelling attempt submission
  const handleSpellingAttempt = (e: FormEvent) => {
    e.preventDefault();
    
    if (socketRef.current && currentGame && spellAttempt.trim()) {
      socketRef.current.emit('player_attempt', {
        roomId: currentGame.roomId,
        sessionId,
        attempt: spellAttempt.trim()
      });
      
      // Clear the input field after submission
      setSpellAttempt('');
    }
  };

  // Handle starting the game
  const handleStartGame = () => {
    const activeSocket = socketRef.current;
    if (!activeSocket || !currentGame?.roomId || !sessionId) {
      return;
    }
    
    try {
      activeSocket.emit("game_start", {
        roomId: currentGame.roomId,
        sessionId: sessionId,
        difficulty: wordDifficulty,
        rounds: gameRounds
      });
    } catch (err) {
      console.error("Socket emission error:", err);
    }
  };

  // Add this handler function
  const toggleSpeech = () => {
    setSpeechEnabled(!speechEnabled);
    if (speechEnabled) {
      window.speechSynthesis.cancel(); // Stop any current speech
    }
  };

  // Add a function to handle difficulty changes
  const handleDifficultyChange = (difficulty: string) => {
    setWordDifficulty(difficulty);
    
    // If we're in a game, update the server
    if (currentGame && socketRef.current) {
      socketRef.current.emit('update_game_settings', {
        roomId: currentGame.roomId,
        settings: {
          difficulty: difficulty
        }
      });
    }
  };

  // Add a function to handle rounds changes
  const handleRoundsChange = (rounds: number) => {
    setGameRounds(rounds);
    
    if (socketRef.current && currentGame?.roomId) {
      socketRef.current.emit('update_game_settings', {
        roomId: currentGame.roomId,
        settings: {
          rounds: rounds
        }
      });
    }
  };

  // Handle returning to lobby from victory screen
  const handleReturnToLobby = () => {
    setScreen('lobby');
  };

  // Render logout button
  const renderLogoutButton = () => (
    <button
      onClick={handleLogout}
      className="mt-8 text-sm text-red-500 hover:text-red-700 mx-auto block skribbl-button skribbl-button-danger"
      style={{ fontSize: '0.9rem', padding: '0.5rem 1rem' }}
    >
      Log Out
    </button>
  );

  // Render based on current screen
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
                {/* Players list on the left */}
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
                
                {/* Right side content with game code and settings */}
                <div className="md:w-2/3">
                  <div className="flex flex-col md:flex-row gap-6">
                    {/* Game code and start button container */}
                    <div className="md:w-1/2 flex flex-col">
                      {/* Game code section */}
                      <div className="mb-4">
                        <p className="text-center text-black mb-2">Game Code:</p>
                        <div className="skribbl-game-code">{gameCode}</div>
                        <p className="text-center text-sm text-black font-medium">
                          Share this code with friends to join your game
                        </p>
                      </div>
                      
                      {/* Start Game button only for host, positioned under game code */}
                      {currentGame?.host === sessionId && (
                        <div className="mt-auto">
                          <div className="flex justify-center mt-4">
                            <button
                              className="skribbl-button skribbl-button-success w-auto px-8"
                              disabled={currentGame.players.length < 2}
                              onClick={() => {
                                console.log(`Starting game with ${gameRounds} rounds and difficulty: ${wordDifficulty}`);
                                handleStartGame();
                              }}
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
                    
                    {/* Game settings section - only visible to host */}
                    {currentGame?.host === sessionId && (
                      <div className="md:w-1/2">
                        <div className="skribbl-message h-full">
                          <h2 className="font-semibold mb-4">Game Settings</h2>
                          
                          {/* Difficulty selector */}
                          <DifficultySelector 
                            onSelect={handleDifficultyChange} 
                            selectedDifficulty={wordDifficulty}
                          />
                          
                          {/* Round selector */}
                          <RoundSelector
                            onSelect={handleRoundsChange}
                            selectedRounds={gameRounds}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  
                  {/* Error message */}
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

      case 'game':
        // Determine if the current user is the active player
        const isActivePlayer = sessionId === currentGame?.players[currentGame?.currentTurn]?.id;

        return (
          <div className="max-w-6xl mx-auto">
            <GameTitle />
            
            <div className="flex flex-col md:flex-row gap-6">
              {/* Player list moved to the left side */}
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
              
              {/* Main game content on the right */}
              <div className="md:w-3/4">
                <div className="skribbl-card p-8 relative">
                  <h1 className="skribbl-header">Spelling Game</h1>
                  
                  {/* Round Information */}
                  <div className="mb-4 text-center">
                    <p className="text-black font-medium">
                      Round <span className="font-bold">{currentGame?.currentRound || 0}</span> of <span className="font-bold">{currentGame?.totalRounds || 5}</span>
                    </p>
                  </div>
                  
                  {/* Timer Visualization */}
                  <Timer timeRemaining={timeRemaining} maxTime={30} />

                  {/* Word Display - Now passing isActivePlayer prop */}
                  <WordDisplay 
                    word={currentWord} 
                    partOfSpeech={partOfSpeech} 
                    definition={wordDefinition}
                    isActivePlayer={isActivePlayer}
                  />
            
                  {/* Current Player Info */}
                  <div className="mb-6 text-center">
                    {currentGame && currentGame.players && currentGame.players[currentGame.currentTurn] && (
                      <p className="font-medium">
                        Current player: <span className="font-bold">{currentGame.players[currentGame.currentTurn].username}</span>
                        {isActivePlayer && <span className="ml-2 skribbl-badge skribbl-badge-you">You&apos;re up!</span>}
                      </p>
                    )}
                  </div>
                  
                  {/* Spelling Input (only show for current player) */}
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
                      >
                        Submit
                      </button>
                    </form>
                  )}

                  {/* For non-active players, show a waiting message */}
                  {!isActivePlayer && (
                    <div className="mb-8 skribbl-message skribbl-message-info text-center">
                      <p>Waiting for {currentGame?.players[currentGame?.currentTurn]?.username} to spell the word...</p>
                    </div>
                  )}
                  
                  {/* Attempt Results */}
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
                        {attemptResult.correct ? 'Correct!' : attemptResult.timedOut ? 'Time\'s up!' : 'Incorrect'}
                      </p>
                    </div>
                  )}
                  
                  {/* Message Display */}
                  {message && (
                    <div className="mb-8 skribbl-message skribbl-message-info">
                      <p className="text-black">{message}</p>
                    </div>
                  )}
            
                  {/* Sound toggle button */}
                  <div className="absolute top-4 right-4">
                    <button 
                      onClick={toggleSpeech}
                      className="p-2 rounded-full bg-gray-100 hover:bg-gray-200 border-2 border-black"
                      title={speechEnabled ? "Mute pronunciation" : "Enable pronunciation"}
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
              
              {/* Player rankings */}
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
              
              {/* Action buttons */}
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

  // Add a session indicator in your render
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

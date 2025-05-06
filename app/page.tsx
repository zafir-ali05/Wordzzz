'use client'; // This is needed for client-side components in Next.js App Router

import { useState, useEffect, FormEvent } from 'react';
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
  const [socket, setSocket] = useState<Socket | null>(null);
  const [screen, setScreen] = useState<'welcome' | 'lobby' | 'waiting' | 'game' | 'victory'>('welcome');
  const [gameCode, setGameCode] = useState<string>('');
  const [currentGame, setCurrentGame] = useState<Game | null>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [gameResult, setGameResult] = useState<{ roomId?: string; game?: Game; error?: string } | null>(null);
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

  // Verify existing session on mount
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
          
          // Update socket connection with session info
          if (socket) {
            socket.auth = { sessionId: data.sessionId };
            socket.disconnect().connect();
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
  }, [socket]);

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
    
    setSocket(newSocket);

    // Debug socket connection and events
    newSocket.on('connect', () => {
      console.log('Socket connected with ID:', newSocket.id);
    });

    newSocket.on('disconnect', (reason) => {
      console.log('Socket disconnected:', reason);
    });

    // // Log all incoming socket events
    // const originalOnevent = newSocket.onevent;
    // newSocket.onevent = function(packet) {
    //   const args = packet.data || [];
    //   console.log('Socket event received:', args[0], args.slice(1));
    //   originalOnevent.call(this, packet);
    // };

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
      if (data.player.id === sessionId) {
        setScreen('waiting');
      }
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
      
      // Determine if current user is active player
      const isActivePlayer = sessionId === currentGame?.players[currentGame?.currentTurn]?.id;
      
      // Auto-pronounce the word with a 1-second delay
      // For active player, this is critical since they can't see the word!
      setTimeout(() => {
        if (speechEnabled) {
          speakWord(data.word);
          console.log('Auto-pronouncing word:', data.word);
        }
      }, 1000); // 1 second delay
    });

    // Timer updates
    newSocket.on('timer_update', (data) => {
      setTimeRemaining(data.timeRemaining);
      
      // Play timer sound when 10 seconds remain
      if (data.timeRemaining === 11) {
        GameSounds.playTimer();
        console.log('Timer warning sound played - 11 seconds remaining');
      }
    });

    // Attempt results include more details
    newSocket.on('attempt_result', (data) => {
      const { playerId, playerName, word, attempt, correct, timedOut, definition } = data;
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
      console.log('Game started event received:', data);
      setCurrentGame(data.game);
      
      // Check if we are the active player
      const isActivePlayer = data.activePlayer.id === sessionId;
      
      // Switch to game screen
      setScreen('game');
      
      // If there's a word, set it
      if (data.game.currentWord) {
        setCurrentWord(data.game.currentWord);
      }
      
      // Additional logs to debug
      console.log(`Current user is ${isActivePlayer ? 'active' : 'inactive'} player`);
      console.log(`Game state:`, data.game);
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
      playVictorySound();
      
      // Switch to victory screen instead of automatically going to lobby
      setScreen('victory');
    });

    // Then add this listener in your socket setup
    newSocket.on('test_response', (data) => {
      console.log('Received test response:', data);
    });

    // Add this to your useEffect in page.tsx
    newSocket.on('room_status', (data) => {
      console.log('Room status received:', data);
    });

    // Add this in your page.tsx
    newSocket.on('auth_status', (data) => {
      console.log('Socket auth status:', data);
    });

    // Add this to your socket event listeners
    newSocket.on('check_room_response', (data) => {
      console.log('Room status:', data);
      
      // Early return if any condition isn't met
      if (!data.members || data.members.length === 0 || !currentGame) {
        return;
      }
      
      // At this point TypeScript knows all conditions are met
      const currentPlayers = currentGame.players.map(p => p.id);
      const roomMemberIds: string[] = data.members.map((m: { sessionId?: string; id?: string }) => m.sessionId || m.id).filter(Boolean);
      
      const needsUpdate = roomMemberIds.some(id => !currentPlayers.includes(id));
      
      if (needsUpdate) {
        console.log('Detected players in room not in game state, requesting update');
        newSocket.emit('request_game_state', { roomId: currentGame.roomId });
      }
    });

    // Add handler for game state updates
    newSocket.on('game_state_update', (data) => {
      console.log('Received game state update:', data);
      if (data.game) {
        setCurrentGame(data.game);
      }
    });

    // Add this to your socket event listeners in useEffect
    newSocket.on('game_settings_updated', (data: { game: Game; settings: any }) => {
      console.log('Game settings updated:', data);
      setCurrentGame(data.game);
      
      // Update the local difficulty state if it was changed
      if (data.settings.difficulty) {
        setWordDifficulty(data.settings.difficulty);
      }

      if (data.settings?.rounds) {
        setGameRounds(data.settings.rounds);
      }
    });

    // Clean up on component unmount
    return () => {
      newSocket.disconnect();
    };
  }, []);

  // Function to play victory sound
  const playVictorySound = () => {
    try {
      const audio = new Audio('/sounds/victory.mp3');
      audio.play().catch(e => console.error('Error playing victory sound:', e));
    } catch (error) {
      console.error('Failed to play victory sound:', error);
    }
  };

  // Add this useEffect to poll for game state updates
  useEffect(() => {
    // Skip if not in waiting room or no current game
    if (screen !== 'waiting' || !currentGame?.roomId || !socket) {
      return;
    }
    
    console.log('Setting up polling for game state updates');
    
    // Poll every 3 seconds
    const interval = setInterval(() => {
      console.log('Polling for game state updates');
      socket.emit('check_room', { roomId: currentGame.roomId });
    }, 3000);
    
    return () => {
      clearInterval(interval);
    };
  }, [screen, currentGame?.roomId, socket]);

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
        if (socket) {
          socket.auth = { sessionId: data.sessionId };
          socket.disconnect().connect();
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
    if (socket) {
      socket.auth = {};
      socket.disconnect().connect();
    }
  };

  // Update the handleCreateGame function
  const handleCreateGame = async () => {
    if (!sessionId) {
      setGameResult({ error: 'You must register before creating a game' });
      return;
    }
  
    setCreatingGame(true);
    setGameResult(null);
  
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
      
      setGameResult(data);
      setCurrentGame(data.game);
      setGameCode(data.roomId);
      setScreen('waiting');
      
      // CRITICAL: Make the host explicitly join the room after creating the game
      if (socket) {
        console.log(`Host joining room ${data.roomId}`);
        socket.emit('join_room', { roomId: data.roomId });
      }
      
      // Store game code for easy access
      localStorage.setItem('wordzLastGameRoom', data.roomId);
    } catch (error) {
      console.error('Game creation error:', error);
      setGameResult({ error: error instanceof Error ? error.message : 'Unknown error occurred' });
    } finally {
      setCreatingGame(false);
    }
  };

  // Handle joining a game
  const handleJoinGame = (e: FormEvent) => {
    e.preventDefault();
    if (socket && gameCode) {
      console.log('Joining game:', gameCode);
      setErrorMessage(''); // Clear any previous errors
      
      socket.emit('join_game', { 
        roomId: gameCode, 
        username,
        sessionId // Make sure to send the sessionId
      });
      
      // Listen for the response (success or error)
      // The player_joined event will handle the success case
    }
  };

  // Handle spelling attempt submission
  const handleSpellingAttempt = (e: FormEvent) => {
    e.preventDefault();
    
    if (socket && currentGame && spellAttempt.trim()) {
      socket.emit('player_attempt', {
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
    console.log("Start game function called");
    
    if (!socket) {
      console.error("No socket connection");
      return;
    }
    
    if (!currentGame?.roomId) {
      console.error("No game room ID available");
      return;
    }
    
    if (!sessionId) {
      console.error("No session ID available");
      return;
    }
    
    // Log everything in a simple format
    console.log("Preparing to emit game_start with:", {
      roomId: currentGame.roomId,
      sessionId: sessionId,
      difficulty: wordDifficulty,
      rounds: gameRounds,
      socket_connected: socket.connected,
      socket_id: socket.id
    });
    
    // Use a very simple emission with try-catch
    try {
      socket.emit("game_start", {
        roomId: currentGame.roomId,
        sessionId: sessionId,
        difficulty: wordDifficulty,
        rounds: gameRounds
      });
      console.log("Emission completed");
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
    if (currentGame && socket) {
      socket.emit('update_game_settings', {
        roomId: currentGame.roomId,
        settings: {
          difficulty: difficulty
        }
      });
    }
  };

  // Add a function to handle rounds changes
  const handleRoundsChange = (rounds: number) => {
    console.log('Changing rounds to:', rounds);
    setGameRounds(rounds);
    
    if (socket && currentGame?.roomId) {
      socket.emit('update_game_settings', {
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
              
              {/* Debug button at the top right */}
              {/* <div className="absolute top-4 right-4">
                <button 
                  onClick={() => {
                    console.log("Debug info:", {
                      socketId: socket?.id,
                      socketConnected: socket?.connected,
                      sessionId,
                      gameHost: currentGame?.host,
                      isHost: currentGame?.host === sessionId,
                      players: currentGame?.players
                    });
                  }}
                  className="text-xs text-black hover:text-gray-600"
                >
                  Debug
                </button>
              </div> */}
              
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
                        {isActivePlayer && <span className="ml-2 skribbl-badge skribbl-badge-you">You're up!</span>}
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
                        {attemptResult.playerName}'s attempt:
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


//test comment
//test comment 2
//test comment 3
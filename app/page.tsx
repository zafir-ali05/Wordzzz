'use client'; // This is needed for client-side components in Next.js App Router

import { useState, useEffect, FormEvent } from 'react';
import io, { Socket } from 'socket.io-client';
import GameSounds from './utils/sounds';
import Timer from './components/Timer';
import WordDisplay from './components/WordDisplay';
import { speakWord } from './utils/speechUtils';
import DifficultySelector from './components/DifficultySelector';
import RoundSelector from './components/RoundSelector';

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
  const [screen, setScreen] = useState<'welcome' | 'lobby' | 'waiting' | 'game'>('welcome');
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
      setMessage(`Game over! ${data.winner.username} wins with ${data.winner.score} points!`);
      // After a delay, return to lobby
      setTimeout(() => {
        setScreen('lobby');
      }, 5000);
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

  // Render logout button
  const renderLogoutButton = () => (
    <button
      onClick={handleLogout}
      className="mt-8 text-sm text-red-500 hover:text-red-700 mx-auto block"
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
            <h1 className="text-4xl md:text-6xl font-bold mb-10 text-center text-shadow absolute top-16">
              Wordz - Spelling Bee Game
            </h1>
            
            <div className="max-w-md mx-auto bg-white shadow-md p-4 square-box">
              <form onSubmit={handleUsernameSubmit}>
                <div className="mb-4">
                  <label className="block text-gray-700 mb-2">Your Name</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 text-gray-950 border focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Enter your name"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-blue-500 text-white py-2 hover:bg-blue-600 transition"
                  disabled={isLoading}
                >
                  {isLoading ? 'Registering...' : 'Continue'}
                </button>
              </form>
              {errorMessage && (
                <div className="mt-4 text-red-500 text-center">
                  {errorMessage}
                </div>
              )}
            </div>
          </>
        );

      case 'lobby':
        return (
          <div className="max-w-md mx-auto card-glass p-8">
            <h1 className="text-2xl font-bold mb-6 text-center">Game Lobby</h1>
            <div className="mb-6">
              <button
                onClick={handleCreateGame}
                className="w-full bg-blue-500 text-white py-2 rounded-lg hover:bg-blue-600 transition mb-4"
                disabled={creatingGame}
              >
                {creatingGame ? 'Creating Game...' : 'Create New Game'}
              </button>
              <p className="text-center text-gray-500 mb-4">- OR -</p>
              <form onSubmit={handleJoinGame}>
                <div className="flex space-x-2">
                  <input
                    type="text"
                    value={gameCode}
                    onChange={(e) => setGameCode(e.target.value.toUpperCase())}
                    className="flex-1 px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Enter game code"
                    required
                  />
                  <button
                    type="submit"
                    className="bg-green-500 text-white px-4 py-2 rounded-lg hover:bg-green-600 transition"
                  >
                    Join
                  </button>
                </div>
              </form>
            </div>
            {errorMessage && (
              <p className="text-red-500 text-center">{errorMessage}</p>
            )}
            {renderLogoutButton()}
          </div>
        );

      case 'waiting':
        return (
          <div className="max-w-md mx-auto card-glass p-8">
            <h1 className="text-2xl text-gray-950 font-bold mb-6 text-center">Waiting Room</h1>
            <div className="mb-6 relative">
              <div className="absolute top-0 right-0">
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
                  className="text-xs text-gray-400 hover:text-gray-600"
                >
                  Debug
                </button>
              </div>
              <p className="text-center text-gray-950 mb-2">Game Code:</p>
              <p className="text-center text-gray-600 text-2xl font-bold mb-4">{gameCode}</p>
              <p className="text-center text-sm text-gray-500 mb-6">
                Share this code with friends to join your game
              </p>
            </div>
            
            {/* Only show game settings to the host */}
            {currentGame?.host === sessionId && (
              <div className="mb-6 p-4 bg-gray-50 border border-gray-200 rounded-lg">
                <h2 className="text-lg text-gray-950 font-semibold mb-4">Game Settings</h2>
                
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
            )}
            
            <div className="mb-6">
              <h2 className="text-xl text-gray-950 font-semibold mb-2">Players ({currentGame?.players.length || 0}):</h2>
              <ul className="border rounded-lg divide-y">
                {currentGame?.players.map((player) => (
                  <li key={player.id} className="p-3 flex justify-between items-center">
                    <span>{player.username}</span>
                    {player.id === currentGame.host && (
                      <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded">Host</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            
            {/* Socket Test Button */}
            <button
              className="w-full mb-4 bg-gray-200 text-gray-800 py-2 rounded-lg hover:bg-gray-300 transition"
              onClick={() => {
                console.log("Test socket connection");
                if (socket) {
                  socket.emit('test_connection', { 
                    userId: sessionId,
                    timestamp: new Date().toISOString() 
                  });
                } else {
                  setErrorMessage("Socket not connected!");
                }
              }}
            >
              Test Connection
            </button>
      
            {currentGame?.host === sessionId && (
              <>
                <button
                  className="w-full bg-green-500 text-white py-2 rounded-lg hover:bg-green-600 transition"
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
                
                <p className="text-xs text-gray-500 mt-2 text-center">
                  {wordDifficulty !== 'mixed' 
                    ? `Game will use ${wordDifficulty} difficulty words` 
                    : 'Game will use a mix of all difficulty levels'} with {gameRounds} rounds
                </p>
              </>
            )}
            
            {errorMessage && (
              <div className="mt-4 p-2 bg-red-50 border border-red-200 rounded text-red-600 text-sm">
                {errorMessage}
              </div>
            )}
            
            {renderLogoutButton()}

            {/* Add this to your waiting room UI */}
            <button
              className="mt-2 w-full bg-gray-200 text-gray-800 py-2 rounded-lg"
              onClick={() => {
                if (socket && currentGame?.roomId) {
                  socket.emit('check_room', { 
                    roomId: currentGame.roomId
                  });
                } else {
                  console.error("Cannot check room - missing data");
                }
              }}
            >
              Check Room Status
            </button>

            {/* Add this to your waiting room */}
            <button
              className="mt-2 w-full bg-gray-200 text-gray-800 py-2 rounded-lg"
              onClick={() => {
                console.log('Current sessionId:', sessionId);
                if (socket) {
                  socket.emit('check_auth', { sessionId });
                }
              }}
            >
              Check Socket Auth
            </button>

            {/* Add this to your waiting room */}
            <button
              className="mt-2 w-full bg-blue-200 text-blue-800 py-2 rounded-lg"
              onClick={() => {
                console.log('Refreshing game state');
                if (socket && currentGame?.roomId) {
                  // Force refresh game state
                  socket.emit('request_game_state', { roomId: currentGame.roomId });
                  
                  // Also check room
                  socket.emit('check_room', { roomId: currentGame.roomId });
                }
              }}
            >
              Refresh Game State
            </button>
          </div>
        );

      case 'game':
        // Determine if the current user is the active player
        const isActivePlayer = sessionId === currentGame?.players[currentGame?.currentTurn]?.id;

        return (
          <div className="max-w-xl mx-auto card-glass p-8">
            <h1 className="text-2xl font-bold mb-6 text-center">Spelling Game</h1>
            
            {/* Round Information */}
            <div className="mb-4 text-center">
              <p className="text-gray-600">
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
                  {isActivePlayer && <span className="ml-2 text-xs bg-purple-100 text-purple-800 px-2 py-1 rounded">You're up!</span>}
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
                    className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Type your spelling here"
                    autoComplete="off"
                    autoFocus
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-blue-500 text-white py-2 rounded-lg hover:bg-blue-600 transition"
                >
                  Submit
                </button>
              </form>
            )}

            {/* For non-active players, show a waiting message */}
            {!isActivePlayer && (
              <div className="mb-8 p-4 bg-gray-50 border border-gray-200 rounded-lg text-center">
                <p>Waiting for {currentGame?.players[currentGame?.currentTurn]?.username} to spell the word...</p>
              </div>
            )}
            
            {/* Attempt Results */}
            {attemptResult && (
              <div className={`mb-8 p-4 rounded-lg ${attemptResult.correct ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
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
              <div className="mb-8 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                <p>{message}</p>
              </div>
            )}
      
            {/* Player Scores */}
            <div className="mb-6">
              <h2 className="text-xl font-semibold mb-2">Players:</h2>
              <ul className="border rounded-lg divide-y">
                {currentGame?.players.map((player) => (
                  <li key={player.id} className="p-3 flex justify-between items-center">
                    <div className="flex items-center">
                      <span className="font-medium">{player.username}</span>
                      {player.id === currentGame.players[currentGame.currentTurn]?.id && (
                        <span className="ml-2 text-xs bg-yellow-100 text-yellow-800 px-2 py-1 rounded">Current Turn</span>
                      )}
                    </div>
                    <span className="font-bold">{player.score} pts</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="absolute top-4 right-4">
              <button 
                onClick={toggleSpeech}
                className="p-2 rounded-full bg-gray-100 hover:bg-gray-200"
                title={speechEnabled ? "Mute pronunciation" : "Enable pronunciation"}
              >
                {speechEnabled ? (
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM12.293 7.293a1 1 0 011.414 1.414L10.414 12l3.293 3.293a1 1 0 01-1.414 1.414L9 13.414l-3.293 3.293a1 1 0 01-1.414-1.414L7.586 12 4.293 8.707a1 1 0 011.414-1.414L9 10.586l3.293-3.293z" clipRule="evenodd" />
                  </svg>
                )}
              </button>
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
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      {renderScreen()}
    </div>
  );
}
'use client'; // This is needed for client-side components in Next.js App Router

import { useState, useEffect, FormEvent } from 'react';
import io, { Socket } from 'socket.io-client';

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
}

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
        const response = await fetch('http://localhost:4000/api/sessions/verify', {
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
    // Get stored session before connecting
    const storedSessionId = localStorage.getItem('wordzSessionId');
    
    // Connect to the socket server with session if available
    const newSocket = io('http://localhost:4000', {
      auth: storedSessionId ? { sessionId: storedSessionId } : {}
    });
    
    setSocket(newSocket);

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

    newSocket.on('player_joined', (data: { game: Game }) => {
      setCurrentGame(data.game);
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

    // Clean up on component unmount
    return () => {
      newSocket.disconnect();
    };
  }, []);

  // Handle username submission
  const handleUsernameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage('');

    if (username.trim()) {
      try {
        // Call API endpoint instead of Socket.IO
        const response = await fetch('http://localhost:4000/api/users', {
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

  // Handle game creation
  const handleCreateGame = async () => {
    if (!sessionId) {
      setGameResult({ error: 'You must register before creating a game' });
      return;
    }

    setCreatingGame(true);
    setGameResult(null);

    try {
      const response = await fetch('http://localhost:4000/api/games', {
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
      socket.emit('join_game', { roomId: gameCode, username });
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
          <div className="max-w-md mx-auto bg-white p-8 rounded-lg shadow-md">
            <h1 className="text-2xl font-bold mb-6 text-center">Spelling Bee Game</h1>
            <form onSubmit={handleUsernameSubmit}>
              <div className="mb-4">
                <label className="block text-gray-700 mb-2">Your Name</label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Enter your name"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full bg-blue-500 text-white py-2 rounded-lg hover:bg-blue-600 transition"
                disabled={isLoading}
              >
                {isLoading ? 'Registering...' : 'Continue'}
              </button>
            </form>
          </div>
        );

      case 'lobby':
        return (
          <div className="max-w-md mx-auto bg-white p-8 rounded-lg shadow-md">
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
          <div className="max-w-md mx-auto bg-white p-8 rounded-lg shadow-md">
            <h1 className="text-2xl font-bold mb-6 text-center">Waiting Room</h1>
            <div className="mb-6">
              <p className="text-center mb-2">Game Code:</p>
              <p className="text-center text-2xl font-bold mb-4">{gameCode}</p>
              <p className="text-center text-sm text-gray-500 mb-6">
                Share this code with friends to join your game
              </p>
            </div>
            <div className="mb-6">
              <h2 className="text-xl font-semibold mb-2">Players:</h2>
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
            {currentGame?.host === sessionId && (
              <button
                className="w-full bg-green-500 text-white py-2 rounded-lg hover:bg-green-600 transition"
                disabled={currentGame.players.length < 2}
              >
                Start Game
              </button>
            )}
            {renderLogoutButton()}
          </div>
        );

      default:
        return <div>Loading...</div>;
    }
  };

  // Add a session indicator in your render
  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-4 text-gray-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      {renderScreen()}
    </div>
  );
}
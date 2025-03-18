'use client'; // This is needed for client-side components in Next.js App Router

import { useState, useEffect, FormEvent } from 'react';
import io, { Socket } from 'socket.io-client';

// Define interfaces for TypeScript
interface Player {
  id: string;
  username: string;
}

interface Game {
  players: Player[];
  host: string;
  // Add other game properties as needed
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

  // Connect to socket on component mount
  useEffect(() => {
    // Connect to the socket server
    const newSocket = io('http://localhost:4000');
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

    // Clean up on component unmount
    return () => {
      newSocket.disconnect();
    };
  }, []);

  // Handle username submission
  const handleUsernameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (username.trim() && socket) {
      socket.emit('register_user', { username });
    }
  };

  // Handle game creation
  const handleCreateGame = () => {
    if (socket) {
      socket.emit('create_game', { username });
    }
  };

  // Handle joining a game
  const handleJoinGame = (e: FormEvent) => {
    e.preventDefault();
    if (socket && gameCode) {
      socket.emit('join_game', { roomId: gameCode, username });
    }
  };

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
              >
                Continue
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
              >
                Create New Game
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
          </div>
        );

      default:
        return <div>Loading...</div>;
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      {renderScreen()}
    </div>
  );
}
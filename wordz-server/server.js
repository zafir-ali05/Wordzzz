const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require("socket.io");
const { instrument } = require("@socket.io/admin-ui");
const Game = require('./models/Game');

// MONGODB SETUP
const mongoose = require('mongoose');
const MONGO_URI = 'mongodb+srv://zafirali05:NtJhwuNxUEquuc09@wordz-cluster.quxvw.mongodb.net/?retryWrites=true&w=majority&appName=wordz-cluster';

//SETTING UP BASIC EXPRESS SERVER
require('dotenv').config();

// INITIALIZE EXPRESS APP
const app = express();
app.use(cors());
app.use(express.json());

// CREATE HTTP SERVER
const server = http.createServer(app);

// INITIALIZE Socket.io SERVER
const io = new Server(server, {
    cors: {
      origin: ["https://admin.socket.io", process.env.CLIENT_URL || 'http://localhost:3000'],
      methods: ['GET', 'POST'],
      credentials: true
    }
});

// Set up Socket.IO admin UI
instrument(io, {
  auth: {
    type: "basic",
    username: "admin",
    password: "$2b$10$heqvAkYMez.Va6Et2uXInOnkCT6/uQj1brkrbyG3LpopDklcq7ZOS" // "changeit" encrypted with bcrypt
  },
  mode: "development",
});

//CONNECTING MONGODB TO SERVER
mongoose.connect(MONGO_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch(err => console.error('Could not connect to MongoDB', err));

// ROUTES
app.get('/api/status', (req, res) => {
    res.json({ message: 'Server is running' });
});

//temporary storage for games, use mongodb later
const games = {};

// SETTING UP Socket.io EVENTS
io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);
    
    // HANDLE USER REGISTRATION
    socket.on('register_user', ({ username }) => {
      // Generate a session ID for the user
      const sessionId = Math.random().toString(36).substring(2, 15);
      
      // Store user data
      socket.data.username = username;
      socket.data.sessionId = sessionId;
      
      // Notify the client
      socket.emit('user_registered', { sessionId, username });
      console.log(`User registered: ${username} (${sessionId})`);
    });
    
    // HANDLE GAME CREATION
    socket.on('create_game', ({ username }) => {
      // Generate a random room ID
      const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
      
      // Create a game object
      games[roomId] = {
        roomId,
        host: socket.id,
        players: [{ id: socket.id, username, score: 0 }],
        status: 'waiting',
        currentRound: 0,
        totalRounds: 5,
        currentTurn: null,
        currentWord: null,
        guessedWords: [],
        roundWords: []
      };
      
      // Join the socket room
      socket.join(roomId);
      
      // Notify the client
      socket.emit('game_created', { 
        roomId, 
        game: games[roomId] 
      });
      
      console.log(`Game created: ${roomId} by ${username}`);
    });
    
    // HANDLE GAME JOINING
    socket.on('join_game', ({ roomId, username }) => {
      roomId = roomId.toUpperCase();
      const game = games[roomId];
      
      if (!game) {
        socket.emit('error', { message: 'Game not found' });
        return;
      }
      
      if (game.status !== 'waiting') {
        socket.emit('error', { message: 'Game already started' });
        return;
      }
      
      // Add player to the game
      game.players.push({ id: socket.id, username, score: 0 });
      
      // Join the socket room
      socket.join(roomId);
      
      // Notify all clients in the room
      io.to(roomId).emit('player_joined', { 
        player: { id: socket.id, username },
        game: games[roomId]
      });
      
      console.log(`${username} joined game ${roomId}`);
    });
    
    // HANDLE GAME START
    socket.on('game_start', ({ roomId }) => {
      const game = games[roomId];
      
      if (!game) {
        socket.emit('error', { message: 'Game not found' });
        return;
      }
      
      if (socket.id !== game.host) {
        socket.emit('error', { message: 'Only the host can start the game' });
        return;
      }
      
      if (game.players.length < 2) {
        socket.emit('error', { message: 'Need at least 2 players to start' });
        return;
      }
      
      // Initialize game state
      game.status = 'playing';
      game.currentRound = 1;
      
      // Randomize player order
      shuffleArray(game.players);
      
      // Set first player's turn
      game.currentTurn = 0; // Index of current player
      
      // Notify all players
      io.to(roomId).emit('game_started', { 
        game,
        activePlayer: game.players[game.currentTurn]
      });
      
      console.log(`Game ${roomId} started`);
    });
    
    // HANDLE WORD ANNOUNCEMENT
    socket.on('word_announced', ({ roomId, word }) => {
      const game = games[roomId];
      
      if (!game || game.status !== 'playing') {
        socket.emit('error', { message: 'Game not in progress' });
        return;
      }
      
      const activePlayer = game.players[game.currentTurn];
      if (socket.id !== activePlayer.id) {
        socket.emit('error', { message: 'Not your turn to announce a word' });
        return;
      }
      
      // Basic validation
      word = word.trim().toLowerCase();
      if (!word || word.length < 3) {
        socket.emit('error', { message: 'Word must be at least 3 characters' });
        return;
      }
      
      // Check if word was already used in this game
      if (game.guessedWords.includes(word)) {
        socket.emit('error', { message: 'Word already used in this game' });
        return;
      }
      
      // Store current word and add to used words
      game.currentWord = word;
      game.guessedWords.push(word);
      game.roundWords.push(word);
      
      // Notify all players about the word
      io.to(roomId).emit('word_announced', {
        word,
        announcedBy: activePlayer
      });
      
      console.log(`Word "${word}" announced in game ${roomId}`);
    });
    
    // HANDLE PLAYER ATTEMPT (SPELLING)
    socket.on('player_attempt', ({ roomId, attempt }) => {
      const game = games[roomId];
      
      if (!game || game.status !== 'playing' || !game.currentWord) {
        socket.emit('error', { message: 'Invalid game state' });
        return;
      }
      
      // Only non-active players can attempt
      const activePlayer = game.players[game.currentTurn];
      if (socket.id === activePlayer.id) {
        socket.emit('error', { message: 'You cannot attempt your own word' });
        return;
      }
      
      // Normalize words for comparison
      attempt = attempt.trim().toLowerCase();
      const targetWord = game.currentWord.toLowerCase();
      
      // Check if spelling is correct
      const isCorrect = attempt === targetWord;
      
      // Find the player and adjust scores
      const player = game.players.find(p => p.id === socket.id);
      
      if (isCorrect) {
        player.score += 10; // Points for correct spelling
      }
      
      // Emit turn result to all players
      io.to(roomId).emit('turn_result', {
        playerId: socket.id,
        playerName: player.username,
        attempt,
        isCorrect,
        correctWord: targetWord
      });
      
      console.log(`Player ${player.username} attempted "${attempt}" (${isCorrect ? 'correct' : 'incorrect'})`);
      
      // Move to next player after a brief delay
      setTimeout(() => {
        advanceToNextTurn(game, roomId);
      }, 3000); // 3 second delay to show result
    });
    
    // HANDLE GAME END (manually ended by host)
    socket.on('game_end', ({ roomId }) => {
      const game = games[roomId];
      
      if (!game) {
        socket.emit('error', { message: 'Game not found' });
        return;
      }
      
      if (socket.id !== game.host) {
        socket.emit('error', { message: 'Only the host can end the game' });
        return;
      }
      
      endGame(game, roomId);
    });
    
    // HANDLE DISCONNECTING
    socket.on('disconnect', () => {
      console.log('User disconnected:', socket.id);
      
      // Find and update games that the user was part of
      Object.keys(games).forEach(roomId => {
        const game = games[roomId];
        const playerIndex = game.players.findIndex(p => p.id === socket.id);
        
        if (playerIndex !== -1) {
          // Remove the player
          const removedPlayer = game.players.splice(playerIndex, 1)[0];
          
          // If host left, assign a new host or end the game
          if (socket.id === game.host && game.players.length > 0) {
            game.host = game.players[0].id;
            io.to(roomId).emit('host_changed', { newHost: game.host });
          }
          
          // If no players left, remove the game
          if (game.players.length === 0) {
            delete games[roomId];
            console.log(`Game ${roomId} removed - no players left`);
          } else {
            // If it was the active player's turn, move to the next player
            if (game.status === 'playing' && 
                game.currentTurn !== null && 
                game.players[game.currentTurn]?.id === socket.id) {
              advanceToNextTurn(game, roomId);
            }
            
            // Notify remaining players
            io.to(roomId).emit('player_left', { 
              playerId: socket.id,
              playerName: removedPlayer.username,
              game: games[roomId]
            });
          }
        }
      });
    });
});

// HELPER FUNCTIONS
function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

function advanceToNextTurn(game, roomId) {
  if (!game || game.status !== 'playing') return;
  
  // Reset current word
  game.currentWord = null;
  
  // Move to next player
  game.currentTurn = (game.currentTurn + 1) % game.players.length;
  
  // Check if we've completed a round
  if (game.currentTurn === 0) {
    game.currentRound++;
    game.roundWords = []; // Clear words from previous round
    
    // Check if the game should end
    if (game.currentRound > game.totalRounds) {
      endGame(game, roomId);
      return;
    }
  }
  
  // Notify about the next turn
  io.to(roomId).emit('next_turn', {
    activePlayer: game.players[game.currentTurn],
    currentRound: game.currentRound,
    totalRounds: game.totalRounds
  });
}

function endGame(game, roomId) {
  // Update game status
  game.status = 'completed';
  
  // Sort players by score to determine winner
  game.players.sort((a, b) => b.score - a.score);
  const winner = game.players[0];
  
  // Emit game ended event
  io.to(roomId).emit('game_ended', {
    winner,
    finalScores: game.players.map(p => ({ username: p.username, score: p.score })),
    game
  });
  
  console.log(`Game ${roomId} ended. Winner: ${winner.username}`);
  
  // Keep the game in memory for a while so players can see results
  setTimeout(() => {
    if (games[roomId] && games[roomId].status === 'completed') {
      delete games[roomId];
      console.log(`Game ${roomId} removed from memory after completion`);
    }
  }, 5 * 60 * 1000); // Keep for 5 minutes
}

//USING MODEL IN SERVER
const createGame = async (roomId, hostUsername, hostSessionId) => {
    const game = new Game({
      roomId,
      players: [{ sessionId: hostSessionId, username: hostUsername, score: 0 }]
    });
    
    await game.save();
    return game;
  };

// Start the server
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
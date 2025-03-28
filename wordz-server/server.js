const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require("socket.io");
const { instrument } = require("@socket.io/admin-ui");
const Game = require('./models/Game');
const User = require('./models/User');
const Word = require('./models/Word');
const GameManager = require('./services/gameManager');
const WordService = require('./services/wordService');

// MONGODB SETUP
const mongoose = require('mongoose');
const MONGO_URI = process.env.MONGO_URI;

//SETTING UP BASIC EXPRESS SERVER
require('dotenv').config();

// INITIALIZE EXPRESS APP
const app = express();
app.use(cors({
  origin: [process.env.CLIENT_URL || 'http://localhost:3000', "https://wordz-ruby.vercel.app"],
  credentials: true
}));
app.use(express.json());

// CREATE HTTP SERVER
const server = http.createServer(app);

// INITIALIZE Socket.io SERVER
const io = new Server(server, {
    cors: {
      origin: ["https://admin.socket.io", process.env.CLIENT_URL || 'http://localhost:3000', "https://wordz-ruby.vercel.app"],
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

// Add after your existing middleware setups

// Session validation middleware
const validateSession = async (req, res, next) => {
  const sessionId = req.headers['x-session-id'] || req.body.sessionId;
  
  if (!sessionId) {
    return next(); // No session to validate, proceed
  }
  
  try {
    // Find user with this session ID
    const user = await User.findOne({ 
      sessionId,
      sessionExpires: { $gt: new Date() } // Session not expired
    });
    
    if (user) {
      // Update last seen
      user.lastSeen = new Date();
      await user.save();
      
      // Attach user to request object
      req.user = user;
    }
    
    next();
  } catch (error) {
    console.error('Session validation error:', error);
    next();
  }
};

// Apply middleware to routes that need session validation
app.use('/api/games', validateSession);
app.use('/api/users/:sessionId', validateSession);

// ROUTES
app.get('/api/status', (req, res) => {
    res.json({ message: 'Server is running' });
});

// User Registration API
app.post('/api/users', async (req, res) => {
    try {
        const { username } = req.body;
        if (!username || username.trim() === '') {
            return res.status(400).json({ error: 'Username is required' });
        }
        
        // Generate a session ID
        const sessionId = Math.random().toString(36).substring(2, 15);
        
        // Set session expiration (7 days from now)
        const sessionExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        
        // Create User object using your imported model
        const user = new User({
            username,
            sessionId,
            sessionExpires,
            lastSeen: new Date()
        });
        
        await user.save();
        res.status(201).json({ 
            sessionId, 
            username,
            expiresAt: sessionExpires 
        });
    } catch (error) {
        console.error('Error registering user:', error);
        res.status(500).json({ error: 'Failed to register user' });
    }
});

// Create Game API
app.post('/api/games', async (req, res) => {
    try {
        const { username, sessionId } = req.body;
        if (!username || !sessionId) {
            return res.status(400).json({ error: 'Username and sessionId are required' });
        }
        
        // Use GameManager to create the game
        const roomId = await gameManager.createGame(sessionId, username);
        
        // Get the game state
        const game = gameManager.getGameState(roomId);
        
        res.status(201).json({ 
            roomId, 
            game 
        });
    } catch (error) {
        console.error('Error creating game:', error);
        res.status(500).json({ error: 'Failed to create game' });
    }
});

// Join Game API
app.post('/api/games/:roomId/join', async (req, res) => {
    try {
        const { roomId } = req.params;
        const { username, sessionId } = req.body;
        
        if (!username || !sessionId) {
            return res.status(400).json({ error: 'Username and sessionId are required' });
        }
        
        const game = games[roomId.toUpperCase()];
        if (!game) {
            return res.status(404).json({ error: 'Game not found' });
        }
        
        if (game.status !== 'waiting') {
            return res.status(400).json({ error: 'Game already started' });
        }
        
        // Add player to game
        game.players.push({ id: sessionId, username, score: 0 });
        
        // Update in database
        await mongoose.model('Game').findOneAndUpdate(
            { roomId: roomId.toUpperCase() },
            { $push: { players: { sessionId, username, score: 0 } } }
        );
        
        res.json({ game });
        
        // Broadcast to room via Socket.IO
        io.to(roomId.toUpperCase()).emit('player_joined', { 
            player: { id: sessionId, username },
            game: game
        });
    } catch (error) {
        console.error('Error joining game:', error);
        res.status(500).json({ error: 'Failed to join game' });
    }
});

// Fix the Start Game API endpoint in server.js
app.post('/api/games/:roomId/start', async (req, res) => {
    try {
        const { roomId } = req.params;
        const { sessionId } = req.body;
        
        console.log(`API: Starting game ${roomId} requested by ${sessionId}`);
        
        // Get the game through GameManager
        const game = gameManager.getGameState(roomId);
        if (!game) {
            return res.status(404).json({ error: 'Game not found' });
        }
        
        if (sessionId !== game.host) {
            return res.status(403).json({ error: 'Only host can start the game' });
        }
        
        if (game.players.length < 2) {
            return res.status(400).json({ error: 'Need at least 2 players to start' });
        }
        
        // Start the game using GameManager
        await gameManager.startGame(roomId);
        
        // Get updated game state
        const updatedGame = gameManager.getGameState(roomId);
        
        res.json({ 
            game: updatedGame, 
            activePlayer: updatedGame.players[updatedGame.currentTurn] 
        });
        
        console.log(`API: Game ${roomId} started successfully`);
    } catch (error) {
        console.error('Error starting game:', error);
        res.status(500).json({ error: error.message || 'Failed to start game' });
    }
});

// After fetching a game from MongoDB, convert it to the client format
function convertDbGameToClientFormat(dbGame) {
  const clientGame = dbGame.toObject();
  clientGame.players = clientGame.players.map(player => ({
    id: player.sessionId,
    username: player.username,
    score: player.score
  }));
  return clientGame;
}

// Get Game Status API
app.get('/api/games/:roomId', async (req, res) => {
  try {
    const { roomId } = req.params;
    const game = games[roomId.toUpperCase()];
    
    if (!game) {
      // Try to find in database
      const dbGame = await Game.findOne({ roomId: roomId.toUpperCase() });
      if (!dbGame) {
        return res.status(404).json({ error: 'Game not found' });
      }
      return res.json({ game: convertDbGameToClientFormat(dbGame) });
    }
    
    res.json({ game });
  } catch (error) {
    console.error('Error fetching game:', error);
    res.status(500).json({ error: 'Failed to get game details' });
  }
});

// Get User Stats API
app.get('/api/users/:sessionId/stats', async (req, res) => {
    try {
        const { sessionId } = req.params;
        
        // Use the imported User model
        const user = await User.findOne({ sessionId });
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json({ stats: user.stats });
    } catch (error) {
        console.error('Error fetching user stats:', error);
        res.status(500).json({ error: 'Failed to get user stats' });
    }
});

// Add this endpoint after your other API endpoints

// Get Leaderboard API
app.get('/api/leaderboard', async (req, res) => {
    try {
        // Query for users with highest scores
        // Sort by gamesWon (descending), then by averageScore (descending)
        const users = await User.find({})
            .sort({ 'stats.gamesWon': -1, 'stats.averageScore': -1 })
            .limit(10) // Limit to top 10 players
            .select('username stats.gamesPlayed stats.gamesWon stats.averageScore stats.bestScore');
        
        // Format the response
        const leaderboard = users.map(user => ({
            username: user.username,
            gamesPlayed: user.stats.gamesPlayed,
            gamesWon: user.stats.gamesWon,
            averageScore: user.stats.averageScore,
            bestScore: user.stats.bestScore
        }));
        
        res.json({ leaderboard });
    } catch (error) {
        console.error('Error fetching leaderboard:', error);
        res.status(500).json({ error: 'Failed to get leaderboard data' });
    }
});

// Add this new endpoint

// Verify Session API
app.get('/api/sessions/verify', async (req, res) => {
    try {
        const sessionId = req.headers['x-session-id'];
        
        if (!sessionId) {
            return res.status(401).json({ valid: false, error: 'No session ID provided' });
        }
        
        const user = await User.findOne({ 
            sessionId,
            sessionExpires: { $gt: new Date() } // Session not expired
        });
        
        if (!user) {
            return res.status(401).json({ valid: false, error: 'Invalid or expired session' });
        }
        
        // Update last seen
        user.lastSeen = new Date();
        await user.save();
        
        res.json({ 
            valid: true, 
            username: user.username,
            sessionId: user.sessionId,
            expiresAt: user.sessionExpires
        });
    } catch (error) {
        console.error('Error verifying session:', error);
        res.status(500).json({ valid: false, error: 'Failed to verify session' });
    }
});

//temporary storage for games, use mongodb later
const games = {};

// Add before your Socket.IO event handlers

// Socket.IO session middleware
io.use(async (socket, next) => {
  try {
    const sessionId = socket.handshake.auth.sessionId;
    
    if (sessionId) {
      // Find user with this session ID
      const user = await User.findOne({ 
        sessionId,
        sessionExpires: { $gt: new Date() } // Session not expired
      });
      
      if (user) {
        // Update last seen
        user.lastSeen = new Date();
        await user.save();
        
        // Attach user data to socket
        socket.data.user = user;
        socket.data.sessionId = sessionId;
        socket.data.username = user.username;
        
        return next();
      }
    }
    
    // No session validation needed for new connections
    next();
  } catch (error) {
    console.error('Socket session middleware error:', error);
    next();
  }
});

// Add socket event logging
io.engine.on("connection_error", (err) => {
  console.log("Connection error:", err.req);      // the request object
  console.log("Error code:", err.code);           // the error code
  console.log("Error message:", err.message);     // the error message
  console.log("Error context:", err.context);     // some additional error context
});

io.on("connect_error", (err) => {
  console.log("Connect error:", err.message);
});

// Create a GameManager instance after creating the Socket.IO server
const gameManager = new GameManager(io);

// Add this debugging function in server.js
async function logRoomMembers(roomId) {
  try {
    const sockets = await io.in(roomId).fetchSockets();
    console.log(`Room ${roomId} has ${sockets.length} members:`);
    sockets.forEach(s => {
      console.log(` - Socket ${s.id} (${s.data?.username || 'unnamed'})`);
    });
  } catch (error) {
    console.error(`Error logging room members:`, error);
  }
}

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
    socket.on('create_game', async ({ username, sessionId }) => {
      try {
        // Create the game
        const roomId = await gameManager.createGame(sessionId || socket.id, username);
        
        // CRITICAL: Explicitly join the room
        socket.join(roomId);
        console.log(`Host socket ${socket.id} joined room ${roomId}`);
        
        // Log room members
        const roomMembers = await io.in(roomId).fetchSockets();
        console.log(`Room ${roomId} has ${roomMembers.length} members`);
        
        // Send confirmation to creator
        const game = gameManager.getGameState(roomId);
        socket.emit('game_created', { roomId, game });
        
        console.log(`Game created: ${roomId} by ${username}`);

        // Call this in both create_game and join_game handlers
        await logRoomMembers(roomId);
      } catch (error) {
        console.error(`Error creating game: ${error.message}`);
        socket.emit('error', { message: error.message });
      }
    });
    
    // HANDLE GAME JOINING
    socket.on('join_game', async ({ roomId, username, sessionId }) => {
      try {
        roomId = roomId.toUpperCase();
        console.log(`Join game request: ${username} trying to join ${roomId}`);
        
        // Join the game using GameManager
        const game = await gameManager.joinGame(roomId, sessionId || socket.id, username);
        
        // Join the socket room
        socket.join(roomId);
        
        // Log the rooms this socket is in
        const socketRooms = Array.from(socket.rooms);
        console.log(`Socket ${socket.id} is in rooms:`, socketRooms);
        
        // Get updated game state
        const gameState = gameManager.getGameState(roomId);
        
        // Emit to the joining player that they've joined successfully
        socket.emit('game_joined', { 
          game: gameState 
        });
        
        // Notify ALL clients in the room (including the host)
        console.log(`Broadcasting player_joined to room ${roomId}`);
        io.to(roomId).emit('player_joined', { 
          player: { id: sessionId || socket.id, username },
          game: gameState
        });
        
        // Verify members in the room after join
        const roomMembers = await io.in(roomId).fetchSockets();
        console.log(`Room ${roomId} now has ${roomMembers.length} members after join`);
        
        console.log(`${username} joined game ${roomId}`);

        // Call this in both create_game and join_game handlers
        await logRoomMembers(roomId);
      } catch (error) {
        console.error(`Error joining game:`, error);
        socket.emit('error', { message: error.message });
      }
    });
    
    // HANDLE GAME START 
    socket.on('game_start', async ({ roomId, sessionId, difficulty, rounds }) => {
        try {
            console.log(`START GAME REQUEST RECEIVED for room ${roomId}`);
            console.log(`Requested by session ID: ${sessionId}`);
            console.log(`Selected difficulty: ${difficulty || 'mixed'}`);
            console.log(`Selected rounds: ${rounds || 5}`);
            console.log(`Socket ID: ${socket.id}`);
            
            // Get the game state
            const game = gameManager.getGameState(roomId);
            if (!game) {
                console.error(`Game with ID ${roomId} not found`);
                throw new Error(`Game with ID ${roomId} not found`);
            }
            
            console.log(`Game found:`, JSON.stringify(game, null, 2));
            console.log(`Host ID: ${game.host}, User ID: ${sessionId}`);
            console.log(`Host match? ${game.host === sessionId}`);
            
            // Update game settings with the selected options
            let settingsUpdated = false;
            
            if (difficulty && game.difficulty !== difficulty) {
                await gameManager.updateGameSettings(roomId, { difficulty });
                settingsUpdated = true;
            }
            
            if (rounds && [5, 8, 10].includes(rounds) && game.totalRounds !== rounds) {
                await gameManager.updateGameSettings(roomId, { rounds });
                settingsUpdated = true;
            }
            
            // Start the game
            await gameManager.startGame(roomId);
            console.log(`Game ${roomId} successfully started`);
        } catch (error) {
            console.error(`Error starting game: ${error.message}`);
            socket.emit('error', { message: error.message });
        }
    });
    
    // HANDLE WORD ANNOUNCEMENT
    // This is handled differently in GameManager - the words are pre-selected
    // So we don't need this event handler anymore
    
    // HANDLE PLAYER ATTEMPT
    socket.on('player_attempt', async ({ roomId, attempt, sessionId }) => {
        try {
            await gameManager.processAttempt(roomId, sessionId || socket.id, attempt);
        } catch (error) {
            console.error(`Error processing attempt: ${error.message}`);
            socket.emit('error', { message: error.message });
        }
    });
    
    // HANDLE GAME END
    socket.on('game_end', async ({ roomId }) => {
        try {
            await gameManager.endGame(roomId);
        } catch (error) {
            console.error(`Error ending game: ${error.message}`);
            socket.emit('error', { message: error.message });
        }
    });
    
    // HANDLE DISCONNECTING
    socket.on('disconnect', async () => {
        console.log('User disconnected:', socket.id);
        await gameManager.handleDisconnect(socket.id);
    });

    // USER RECONNECTION
    socket.on('user_connected', async ({ sessionId, username }) => {
        // Keep your existing user reconnection logic
    });

    // Add this to your server.js socket handlers
    socket.on('test_connection', (data) => {
      console.log('Received test message:', data);
      socket.emit('test_response', { 
        received: data,
        serverTime: new Date().toISOString(),
        socketId: socket.id
      });
    });

    // Add this to your server.js socket handlers
    socket.on('join_room', ({ roomId }) => {
      socket.join(roomId);
      socket.emit('join_room_success', { roomId });
      console.log(`Socket ${socket.id} joined room ${roomId}`);
    });

    // Add to your server.js socket handlers
    socket.on('check_room', async ({ roomId }) => {
      try {
        const roomSockets = await io.in(roomId).fetchSockets();
        const roomStatus = {
          roomId,
          memberCount: roomSockets.length,
          members: roomSockets.map(s => ({
            id: s.id,
            sessionId: s.data?.sessionId,
            username: s.data?.username
          }))
        };
        
        console.log('Room status:', roomStatus);
        
        // Send back only to the requesting client
        socket.emit('check_room_response', roomStatus);
      } catch (error) {
        console.error('Error checking room:', error);
        socket.emit('error', { message: 'Error checking room status' });
      }
    });

    // Add handler for game state requests
    socket.on('request_game_state', ({ roomId }) => {
      try {
        const game = gameManager.getGameState(roomId);
        if (game) {
          socket.emit('game_state_update', { game });
        }
      } catch (error) {
        console.error('Error sending game state:', error);
      }
    });

    // Add this to your socket event handlers
    socket.on('update_game_settings', async ({ roomId, settings }) => {
      try {
        // Verify the user is the host
        const game = gameManager.getGameState(roomId);
        if (!game) {
          throw new Error(`Game with ID ${roomId} not found`);
        }
        
        const userId = socket.data.sessionId || socket.id;
        if (game.host !== userId) {
          throw new Error('Only the host can update game settings');
        }
        
        // Update the settings
        await gameManager.updateGameSettings(roomId, settings);
        
        // Get updated game state
        const updatedGame = gameManager.getGameState(roomId);
        
        // Notify all clients in the room
        io.to(roomId).emit('game_settings_updated', {
          game: updatedGame,
          settings: settings
        });
        
        console.log(`Game ${roomId} settings updated:`, settings);
      } catch (error) {
        console.error(`Error updating game settings: ${error.message}`);
        socket.emit('error', { message: error.message });
      }
    });
});

// Start the server
const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// test comment
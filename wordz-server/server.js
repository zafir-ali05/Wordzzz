require('dotenv').config();

const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const { connectDB } = require('./db');
const User = require('./models/User');
const GameManager = require('./services/gameManager');

const allowedOrigins = [
  process.env.CLIENT_URL || 'http://localhost:3000',
  'https://www.wordzzz.xyz',
  ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
  ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
    : []),
];

const app = express();
app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json());

const gameManager = new GameManager();

// Health check (does not require DB)
app.get('/api/status', (_req, res) => {
  res.json({ message: 'Server is running' });
});

// Ensure MongoDB connection is established before handling API requests (serverless-safe)
app.use('/api', async (_req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error('Database connection error:', error);
    res.status(503).json({ error: 'Database unavailable' });
  }
});

// Session validation middleware
const validateSession = async (req, _res, next) => {
  const sessionId = req.headers['x-session-id'] || req.body?.sessionId;
  if (!sessionId) return next();

  try {
    const user = await User.findOne({
      sessionId,
      sessionExpires: { $gt: new Date() },
    });

    if (user) {
      user.lastSeen = new Date();
      await user.save();
      req.user = user;
    }
  } catch (error) {
    console.error('Session validation error:', error);
  }

  next();
};

app.use('/api/games', validateSession);
app.use('/api/users/:sessionId', validateSession);

// Register user
app.post('/api/users', async (req, res) => {
  try {
    const { username } = req.body || {};
    if (!username || username.trim() === '') {
      return res.status(400).json({ error: 'Username is required' });
    }

    const sessionId = crypto.randomBytes(16).toString('hex');
    const sessionExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const user = new User({
      username: username.trim(),
      sessionId,
      sessionExpires,
      lastSeen: new Date(),
    });

    await user.save();
    res.status(201).json({
      sessionId,
      username: user.username,
      expiresAt: sessionExpires,
    });
  } catch (error) {
    console.error('Error registering user:', error);
    res.status(500).json({ error: 'Failed to register user' });
  }
});

// Verify session
app.get('/api/sessions/verify', async (req, res) => {
  try {
    const sessionId = req.headers['x-session-id'];
    if (!sessionId) {
      return res.status(401).json({ valid: false, error: 'No session ID provided' });
    }

    const user = await User.findOne({
      sessionId,
      sessionExpires: { $gt: new Date() },
    });

    if (!user) {
      return res.status(401).json({ valid: false, error: 'Invalid or expired session' });
    }

    user.lastSeen = new Date();
    await user.save();

    res.json({
      valid: true,
      username: user.username,
      sessionId: user.sessionId,
      expiresAt: user.sessionExpires,
    });
  } catch (error) {
    console.error('Error verifying session:', error);
    res.status(500).json({ valid: false, error: 'Failed to verify session' });
  }
});

// Create game
app.post('/api/games', async (req, res) => {
  try {
    const { username, sessionId } = req.body || {};
    if (!username || !sessionId) {
      return res.status(400).json({ error: 'Username and sessionId are required' });
    }

    const { roomId, game } = await gameManager.createGame(sessionId, username);
    res.status(201).json({ roomId, game });
  } catch (error) {
    console.error('Error creating game:', error);
    res.status(500).json({ error: 'Failed to create game' });
  }
});

// Get game state (polled by clients; lazily handles turn timeouts)
app.get('/api/games/:roomId', async (req, res) => {
  try {
    const game = await gameManager.getGameState(req.params.roomId);
    if (!game) {
      return res.status(404).json({ error: 'Game not found' });
    }
    res.json({ game });
  } catch (error) {
    console.error('Error fetching game:', error);
    res.status(500).json({ error: 'Failed to get game details' });
  }
});

// Join game
app.post('/api/games/:roomId/join', async (req, res) => {
  try {
    const { username, sessionId } = req.body || {};
    if (!username || !sessionId) {
      return res.status(400).json({ error: 'Username and sessionId are required' });
    }

    const game = await gameManager.joinGame(req.params.roomId, sessionId, username);
    res.json({ game });
  } catch (error) {
    const status = error.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: error.message || 'Failed to join game' });
  }
});

// Leave game
app.post('/api/games/:roomId/leave', async (req, res) => {
  try {
    const { sessionId } = req.body || {};
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId is required' });
    }

    const game = await gameManager.leaveGame(req.params.roomId, sessionId);
    res.json({ game });
  } catch (error) {
    console.error('Error leaving game:', error);
    res.status(500).json({ error: 'Failed to leave game' });
  }
});

// Update game settings (host only)
app.patch('/api/games/:roomId/settings', async (req, res) => {
  try {
    const { sessionId, difficulty, rounds } = req.body || {};
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId is required' });
    }

    const game = await gameManager.updateGameSettings(req.params.roomId, sessionId, {
      difficulty,
      rounds,
    });
    res.json({ game });
  } catch (error) {
    const status = error.message.includes('Only the host')
      ? 403
      : error.message.includes('not found')
      ? 404
      : 400;
    res.status(status).json({ error: error.message || 'Failed to update settings' });
  }
});

// Start game (host only)
app.post('/api/games/:roomId/start', async (req, res) => {
  try {
    const { sessionId, difficulty, rounds } = req.body || {};
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId is required' });
    }

    const game = await gameManager.startGame(req.params.roomId, sessionId, {
      difficulty,
      rounds,
    });
    res.json({
      game,
      activePlayer: game.players[game.currentTurn],
    });
  } catch (error) {
    const status = error.message.includes('Only the host')
      ? 403
      : error.message.includes('not found')
      ? 404
      : 400;
    res.status(status).json({ error: error.message || 'Failed to start game' });
  }
});

// Submit spelling attempt (active player only)
app.post('/api/games/:roomId/attempt', async (req, res) => {
  try {
    const { sessionId, attempt } = req.body || {};
    if (!sessionId || typeof attempt !== 'string') {
      return res.status(400).json({ error: 'sessionId and attempt are required' });
    }

    const result = await gameManager.processAttempt(
      req.params.roomId,
      sessionId,
      attempt
    );
    res.json(result);
  } catch (error) {
    const status = error.message.includes('Not your turn')
      ? 403
      : error.message.includes('not found')
      ? 404
      : 400;
    res.status(status).json({ error: error.message || 'Failed to submit attempt' });
  }
});

// End game (host only)
app.post('/api/games/:roomId/end', async (req, res) => {
  try {
    const { sessionId } = req.body || {};
    if (!sessionId) {
      return res.status(400).json({ error: 'sessionId is required' });
    }

    const game = await gameManager.endGame(req.params.roomId, sessionId);
    res.json({ game, winner: game.winner });
  } catch (error) {
    const status = error.message.includes('Only the host')
      ? 403
      : error.message.includes('not found')
      ? 404
      : 400;
    res.status(status).json({ error: error.message || 'Failed to end game' });
  }
});

// Get user stats
app.get('/api/users/:sessionId/stats', async (req, res) => {
  try {
    const user = await User.findOne({ sessionId: req.params.sessionId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ stats: user.stats });
  } catch (error) {
    console.error('Error fetching user stats:', error);
    res.status(500).json({ error: 'Failed to get user stats' });
  }
});

// Get leaderboard
app.get('/api/leaderboard', async (_req, res) => {
  try {
    const users = await User.find({})
      .sort({ 'stats.gamesWon': -1, 'stats.averageScore': -1 })
      .limit(10)
      .select('username stats.gamesPlayed stats.gamesWon stats.averageScore stats.bestScore');

    const leaderboard = users.map((user) => ({
      username: user.username,
      gamesPlayed: user.stats.gamesPlayed,
      gamesWon: user.stats.gamesWon,
      averageScore: user.stats.averageScore,
      bestScore: user.stats.bestScore,
    }));

    res.json({ leaderboard });
  } catch (error) {
    console.error('Error fetching leaderboard:', error);
    res.status(500).json({ error: 'Failed to get leaderboard data' });
  }
});

// Start local server when run directly
if (require.main === module) {
  const PORT = process.env.PORT || 4000;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

// Export Express app for Vercel Services
module.exports = app;

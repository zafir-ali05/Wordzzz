const mongoose = require('mongoose');

const GameSchema = new mongoose.Schema({
  roomId: {
    type: String,
    required: true,
    unique: true
  },
  host: {
    type: String,
    required: true
  },
  players: [{
    sessionId: String,
    username: String,
    score: { type: Number, default: 0 }
  }],
  status: {
    type: String,
    enum: ['waiting', 'playing', 'completed'],
    default: 'waiting'
  },
  currentRound: {
    type: Number,
    default: 0
  },
  totalRounds: {
    type: Number,
    default: 5
  },
  currentTurn: {
    type: Number,
    default: null
  },
  currentWord: {
    type: String,
    default: null
  },
  guessedWords: {
    type: [String],
    default: []
  },
  roundWords: {
    type: [String],
    default: []
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  lastUpdated: {
    type: Date,
    default: Date.now,
    index: { expires: '24h' } // Delete games after 24 hours of inactivity
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard', 'expert', 'mixed'],
    default: 'mixed'
  }
});

module.exports = mongoose.model('Game', GameSchema);

// And update this field whenever the game is updated:
// In your updateGameInDb method:
async function updateGameInDb(roomId, update) {
  try {
    await Game.findOneAndUpdate(
      { roomId }, 
      { ...update, lastUpdated: new Date() }
    );
    return true;
  } catch (error) {
    console.error('Error updating game in database:', error);
    return false;
  }
}
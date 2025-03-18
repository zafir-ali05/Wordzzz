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
    default: Date.now
  }
});

module.exports = mongoose.model('Game', GameSchema);
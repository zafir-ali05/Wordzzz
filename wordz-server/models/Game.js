const mongoose = require('mongoose');

const WordItemSchema = new mongoose.Schema(
  {
    word: { type: String, required: true },
    definition: { type: String, default: 'No definition available' },
    partOfSpeech: { type: String, default: 'noun' },
  },
  { _id: false }
);

const AttemptResultSchema = new mongoose.Schema(
  {
    id: Number,
    playerId: String,
    playerName: String,
    word: String,
    attempt: String,
    correct: Boolean,
    timedOut: Boolean,
    definition: String,
    partOfSpeech: String,
  },
  { _id: false }
);

const GameSchema = new mongoose.Schema({
  roomId: {
    type: String,
    required: true,
    unique: true,
  },
  host: {
    type: String,
    required: true,
  },
  players: [
    {
      sessionId: String,
      username: String,
      score: { type: Number, default: 0 },
    },
  ],
  status: {
    type: String,
    enum: ['waiting', 'playing', 'completed'],
    default: 'waiting',
  },
  currentRound: {
    type: Number,
    default: 0,
  },
  totalRounds: {
    type: Number,
    default: 5,
  },
  maxPlayers: {
    type: Number,
    default: 8,
  },
  currentTurn: {
    type: Number,
    default: null,
  },
  turnSequence: {
    type: Number,
    default: 0,
  },
  turnEndsAt: {
    type: Date,
    default: null,
  },
  currentWord: {
    type: String,
    default: null,
  },
  currentDefinition: {
    type: String,
    default: '',
  },
  currentPartOfSpeech: {
    type: String,
    default: '',
  },
  roundWords: {
    type: [WordItemSchema],
    default: [],
  },
  lastAttemptResult: {
    type: AttemptResultSchema,
    default: null,
  },
  winner: {
    id: String,
    username: String,
    score: Number,
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard', 'expert', 'mixed'],
    default: 'mixed',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  lastUpdated: {
    type: Date,
    default: Date.now,
    index: { expires: '24h' },
  },
});

module.exports = mongoose.models.Game || mongoose.model('Game', GameSchema);

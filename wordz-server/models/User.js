const mongoose = require('mongoose');


const UserSchema = new mongoose.Schema({
    username: {
      type: String,
      required: true,
      trim: true
    },
    sessionId: {
      type: String,
      required: true,
      unique: true
    },
    stats: {
      gamesPlayed: { type: Number, default: 0 },
      gamesWon: { type: Number, default: 0 },
      correctWords: { type: Number, default: 0 },
      incorrectWords: { type: Number, default: 0 },
      bestScore: { type: Number, default: 0 },
      averageScore: { type: Number, default: 0 }
    },
    lastSeen: {
      type: Date,
      default: Date.now
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  });
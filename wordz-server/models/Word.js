const mongoose = require('mongoose');


const WordSchema = new mongoose.Schema({
    word: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },
    difficulty: {
      type: String,
      enum: ['easy', 'medium', 'hard', 'expert'],
      required: true
    },
    definition: {
      type: String,
      required: true
    },
    partOfSpeech: {
      type: String
    },
    usage: {
      type: String
    },
    audioUrl: {
      type: String
    }
  });

module.exports = mongoose.models.Word || mongoose.model('Word', WordSchema);
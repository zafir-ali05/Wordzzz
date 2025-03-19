const Word = require('../models/Word');

class WordService {
  /**
   * Get words for a game with specified difficulty
   * @param {number} count - Number of words to fetch
   * @param {string} difficulty - 'easy', 'medium', 'hard', 'expert', or 'mixed'
   * @param {boolean} progressive - If true, gradually increase difficulty
   * @returns {Promise<Array>} - Array of word objects
   */
  static async getGameWords(count, difficulty = 'mixed', progressive = false) {
    try {
      console.log(`WordService: Getting ${count} ${difficulty} words (progressive: ${progressive})`);
      
      // Fallback words in case database query fails
      const fallbackWords = [
        { word: "apple", definition: "A fruit with red or green skin", partOfSpeech: "noun", difficulty: "easy" },
        { word: "banana", definition: "A long curved fruit with yellow skin", partOfSpeech: "noun", difficulty: "easy" },
        { word: "cherry", definition: "A small round fruit with red skin", partOfSpeech: "noun", difficulty: "easy" },
        { word: "dolphin", definition: "A marine mammal known for its intelligence", partOfSpeech: "noun", difficulty: "medium" },
        { word: "elephant", definition: "A large mammal with a long trunk", partOfSpeech: "noun", difficulty: "medium" },
        { word: "fantastic", definition: "Extremely good; wonderful", partOfSpeech: "adjective", difficulty: "medium" },
        { word: "graceful", definition: "Having or showing grace or elegance", partOfSpeech: "adjective", difficulty: "hard" },
        { word: "helicopter", definition: "An aircraft with rotating wings", partOfSpeech: "noun", difficulty: "hard" },
        { word: "interesting", definition: "Arousing curiosity or attention", partOfSpeech: "adjective", difficulty: "hard" },
        { word: "juxtaposition", definition: "The fact of two things being placed close together with contrasting effect", partOfSpeech: "noun", difficulty: "expert" }
      ];
      
      try {
        let query = {};
        if (difficulty !== 'mixed') {
          query.difficulty = difficulty;
        }
        
        // Attempt to fetch words from database
        const words = await Word.aggregate([
          { $match: query },
          { $sample: { size: count } }
        ]);
        
        console.log(`Found ${words.length} words from database`);
        
        // If we have enough words, return them
        if (words.length >= count) {
          return words;
        }
        
        // If we don't have enough words, use fallbacks to fill the gap
        console.log(`Not enough words from database, using ${count - words.length} fallbacks`);
        return [...words, ...fallbackWords.slice(0, count - words.length)];
      } catch (error) {
        console.error('Database error fetching words:', error);
        // Use fallback words if database query fails
        console.log(`Using ${Math.min(count, fallbackWords.length)} fallback words`);
        return fallbackWords.slice(0, Math.min(count, fallbackWords.length));
      }
    } catch (error) {
      console.error('Error in WordService.getGameWords:', error);
      throw error;
    }
  }
  
  /**
   * Check if a word exists in the database
   * @param {string} word - The word to check
   * @returns {Promise<boolean>} - True if word exists
   */
  static async validateWord(word) {
    try {
      const wordDoc = await Word.findOne({ word: word.toLowerCase() });
      return wordDoc !== null;
    } catch (error) {
      console.error('Error validating word:', error);
      return false;
    }
  }
  
  /**
   * Shuffle an array using Fisher-Yates algorithm
   * @param {Array} array - Array to shuffle
   * @returns {Array} - Shuffled array
   */
  static shuffleArray(array) {
    const newArray = [...array];
    for (let i = newArray.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
    }
    return newArray;
  }
}

module.exports = WordService;
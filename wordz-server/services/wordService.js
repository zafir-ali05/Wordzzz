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
        let availableWords = [];
        
        if (difficulty !== 'mixed') {
          // Get words of specific difficulty
          query.difficulty = difficulty;
          
          // First, count how many words are available with this difficulty
          const totalAvailable = await Word.countDocuments(query);
          console.log(`Found ${totalAvailable} ${difficulty} words in database`);
          
          // Try to get ALL words of this difficulty up to 100 max
          // Instead of getting just what we need, get everything available
          if (totalAvailable > 0) {
            // Get all words of this difficulty (increased limit to get all 40 words)
            const allWords = await Word.find(query).limit(100);
            console.log(`Fetched ${allWords.length} ${difficulty} words from database`);
            
            // Shuffle words to get random selection
            availableWords = WordService.shuffleArray(allWords);
            
            // Use ALL available words, not just the count requested
            // We'll now return the entire set of shuffled words
            console.log(`Using all ${availableWords.length} available words instead of limiting to ${count}`);
            
            // Return all available words (max 100)
            return availableWords;
          }
        } else {
          // For mixed difficulty, get more from each category
          const difficulties = ['easy', 'medium', 'hard', 'expert'];
          
          // Get all available words from each difficulty (up to 40 each)
          for (const diff of difficulties) {
            const diffWords = await Word.find({ difficulty: diff }).limit(40);
            availableWords = [...availableWords, ...diffWords];
          }
          
          // Shuffle all the words
          availableWords = WordService.shuffleArray(availableWords);
          
          // Return all available words (after shuffling)
          console.log(`Using all ${availableWords.length} available mixed words`);
          return availableWords;
        }
        
        // If we don't have any words, use fallbacks
        console.log(`No words from database, using fallbacks`);
        return fallbackWords;
      } catch (dbError) {
        console.error('Database error fetching words:', dbError);
        // Use fallback words if database query fails
        console.log(`Using fallback words due to database error`);
        return fallbackWords;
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
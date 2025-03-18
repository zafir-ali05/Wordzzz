require('dotenv').config();
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const Word = require('./models/Word');

// MongoDB connection string - Make sure this is correct
const MONGO_URI = 'mongodb+srv://zafirali05:NtJhwuNxUEquuc09@wordz-cluster.quxvw.mongodb.net/?retryWrites=true&w=majority&appName=wordz-cluster';

// Function to load words from JSON files
const loadWordsFromFile = (filename) => {
  try {
    // Fixed path: data files are inside wordz-server/data directory
    const filePath = path.join(__dirname, 'data', filename);
    console.log(`Reading from: ${filePath}`);
    
    const data = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error(`Error reading ${filename}:`, error.message);
    return [];
  }
};

// Connect to MongoDB and seed the database
async function seedDatabase() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB');

    // First, clear existing words to avoid duplicates
    await Word.deleteMany({});
    console.log('Cleared existing words from database');

    // Load words from all difficulty files
    const easyWords = loadWordsFromFile('easy_words.json');
    console.log(`Loaded ${easyWords.length} easy words`);
    
    const mediumWords = loadWordsFromFile('medium_words.json');
    console.log(`Loaded ${mediumWords.length} medium words`);
    
    const hardWords = loadWordsFromFile('hard_words.json');
    console.log(`Loaded ${hardWords.length} hard words`);
    
    const expertWords = loadWordsFromFile('expert_words.json');
    console.log(`Loaded ${expertWords.length} expert words`);

    // Combine all words
    const allWords = [...easyWords, ...mediumWords, ...hardWords, ...expertWords];
    console.log(`Total words to insert: ${allWords.length}`);

    if (allWords.length === 0) {
      throw new Error('No words loaded from JSON files');
    }

    // Insert words into database
    const result = await Word.insertMany(allWords);
    console.log(`Successfully added ${result.length} words to the database:`);
    console.log(`- Easy: ${easyWords.length} words`);
    console.log(`- Medium: ${mediumWords.length} words`);
    console.log(`- Hard: ${hardWords.length} words`);
    console.log(`- Expert: ${expertWords.length} words`);

    console.log('Database seeding completed successfully!');
  } catch (error) {
    console.error('Error seeding database:', error);
  } finally {
    try {
      // Close the connection when done
      await mongoose.connection.close();
      console.log('MongoDB connection closed');
    } catch (err) {
      console.error('Error closing database connection:', err);
    }
  }
}

// Execute the seeding function
seedDatabase();
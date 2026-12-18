// services/GameManager.js
const Game = require('../models/Game');
const WordService = require('../services/wordService');

class GameManager {
  constructor(io) {
    this.io = io;
    this.activeGames = {}; // Store active games in memory for fast access
  }

  // Consistent method for updating a game in the database
  async updateGameInDb(roomId, update) {
    try {
      const dbUpdate = update.$push || update.$set
        ? { ...update, $set: { ...(update.$set || {}), lastUpdated: new Date() } }
        : { ...update, lastUpdated: new Date() };

      await Game.findOneAndUpdate(
        { roomId },
        dbUpdate
      );
      return true;
    } catch (error) {
      console.error('Error updating game in database:', error);
      // Continue game logic even if DB update fails
      return false;
    }
  }
  
  // Create a new game
  async createGame(hostId, username, settings = {}) {
    try {
      console.log(`Creating game with host ${username} (${hostId})`);
      
      // Generate a unique room ID
      const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();
      
      // Use consistent ID format - store hostId directly
      this.activeGames[roomId] = {
        roomId,
        host: hostId,  // Explicitly store the hostId as provided
        players: [{ id: hostId, username, score: 0 }],
        status: 'waiting',
        currentRound: 0,
        totalRounds: settings.rounds || 5,
        maxPlayers: settings.maxPlayers || 8,
        difficulty: settings.difficulty || 'mixed', // Store difficulty setting
        currentTurn: null,
        currentWord: null,
        guessedWords: [],
        roundWords: []
      };
      
      // Create game in database with same host ID
      const game = new Game({
        roomId,
        host: hostId,  // Use the same hostId for DB
        players: [
          {
            sessionId: hostId,  // Store as sessionId in DB schema
            username,
            score: 0
          }
        ],
        status: 'waiting',
        currentRound: 0,
        totalRounds: settings.rounds || 5,
        difficulty: settings.difficulty || 'mixed' // Store difficulty in DB
      });
      
      await game.save();
      console.log(`Game created: ${roomId} by ${username} (${hostId})`);
      return roomId;
    } catch (error) {
      console.error('Error creating game:', error);
      throw error;
    }
  }
  
  // Add a method to update game settings
  async updateGameSettings(roomId, settings) {
    try {
      const game = this.activeGames[roomId];
      if (!game) {
        throw new Error(`Game with ID ${roomId} not found`);
      }
      
      // Track if we need to update the database
      let needsDbUpdate = false;
      let dbUpdate = {};
      
      // Update difficulty if provided
      if (settings.difficulty) {
        game.difficulty = settings.difficulty;
        dbUpdate.difficulty = settings.difficulty;
        needsDbUpdate = true;
        console.log(`Game ${roomId} difficulty updated to ${settings.difficulty}`);
      }
      
      // Update rounds if provided
      if (settings.rounds && [3, 5, 7, 10].includes(settings.rounds)) {
        game.totalRounds = settings.rounds;
        dbUpdate.totalRounds = settings.rounds;
        needsDbUpdate = true;
        console.log(`Game ${roomId} rounds updated to ${settings.rounds}`);
      }
      
      // Update in database if needed
      if (needsDbUpdate) {
        await this.updateGameInDb(roomId, dbUpdate);
      }
      
      return true;
    } catch (error) {
      console.error('Error updating game settings:', error);
      throw error;
    }
  }

  // Get the current state of a game
  getGameState(roomId) {
    const game = this.activeGames[roomId];
    
    if (!game) {
      return null;
    }
    
    // Return a safe version without the sensitive word information
    return {
      roomId: game.roomId,
      status: game.status,
      host: game.host,
      players: game.players,
      currentRound: game.currentRound,
      totalRounds: game.totalRounds,
      currentTurn: game.currentTurn,
      timeRemaining: game.timeRemaining || 0
    };
  }
  
  // Join an existing game
  async joinGame(roomId, sessionId, username) {
    try {
      console.log(`${username} (${sessionId}) is joining game ${roomId}`);
      
      // Check if game exists
      const game = this.activeGames[roomId];
      if (!game) {
        throw new Error(`Game with ID ${roomId} not found`);
      }
      
      // Check game status
      if (game.status !== 'waiting') {
        throw new Error('This game has already started');
      }
      
      // Check if player is already in the game
      const existingPlayer = game.players.find(player => player.id === sessionId);
      if (existingPlayer) {
        // Player already joined, just return the game
        return game;
      }
      
      // Check if game is full
      const maxPlayers = game.maxPlayers || 8;
      if (game.players.length >= maxPlayers) {
        throw new Error('Game is full');
      }
      
      // Add player to game
      const newPlayer = { id: sessionId, username, score: 0 };
      game.players.push(newPlayer);
      
      // Update in database
      await this.updateGameInDb(roomId, {
        $push: { players: { sessionId, username, score: 0 } }
      });
      
      console.log(`${username} joined game ${roomId}`);
      return game;
    } catch (error) {
      console.error('Error joining game:', error);
      throw error;
    }
  }
  
  // Start the game
  async startGame(roomId) {
    try {
      console.log(`Starting game ${roomId}`);
      
      // Check if game exists
      const game = this.activeGames[roomId];
      if (!game) {
        throw new Error(`Game with ID ${roomId} not found`);
      }
      
      // Check if enough players
      if (game.players.length < 2) {
        throw new Error('Need at least 2 players to start a game');
      }
      
      // Update game status
      game.status = 'playing';
      game.currentRound = 1;
      game.currentTurn = 0;
      
      // Get words for the game using the selected difficulty
      const wordCount = game.totalRounds * game.players.length;
      const difficulty = game.difficulty || 'mixed';
      
      console.log(`Fetching ${wordCount} words with difficulty: ${difficulty}`);
      
      try {
        // Pass the game's difficulty to the WordService
        const gameWords = await WordService.getGameWords(wordCount, difficulty, false);
        console.log(`Successfully fetched ${gameWords.length} words`);
        
        // Store the words in the game object
        game.roundWords = gameWords.map(word => ({
          word: word.word,
          definition: word.definition || "No definition available",
          partOfSpeech: word.partOfSpeech || "noun"
        }));
        
        // Select first word
        const firstWord = game.roundWords[0];
        game.currentWord = firstWord.word;
        
        // Update in database
        await this.updateGameInDb(roomId, {
          status: 'playing',
          currentRound: 1,
          currentTurn: 0,
          currentWord: firstWord.word
        });
        
        // Notify all clients that the game has started
        this.io.to(roomId).emit('game_started', {
          game: this.getGameState(roomId),
          activePlayer: game.players[game.currentTurn]
        });
        
        // Start the timer for this turn
        this.startTurnTimer(roomId);
        
        // Emit word to clients
        this.io.to(roomId).emit('word_revealed', {
          word: firstWord.word,
          definition: firstWord.definition,
          partOfSpeech: firstWord.partOfSpeech
        });
        
        console.log(`Game ${roomId} started successfully`);
        return true;
      } catch (error) {
        console.error(`Error fetching words: ${error.message}`);
        throw new Error(`Failed to start game: Could not fetch words`);
      }
    } catch (error) {
      console.error(`Error in GameManager.startGame:`, error);
      throw error;
    }
  }
  
  // Start the timer for the current turn
  startTurnTimer(roomId, turnTime = 30) {
    const game = this.activeGames[roomId];
    if (!game) return;
    
    console.log(`Starting timer for game ${roomId}`);
    
    // Clear any existing timer
    if (game.timer) {
      clearInterval(game.timer);
    }
    
    // Set initial time
    game.timeRemaining = turnTime;
    
    // Emit initial time
    this.io.to(roomId).emit('timer_update', { 
      timeRemaining: game.timeRemaining 
    });
    
    // Create timer that ticks every second
    game.timer = setInterval(() => {
      // Reduce time by 1 second
      game.timeRemaining--;
      
      // Emit updated time to all clients
      this.io.to(roomId).emit('timer_update', { 
        timeRemaining: game.timeRemaining 
      });
      
      // Check if time's up
      if (game.timeRemaining <= 0) {
        // Clear the timer
        clearInterval(game.timer);
        
        // Handle time's up - player didn't respond in time
        this.handleTimeUp(roomId);
      }
    }, 1000);
  }
  
  // Handle when a player runs out of time
  async handleTimeUp(roomId) {
    const game = this.activeGames[roomId];
    if (!game) return;
    
    console.log(`Time's up for game ${roomId}`);
    
    // Get current player and word
    const currentPlayer = game.players[game.currentTurn];
    const currentWord = game.currentWord;
    
    // Emit attempt result with timedOut flag
    this.io.to(roomId).emit('attempt_result', {
      playerId: currentPlayer.id,
      playerName: currentPlayer.username,
      word: currentWord,
      attempt: "",
      correct: false,
      timedOut: true
    });
    
    // Move to next turn
    await this.advanceToNextTurn(roomId);
  }
  
  // Advance to the next player's turn
  async advanceToNextTurn(roomId) {
    const game = this.activeGames[roomId];
    if (!game) return;
    
    console.log(`Advancing to next turn for game ${roomId}`);
    
    // Increment turn index, with wraparound
    game.currentTurn = (game.currentTurn + 1) % game.players.length;
    
    // If we've completed a full round of turns
    if (game.currentTurn === 0) {
      game.currentRound++;
      
      // Check if game is over
      if (game.currentRound > game.totalRounds) {
        await this.endGame(roomId);
        return;
      }
    }
    
    // Get the next word and player
    const wordIndex = (game.currentRound - 1) * game.players.length + game.currentTurn;
    if (wordIndex >= game.roundWords.length) {
      console.error(`Word index out of bounds: ${wordIndex}`);
      await this.endGame(roomId);
      return;
    }
    
    const nextWord = game.roundWords[wordIndex];
    game.currentWord = nextWord.word;
    
    const nextPlayer = game.players[game.currentTurn];
    
    // Update database
    await this.updateGameInDb(roomId, {
      currentTurn: game.currentTurn,
      currentRound: game.currentRound,
      currentWord: nextWord.word
    });
    
    // Emit round completed event
    this.io.to(roomId).emit('round_completed', {
      game: this.getGameState(roomId),
      nextPlayer: nextPlayer
    });
    
    // Emit the new word
    this.io.to(roomId).emit('word_revealed', {
      word: nextWord.word,
      definition: nextWord.definition,
      partOfSpeech: nextWord.partOfSpeech
    });
    
    // Start new timer for this turn
    this.startTurnTimer(roomId);
  }
  
  // Process a player's spelling attempt
  async processAttempt(roomId, playerId, attempt) {
    try {
      const game = this.activeGames[roomId];
      if (!game) {
        throw new Error(`Game with ID ${roomId} not found`);
      }
      
      // Check if game is in playing state
      if (game.status !== 'playing') {
        throw new Error('Game is not in progress');
      }
      
      // Get current player
      const currentPlayer = game.players[game.currentTurn];
      if (!currentPlayer || currentPlayer.id !== playerId) {
        throw new Error('Not your turn');
      }
      
      console.log(`Processing attempt for ${roomId}: ${attempt}`);
      
      // Clear the timer
      if (game.timer) {
        clearInterval(game.timer);
      }
      
      // Check if attempt is correct
      const isCorrect = attempt.trim().toLowerCase() === game.currentWord.toLowerCase();
      
      // Update score if correct
      if (isCorrect) {
        currentPlayer.score += 1;
        
        // Update in database
        await this.updateGameInDb(roomId, {
          [`players.${game.currentTurn}.score`]: currentPlayer.score
        });
      }
      
      // Get the current word details
      const wordIndex = (game.currentRound - 1) * game.players.length + game.currentTurn;
      const currentWordDetails = game.roundWords[wordIndex];
      
      // Emit result to all players
      this.io.to(roomId).emit('attempt_result', {
        playerId,
        playerName: currentPlayer.username,
        word: game.currentWord,
        attempt,
        correct: isCorrect,
        timedOut: false,
        definition: currentWordDetails.definition,
        partOfSpeech: currentWordDetails.partOfSpeech
      });
      
      // Move to next turn
      await this.advanceToNextTurn(roomId);
      
      return isCorrect;
    } catch (error) {
      console.error('Error processing attempt:', error);
      throw error;
    }
  }
  
  // End the game
  async endGame(roomId) {
    try {
      const game = this.activeGames[roomId];
      if (!game) {
        throw new Error(`Game with ID ${roomId} not found`);
      }
      
      console.log(`Ending game ${roomId}`);

      // Clear any active turn timer
      if (game.timer) {
        clearInterval(game.timer);
        game.timer = null;
      }

      // Update game status
      game.status = 'completed';
      
      // Find the winner
      let winner = game.players[0];
      for (const player of game.players) {
        if (player.score > winner.score) {
          winner = player;
        }
      }
      
      // Update in database
      await this.updateGameInDb(roomId, {
        status: 'completed'
      });
      
      // Emit game ended event
      this.io.to(roomId).emit('game_ended', {
        game: this.getGameState(roomId),
        winner
      });
      
      // Remove game from memory after a delay
      setTimeout(() => {
        delete this.activeGames[roomId];
      }, 60000); // Keep for 1 minute for stats/review
      
      return true;
    } catch (error) {
      console.error('Error ending game:', error);
      throw error;
    }
  }
  
  // Handle player disconnect
  async handleDisconnect(playerId) {
    if (!playerId) return;
    console.log(`Handling disconnect for player ${playerId}`);
    
    // Find all games this player is in
    for (const roomId in this.activeGames) {
      const game = this.activeGames[roomId];
      
      // Find if player is in this game
      const playerIndex = game.players.findIndex(p => p.id === playerId);
      
      if (playerIndex !== -1) {
        console.log(`Player found in game ${roomId}, handling disconnect`);
        
        // If game hasn't started, just remove the player
        if (game.status === 'waiting') {
          // Remove player
          game.players.splice(playerIndex, 1);
          
          // If no players left, delete the game
          if (game.players.length === 0) {
            if (game.timer) {
              clearInterval(game.timer);
              game.timer = null;
            }
            delete this.activeGames[roomId];
            
            // Delete from database
            await Game.deleteOne({ roomId });
            
            console.log(`Game ${roomId} deleted as no players remain`);
          } else {
            // If host left, assign new host
            if (game.host === playerId) {
              game.host = game.players[0].id;
              console.log(`New host assigned for game ${roomId}: ${game.players[0].username}`);
            }
            
            // Notify remaining players
            this.io.to(roomId).emit('player_left', {
              playerId,
              game: this.getGameState(roomId)
            });
            
            // Update database
            await this.updateGameInDb(roomId, {
              players: game.players.map(p => ({
                sessionId: p.id,
                username: p.username,
                score: p.score
              })),
              host: game.host
            });
          }
        }
        // If it's an active game and it's this player's turn, advance to next player
        else if (game.status === 'playing' && game.currentTurn === playerIndex) {
          console.log(`Active player disconnected from game ${roomId}, advancing turn`);
          await this.handleTimeUp(roomId);
        }
      }
    }
  }
}

module.exports = GameManager;
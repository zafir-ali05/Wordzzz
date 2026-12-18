const crypto = require('crypto');
const Game = require('../models/Game');
const WordService = require('./wordService');

const TURN_DURATION_MS = 30 * 1000;
const VALID_DIFFICULTIES = ['easy', 'medium', 'hard', 'expert', 'mixed'];
const VALID_ROUNDS = [3, 5, 7, 10];

function computeWinner(players) {
  if (!players || players.length === 0) return null;
  let winner = players[0];
  for (const player of players) {
    if (player.score > winner.score) {
      winner = player;
    }
  }
  return {
    id: winner.sessionId,
    username: winner.username,
    score: winner.score,
  };
}

function serializeGame(dbGame) {
  if (!dbGame) return null;
  const game = typeof dbGame.toObject === 'function' ? dbGame.toObject() : dbGame;
  const now = Date.now();
  const timeRemaining =
    game.status === 'playing' && game.turnEndsAt
      ? Math.max(0, Math.ceil((new Date(game.turnEndsAt).getTime() - now) / 1000))
      : 0;

  return {
    roomId: game.roomId,
    status: game.status,
    host: game.host,
    players: (game.players || []).map((p) => ({
      id: p.sessionId,
      username: p.username,
      score: p.score,
    })),
    currentRound: game.currentRound,
    totalRounds: game.totalRounds,
    difficulty: game.difficulty,
    currentTurn: game.currentTurn,
    turnSequence: game.turnSequence || 0,
    timeRemaining,
    currentWord: game.currentWord || '',
    currentDefinition: game.currentDefinition || '',
    currentPartOfSpeech: game.currentPartOfSpeech || '',
    lastAttemptResult: game.lastAttemptResult || null,
    winner: game.winner || null,
  };
}

function buildNextTurnUpdate(game, players, attemptResult) {
  const nextTurn = (game.currentTurn + 1) % players.length;
  const nextRound = nextTurn === 0 ? game.currentRound + 1 : game.currentRound;
  const nextSequence = (game.turnSequence || 0) + 1;

  const wordIndex = (nextRound - 1) * players.length + nextTurn;
  const isFinished =
    nextRound > game.totalRounds || wordIndex >= (game.roundWords || []).length;

  if (isFinished) {
    return {
      players,
      status: 'completed',
      turnSequence: nextSequence,
      turnEndsAt: null,
      lastAttemptResult: attemptResult,
      winner: computeWinner(players),
      lastUpdated: new Date(),
    };
  }

  const nextWord = game.roundWords[wordIndex];
  return {
    players,
    currentTurn: nextTurn,
    currentRound: nextRound,
    turnSequence: nextSequence,
    turnEndsAt: new Date(Date.now() + TURN_DURATION_MS),
    currentWord: nextWord.word,
    currentDefinition: nextWord.definition || 'No definition available',
    currentPartOfSpeech: nextWord.partOfSpeech || 'noun',
    lastAttemptResult: attemptResult,
    lastUpdated: new Date(),
  };
}

class GameManager {
  async createGame(hostId, username, settings = {}) {
    const roomId = crypto.randomBytes(3).toString('hex').toUpperCase();
    const rounds = VALID_ROUNDS.includes(settings.rounds) ? settings.rounds : 5;
    const difficulty = VALID_DIFFICULTIES.includes(settings.difficulty)
      ? settings.difficulty
      : 'mixed';

    const game = new Game({
      roomId,
      host: hostId,
      players: [{ sessionId: hostId, username, score: 0 }],
      status: 'waiting',
      currentRound: 0,
      totalRounds: rounds,
      maxPlayers: settings.maxPlayers || 8,
      difficulty,
      turnSequence: 0,
      lastUpdated: new Date(),
    });

    await game.save();
    return { roomId, game: serializeGame(game) };
  }

  async getGameState(roomId) {
    const normalized = roomId.toUpperCase();
    let game = await Game.findOne({ roomId: normalized });
    if (!game) return null;

    // Lazily advance turn if the current turn's deadline has passed
    if (
      game.status === 'playing' &&
      game.turnEndsAt &&
      Date.now() >= new Date(game.turnEndsAt).getTime()
    ) {
      game = await this.handleTimeUp(game);
    }

    return serializeGame(game);
  }

  async handleTimeUp(game) {
    const currentPlayer = game.players[game.currentTurn];
    if (!currentPlayer) return game;

    const attemptResult = {
      id: game.turnSequence || 1,
      playerId: currentPlayer.sessionId,
      playerName: currentPlayer.username,
      word: game.currentWord,
      attempt: '',
      correct: false,
      timedOut: true,
      definition: game.currentDefinition,
      partOfSpeech: game.currentPartOfSpeech,
    };

    const update = buildNextTurnUpdate(game, game.players, attemptResult);

    // Optimistic lock on turnSequence prevents duplicate turn advancement from concurrent polls
    const updated = await Game.findOneAndUpdate(
      {
        roomId: game.roomId,
        status: 'playing',
        turnSequence: game.turnSequence,
      },
      { $set: update },
      { returnDocument: 'after' }
    );

    if (updated) return updated;
    return (await Game.findOne({ roomId: game.roomId })) || game;
  }

  async joinGame(roomId, sessionId, username) {
    const normalized = roomId.toUpperCase();
    const game = await Game.findOne({ roomId: normalized });
    if (!game) {
      throw new Error(`Game with ID ${normalized} not found`);
    }

    if (game.status !== 'waiting') {
      const existing = game.players.find((p) => p.sessionId === sessionId);
      if (existing) return serializeGame(game);
      throw new Error('This game has already started');
    }

    const existingPlayer = game.players.find((p) => p.sessionId === sessionId);
    if (existingPlayer) {
      return serializeGame(game);
    }

    if (game.players.length >= (game.maxPlayers || 8)) {
      throw new Error('Game is full');
    }

    game.players.push({ sessionId, username, score: 0 });
    game.lastUpdated = new Date();
    await game.save();

    return serializeGame(game);
  }

  async leaveGame(roomId, sessionId) {
    const normalized = roomId.toUpperCase();
    const game = await Game.findOne({ roomId: normalized });
    if (!game) return null;

    const playerIndex = game.players.findIndex((p) => p.sessionId === sessionId);
    if (playerIndex === -1) return serializeGame(game);

    if (game.status === 'waiting') {
      game.players.splice(playerIndex, 1);
      if (game.players.length === 0) {
        await Game.deleteOne({ roomId: normalized });
        return null;
      }
      if (game.host === sessionId) {
        game.host = game.players[0].sessionId;
      }
      game.lastUpdated = new Date();
      await game.save();
      return serializeGame(game);
    }

    if (game.status === 'playing' && game.currentTurn === playerIndex) {
      const updated = await this.handleTimeUp(game);
      return serializeGame(updated);
    }

    return serializeGame(game);
  }

  async updateGameSettings(roomId, sessionId, settings = {}) {
    const normalized = roomId.toUpperCase();
    const game = await Game.findOne({ roomId: normalized });
    if (!game) {
      throw new Error(`Game with ID ${normalized} not found`);
    }
    if (game.host !== sessionId) {
      throw new Error('Only the host can update game settings');
    }
    if (game.status !== 'waiting') {
      throw new Error('Cannot change settings after the game has started');
    }

    if (settings.difficulty && VALID_DIFFICULTIES.includes(settings.difficulty)) {
      game.difficulty = settings.difficulty;
    }
    if (settings.rounds && VALID_ROUNDS.includes(settings.rounds)) {
      game.totalRounds = settings.rounds;
    }

    game.lastUpdated = new Date();
    await game.save();
    return serializeGame(game);
  }

  async startGame(roomId, sessionId, settings = {}) {
    const normalized = roomId.toUpperCase();
    const game = await Game.findOne({ roomId: normalized });
    if (!game) {
      throw new Error(`Game with ID ${normalized} not found`);
    }
    if (game.host !== sessionId) {
      throw new Error('Only the host can start the game');
    }
    if (game.status !== 'waiting') {
      throw new Error('Game has already started');
    }
    if (game.players.length < 2) {
      throw new Error('Need at least 2 players to start a game');
    }

    if (settings.difficulty && VALID_DIFFICULTIES.includes(settings.difficulty)) {
      game.difficulty = settings.difficulty;
    }
    if (settings.rounds && VALID_ROUNDS.includes(settings.rounds)) {
      game.totalRounds = settings.rounds;
    }

    const wordCount = game.totalRounds * game.players.length;
    const gameWords = await WordService.getGameWords(
      wordCount,
      game.difficulty || 'mixed',
      false
    );

    if (!gameWords || gameWords.length === 0) {
      throw new Error('Failed to start game: Could not fetch words');
    }

    const roundWords = gameWords.map((w) => ({
      word: w.word,
      definition: w.definition || 'No definition available',
      partOfSpeech: w.partOfSpeech || 'noun',
    }));

    const firstWord = roundWords[0];
    game.status = 'playing';
    game.currentRound = 1;
    game.currentTurn = 0;
    game.turnSequence = 1;
    game.turnEndsAt = new Date(Date.now() + TURN_DURATION_MS);
    game.roundWords = roundWords;
    game.currentWord = firstWord.word;
    game.currentDefinition = firstWord.definition;
    game.currentPartOfSpeech = firstWord.partOfSpeech;
    game.lastAttemptResult = null;
    game.winner = null;
    game.lastUpdated = new Date();

    await game.save();
    return serializeGame(game);
  }

  async processAttempt(roomId, sessionId, attempt) {
    const normalized = roomId.toUpperCase();
    const game = await Game.findOne({ roomId: normalized });
    if (!game) {
      throw new Error(`Game with ID ${normalized} not found`);
    }
    if (game.status !== 'playing') {
      throw new Error('Game is not in progress');
    }

    const currentPlayer = game.players[game.currentTurn];
    if (!currentPlayer || currentPlayer.sessionId !== sessionId) {
      throw new Error('Not your turn');
    }

    // If deadline already elapsed, treat as timeout
    if (game.turnEndsAt && Date.now() >= new Date(game.turnEndsAt).getTime()) {
      const timedOutGame = await this.handleTimeUp(game);
      return { game: serializeGame(timedOutGame), correct: false };
    }

    const trimmedAttempt = String(attempt || '').trim();
    const isCorrect =
      trimmedAttempt.toLowerCase() === (game.currentWord || '').toLowerCase();

    const updatedPlayers = game.players.map((p, idx) => ({
      sessionId: p.sessionId,
      username: p.username,
      score: idx === game.currentTurn && isCorrect ? p.score + 1 : p.score,
    }));

    const attemptResult = {
      id: game.turnSequence || 1,
      playerId: sessionId,
      playerName: currentPlayer.username,
      word: game.currentWord,
      attempt: trimmedAttempt,
      correct: isCorrect,
      timedOut: false,
      definition: game.currentDefinition,
      partOfSpeech: game.currentPartOfSpeech,
    };

    const update = buildNextTurnUpdate(game, updatedPlayers, attemptResult);

    const updated = await Game.findOneAndUpdate(
      {
        roomId: normalized,
        status: 'playing',
        turnSequence: game.turnSequence,
      },
      { $set: update },
      { returnDocument: 'after' }
    );

    if (!updated) {
      const latest = await Game.findOne({ roomId: normalized });
      return { game: serializeGame(latest), correct: false };
    }

    return { game: serializeGame(updated), correct: isCorrect };
  }

  async endGame(roomId, sessionId) {
    const normalized = roomId.toUpperCase();
    const game = await Game.findOne({ roomId: normalized });
    if (!game) {
      throw new Error(`Game with ID ${normalized} not found`);
    }
    if (game.host !== sessionId) {
      throw new Error('Only the host can end the game');
    }

    game.status = 'completed';
    game.turnEndsAt = null;
    game.winner = computeWinner(game.players);
    game.lastUpdated = new Date();
    await game.save();

    return serializeGame(game);
  }
}

module.exports = GameManager;

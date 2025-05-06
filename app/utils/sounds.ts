// Create a new utility file for game sounds:

class GameSounds {
  private static correctSound: HTMLAudioElement | null = null;
  private static incorrectSound: HTMLAudioElement | null = null;
  private static timerSound: HTMLAudioElement | null = null;
  private static turnSound: HTMLAudioElement | null = null;
  private static victorySound: HTMLAudioElement | null = null;

  static initialize() {
    if (typeof window !== 'undefined') {
      this.correctSound = new Audio('/sounds/correct.mp3');
      this.incorrectSound = new Audio('/sounds/incorrect.mp3');
      this.timerSound = new Audio('/sounds/timer.mp3');
      this.turnSound = new Audio('/sounds/turn.mp3');
      this.victorySound = new Audio('/sounds/victory.mp3');
    }
  }

  static playCorrect() {
    this.correctSound?.play().catch(e => console.error('Error playing sound:', e));
  }

  static playIncorrect() {
    this.incorrectSound?.play().catch(e => console.error('Error playing sound:', e));
  }

  static playTimer() {
    this.timerSound?.play().catch(e => console.error('Error playing sound:', e));
  }

  static playTurn() {
    this.turnSound?.play().catch(e => console.error('Error playing sound:', e));
  }

  static playVictory() {
    this.victorySound?.play().catch(e => console.error('Error playing sound:', e));
  }
}

export default GameSounds;
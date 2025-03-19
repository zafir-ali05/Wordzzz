// utils/speechUtils.js
export const speakWord = (word, options = {}) => {
  if (!word) return false;
  
  // Check if Speech Synthesis is supported
  if (!('speechSynthesis' in window)) {
    console.warn('Text-to-speech not supported in this browser');
    return false;
  }
  
  // Determine if this is an "expert" word (longer than 10 characters)
  const isExpertWord = word.length > 10;
  
  // Create utterance
  const utterance = new SpeechSynthesisUtterance(word);
  
  // Configure speech options
  utterance.lang = options.lang || 'en-US';
  utterance.rate = options.rate || (isExpertWord ? 0.7 : 0.8);  // Even slower for expert words
  utterance.pitch = options.pitch || 1.0;
  utterance.volume = options.volume || 1.0;
  
  // Cancel any current speech
  window.speechSynthesis.cancel();
  
  // Speak the word
  window.speechSynthesis.speak(utterance);
  
  // For expert words, also spell it out after a short delay
  if (isExpertWord && options.spellOut !== false) {
    const delay = word.length * 250 + 800; // Calculate delay based on word length
    setTimeout(() => {
      spellOutWord(word);
    }, delay);
  }
  
  return true;
};

// Add this function to spell out a word letter by letter
export const spellOutWord = (word) => {
  if (!word || !('speechSynthesis' in window)) return false;
  
  // Cancel any current speech
  window.speechSynthesis.cancel();
  
  // First, say "The word is spelled"
  const intro = new SpeechSynthesisUtterance("The word is spelled");
  intro.rate = 1.0;
  window.speechSynthesis.speak(intro);
  
  // Then spell out each letter with pauses
  Array.from(word).forEach((letter, index) => {
    const utterance = new SpeechSynthesisUtterance(letter);
    utterance.rate = 0.9;
    // Add a slight pause between letters
    utterance.pitch = 1.1;
    window.speechSynthesis.speak(utterance);
  });
  
  return true;
};

// Get available voices
export const getAvailableVoices = () => {
  return new Promise((resolve) => {
    let voices = window.speechSynthesis.getVoices();
    
    if (voices.length > 0) {
      resolve(voices);
    } else {
      // Voice list might not be loaded yet, wait for it
      window.speechSynthesis.onvoiceschanged = () => {
        voices = window.speechSynthesis.getVoices();
        resolve(voices);
      };
    }
  });
};
'use client';

import { useState, useEffect } from 'react';
import { speakWord } from '../utils/speechUtils';

interface WordDisplayProps {
  word: string;
  partOfSpeech?: string;
  definition?: string;
  isActivePlayer?: boolean; // New prop to indicate if this is the active player
}

export default function WordDisplay({ word, partOfSpeech, definition, isActivePlayer = false }: WordDisplayProps) {
  const [visible, setVisible] = useState(false);
  
  useEffect(() => {
    if (word) {
      setVisible(false);
      const timer = setTimeout(() => setVisible(true), 300);
      return () => clearTimeout(timer);
    }
  }, [word]);
  
  const handlePronounce = () => {
    if (word) {
      speakWord(word);
    }
  };
  
  if (!word) {
    return <p className="text-gray-500">Waiting for word...</p>;
  }
  
  return (
    <div className="mb-8 text-center">
      <div className={`transition-opacity duration-500 ${visible ? 'opacity-100' : 'opacity-0'}`}>
        {isActivePlayer ? (
          // For active player: hide the word, show only clues and add part of speech + definition
          <div>
            <h2 className="text-3xl font-bold">✱✱✱✱✱✱</h2>
            <p className="text-lg text-blue-600 mb-2">It's your turn to spell!</p>
            
            {/* Now showing part of speech for active player */}
            {partOfSpeech && (
              <p className="text-gray-500 italic mb-1">{partOfSpeech}</p>
            )}
            
            {/* Now showing definition for active player */}
            {definition && (
              <p className="text-gray-700 mb-3">{definition}</p>
            )}
            
            <button 
              onClick={handlePronounce}
              className="mt-2 px-4 py-2 bg-blue-100 hover:bg-blue-200 rounded-lg text-blue-700 transition inline-flex items-center"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071a1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414z" clipRule="evenodd" />
              </svg>
              Listen to Word
            </button>
          </div>
        ) : (
          // For non-active players: show the word and definition
          <>
            <div className="flex items-center justify-center mb-2">
              <h2 className="text-3xl font-bold">{word}</h2>
              <button 
                onClick={handlePronounce}
                className="ml-3 p-2 bg-blue-50 hover:bg-blue-100 rounded-full text-blue-600 transition"
                title="Hear pronunciation"
                aria-label="Pronounce word"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M9.383 3.076A1 1 0 0110 4v12a1 1 0 01-1.707.707L4.586 13H2a1 1 0 01-1-1V8a1 1 0 011-1h2.586l3.707-3.707a1 1 0 011.09-.217zM14.657 2.929a1 1 0 011.414 0A9.972 9.972 0 0119 10a9.972 9.972 0 01-2.929 7.071 1 1 0 01-1.414-1.414A7.971 7.971 0 0017 10c0-2.21-.894-4.208-2.343-5.657a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
              </button>
            </div>
            {partOfSpeech && (
              <p className="text-gray-500 italic mb-1">{partOfSpeech}</p>
            )}
            {definition && (
              <p className="text-gray-700">{definition}</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
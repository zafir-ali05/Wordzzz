'use client';

import React from 'react';
import { speakWord } from '../utils/speechUtils';

interface WordDisplayProps {
  word: string;
  partOfSpeech: string;
  definition: string;
  isActivePlayer: boolean;
}

const WordDisplay: React.FC<WordDisplayProps> = ({ word, partOfSpeech, definition, isActivePlayer }) => {
  // If no word, show placeholder
  if (!word) {
    return (
      <div className="mb-8 skribbl-message skribbl-message-info text-center">
        <p className="text-xl text-black">Waiting for the next word...</p>
      </div>
    );
  }

  // For the active player (the speller), hide the actual word but show other info
  if (isActivePlayer) {
    return (
      <div className="mb-8 skribbl-card" style={{ border: '3px dashed #000' }}>
        <div className="text-center">
          <h3 className="text-xl font-bold mb-2 text-black">Your Word</h3>
          <p className="mb-4 text-black">Listen carefully to spell this word correctly!</p>
          
          {partOfSpeech && (
            <div className="mb-2 text-black">
              <span className="font-semibold">Part of Speech:</span> {partOfSpeech}
            </div>
          )}
          
          {definition && (
            <div className="text-black">
              <span className="font-semibold">Definition:</span> {definition}
            </div>
          )}
          
          <button
            onClick={() => speakWord(word)}
            className="mt-4 skribbl-button"
          >
            Hear the Word Again
          </button>
        </div>
      </div>
    );
  }

  // For non-active players (the viewers), show the full word and info
  return (
    <div className="mb-8 skribbl-card">
      <div className="text-center">
        <h3 className="text-xl font-bold mb-2 text-black">Current Word</h3>
        <p className="text-2xl font-bold mb-4 border-2 border-black py-2 bg-yellow-100 text-black">{word}</p>
        
        {partOfSpeech && (
          <div className="mb-2 text-black">
            <span className="font-semibold">Part of Speech:</span> {partOfSpeech}
          </div>
        )}
        
        {definition && (
          <div className="text-black">
            <span className="font-semibold">Definition:</span> {definition}
          </div>
        )}
        
        <button
          onClick={() => speakWord(word)}
          className="mt-4 skribbl-button skribbl-button-light"
          style={{ padding: '0.5rem 1rem', fontSize: '0.9rem' }}
        >
          Pronounce Word
        </button>
      </div>
    </div>
  );
};

export default WordDisplay;
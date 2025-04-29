'use client';

import React from 'react';

interface DifficultySelectorProps {
  onSelect: (difficulty: string) => void;
  selectedDifficulty: string;
}

const DifficultySelector: React.FC<DifficultySelectorProps> = ({
  onSelect,
  selectedDifficulty
}) => {
  const difficulties = [
    { id: 'easy', name: 'Easy', color: '#4cd137' },
    { id: 'medium', name: 'Medium', color: '#ffcf4d' },
    { id: 'hard', name: 'Hard', color: '#ff3f34' },
    { id: 'mixed', name: 'Mixed', color: '#5f4dee' }
  ];

  return (
    <div className="mb-4">
      <label className="block text-sm font-medium mb-2">Word Difficulty:</label>
      <div className="grid grid-cols-2 gap-2">
        {difficulties.map((difficulty) => (
          <button
            key={difficulty.id}
            type="button"
            className={`py-2 px-3 rounded border-2 border-black ${
              selectedDifficulty === difficulty.id
                ? 'ring-2 ring-black font-bold'
                : 'opacity-70'
            }`}
            style={{ 
              backgroundColor: difficulty.color,
              boxShadow: selectedDifficulty === difficulty.id ? '0 2px 0 0 rgba(0, 0, 0, 0.2)' : 'none'
            }}
            onClick={() => onSelect(difficulty.id)}
          >
            {difficulty.name}
          </button>
        ))}
      </div>
    </div>
  );
};

export default DifficultySelector;
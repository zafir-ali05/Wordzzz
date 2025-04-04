'use client';

import { useState } from 'react';

interface DifficultySelectorProps {
  onSelect: (difficulty: string) => void;
  selectedDifficulty: string;
}

export default function DifficultySelector({ onSelect, selectedDifficulty }: DifficultySelectorProps) {
  const difficulties = [
    { value: 'mixed', label: 'Mixed (All Difficulties)', description: 'Words from all difficulty levels' },
    { value: 'easy', label: 'Easy', description: 'Simple everyday words' },
    { value: 'medium', label: 'Medium', description: 'Moderately challenging words' },
    { value: 'hard', label: 'Hard', description: 'Difficult words for advanced spellers' },
    { value: 'expert', label: 'Expert', description: 'Extremely challenging words for spelling experts' }
  ];

  return (
    <div className="mb-6">
      <h3 className="text-lg text-gray-950 font-semibold mb-2">Word Difficulty</h3>
      <div className="grid grid-cols-1 gap-2">
        {difficulties.map((difficulty) => (
          <button
            key={difficulty.value}
            onClick={() => onSelect(difficulty.value)}
            className={`p-3 rounded-lg text-left transition ${
              selectedDifficulty === difficulty.value
                ? 'bg-blue-100 border border-blue-300'
                : 'bg-gray-50 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <div className="font-medium text-gray-950">{difficulty.label}</div>
            <div className="text-sm text-gray-600">{difficulty.description}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
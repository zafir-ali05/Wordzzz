'use client';

import { useState } from 'react';

interface RoundSelectorProps {
  onSelect: (rounds: number) => void;
  selectedRounds: number;
}

export default function RoundSelector({ onSelect, selectedRounds }: RoundSelectorProps) {
  const roundOptions = [
    { value: 5, label: '5 Rounds', description: 'Quick game (about 15 minutes)' },
    { value: 8, label: '8 Rounds', description: 'Standard game (about 25 minutes)' },
    { value: 10, label: '10 Rounds', description: 'Long game (about 30 minutes)' }
  ];

  return (
    <div className="mb-6">
      <h3 className="text-lg text-gray-950 font-semibold mb-2">Number of Rounds</h3>
      <div className="grid grid-cols-1 gap-2">
        {roundOptions.map((option) => (
          <button
            key={option.value}
            onClick={() => onSelect(option.value)}
            className={`p-3 rounded-lg text-left transition ${
              selectedRounds === option.value
                ? 'bg-blue-100 border border-blue-300'
                : 'bg-gray-50 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <div className="font-medium text-gray-950">{option.label}</div>
            <div className="text-sm text-gray-600">{option.description}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
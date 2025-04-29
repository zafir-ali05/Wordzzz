'use client';

import React from 'react';

interface RoundSelectorProps {
  onSelect: (rounds: number) => void;
  selectedRounds: number;
}

const RoundSelector: React.FC<RoundSelectorProps> = ({
  onSelect,
  selectedRounds
}) => {
  const roundOptions = [3, 5, 7, 10];

  return (
    <div>
      <label className="block text-sm font-medium mb-2">Number of Rounds:</label>
      <div className="grid grid-cols-4 gap-1">
        {roundOptions.map((rounds) => (
          <button
            key={rounds}
            type="button"
            className={`py-2 px-1 font-bold border-2 border-black ${
              selectedRounds === rounds
                ? 'bg-blue-500 text-white ring-2 ring-black'
                : 'bg-gray-100 hover:bg-gray-200'
            }`}
            style={{ 
              boxShadow: selectedRounds === rounds ? '0 2px 0 0 rgba(0, 0, 0, 0.2)' : 'none'
            }}
            onClick={() => onSelect(rounds)}
          >
            {rounds}
          </button>
        ))}
      </div>
    </div>
  );
};

export default RoundSelector;
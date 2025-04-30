import React from 'react';

interface GameTitleProps {
  className?: string;
}

const GameTitle: React.FC<GameTitleProps> = ({ className = '' }) => {
  return (
    <div className={`game-title-container ${className}`}>
      <h1 className="game-title">
        <span className="title-word">Wordz</span>
        <span className="title-separator">-</span>
        <span className="title-subtitle">Spelling Bee Game</span>
      </h1>
    </div>
  );
};

export default GameTitle;

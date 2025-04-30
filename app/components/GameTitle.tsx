import React from 'react';

interface GameTitleProps {
  className?: string;
}

const GameTitle: React.FC<GameTitleProps> = ({ className = '' }) => {
  return (
    <div className={`game-title-container ${className}`}>
      <h1 className="game-title">
        <span className="title-word">wordzzz</span>
      </h1>
    </div>
  );
};

export default GameTitle;

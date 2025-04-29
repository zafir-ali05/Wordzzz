'use client';

import React from 'react';

interface TimerProps {
  timeRemaining: number;
  maxTime: number;
}

export default function Timer({ timeRemaining, maxTime }: TimerProps) {
  // Calculate percentage of time remaining
  const percentage = Math.max(0, (timeRemaining / maxTime) * 100);
  
  // Get color based on time remaining
  const getColor = () => {
    if (percentage > 66) return '#4cd137'; // Green
    if (percentage > 33) return '#ffcf4d'; // Yellow
    return '#ff3f34'; // Red
  };
  
  return (
    <div className="mb-6">
      <div className="skribbl-timer-bar">
        <div 
          className="skribbl-timer-progress" 
          style={{ 
            width: `${percentage}%`,
            backgroundColor: getColor()
          }}
        ></div>
      </div>
      <div className="text-center font-bold text-black">
        {timeRemaining} seconds
      </div>
    </div>
  );
}
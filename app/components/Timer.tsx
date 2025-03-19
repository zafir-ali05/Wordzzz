'use client';

import { useState, useEffect } from 'react';

interface TimerProps {
  timeRemaining: number;
  maxTime: number;
}

export default function Timer({ timeRemaining, maxTime = 30 }: TimerProps) {
  const [color, setColor] = useState('bg-green-500');
  
  useEffect(() => {
    if (timeRemaining > maxTime * 0.66) {
      setColor('bg-green-500');
    } else if (timeRemaining > maxTime * 0.33) {
      setColor('bg-yellow-500');
    } else {
      setColor('bg-red-500');
    }
  }, [timeRemaining, maxTime]);
  
  const percentage = Math.max(0, Math.min(100, (timeRemaining / maxTime) * 100));
  
  return (
    <div className="mb-6">
      <div className="w-full bg-gray-200 rounded-full h-2.5">
        <div 
          className={`h-2.5 rounded-full ${color} transition-all duration-1000 ease-linear`} 
          style={{ width: `${percentage}%` }}
        ></div>
      </div>
      <p className="text-center mt-1 text-sm text-gray-600">
        {timeRemaining > 0 ? `${timeRemaining}s remaining` : 'Time\'s up!'}
      </p>
    </div>
  );
}
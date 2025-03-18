import { useEffect, useState } from 'react';
import io, { Socket } from 'socket.io-client';

export default function GameRoom() {
  const [socket, setSocket] = useState<Socket | null>(null);
  
  useEffect(() => {
    // Connect to the socket server
    const newSocket = io('http://localhost:4000');
    setSocket(newSocket);
    
    // Clean up on component unmount
    return () => {
      newSocket.disconnect();
    };
  }, []);
  
  const joinGame = () => {
    if (socket) {
      socket.emit('join_game', { username: 'Player1', roomId: 'GAME123' });
    }
  };
  
  return (
    <div>
      <button onClick={joinGame}>Join Game</button>
    </div>
  );
}
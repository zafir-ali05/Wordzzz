# 🎮 Wordz: Multiplayer Spelling Bee Game

A real-time multiplayer spelling bee game where players take turns spelling words correctly to earn points! Challenge your friends and improve your spelling skills in this fun, educational web application.

## ✨ Features

- 🎲 Create or join game lobbies with custom room codes
- 👥 Real-time multiplayer with Socket.io
- 🔊 Text-to-speech pronunciation of words
- ⏱️ Timed rounds for quick-paced gameplay
- 📊 Live scoring and player rankings
- 📱 Responsive design for desktop and mobile
- 📚 Dictionary definitions for educational value

## 🚀 Getting Started

### Prerequisites

- Node.js (v14 or newer)
- MongoDB database
- npm or yarn package manager

### Installation

1. Clone the repository
   ```bash
   git clone https://github.com/yourusername/wordz-spelling-bee.git
   cd wordz-spelling-bee
   ```

2. Install dependencies for both client and server
   ```bash
   # Server dependencies
   cd server
   npm install

   # Client dependencies
   cd ../client
   npm install
   ```

3. Set up environment variables
   - Create a `.env` file in the server directory
   - Add your MongoDB connection string and other configs

4. Start the development servers
   ```bash
   # Start the server
   cd server
   npm run dev

   # In another terminal, start the client
   cd client
   npm run dev
   ```

5. Open your browser and navigate to `http://localhost:3000`

## 🎮 How to Play

1. Enter your username to join the game
2. Create a new game room or join an existing one with a room code
3. Wait for at least one other player to join
4. The host starts the game when ready
5. Each player takes turns spelling words pronounced by the app
6. Earn a point for each correctly spelled word
7. The player with the most points at the end wins!

## 🛠️ Technologies Used

- **Frontend**: Next.js, React, TypeScript, Tailwind CSS
- **Backend**: Node.js, Express
- **Real-time Communication**: Socket.io
- **Database**: MongoDB
- **Speech Synthesis**: Web Speech API

## 📝 Future Enhancements

- 🏆 Persistent leaderboards
- 👤 User accounts and statistics
- 🎭 Different game modes (timed mode, challenge mode, etc.)
- 🔍 Custom word lists and difficulty settings
- 🎨 Advanced UI themes and animations


Made with ❤️ by Zafir and Ian

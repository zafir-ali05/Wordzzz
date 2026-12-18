# 🎮 Wordz: Multiplayer Spelling Bee Game

A real-time multiplayer spelling bee game where players take turns spelling words correctly to earn points! Challenge your friends and improve your spelling skills in this fun, educational web application.

## ✨ Features

- 🎲 Create or join game lobbies with custom room codes
- 👥 Real-time multiplayer lobbies and live turns
- 🔊 Text-to-speech pronunciation of words
- ⏱️ Timed rounds for quick-paced gameplay
- 📊 Live scoring and player rankings
- 📱 Responsive design for desktop and mobile
- 📚 Dictionary definitions for educational value

## 🚀 Getting Started

### Prerequisites

- Node.js (v20 or newer)
- MongoDB database
- npm

### Installation

1. Clone the repository
   ```bash
   git clone <your-repo-url>
   cd Wordzzz
   ```

2. Install dependencies for both client and server
   ```bash
   # Frontend dependencies (repo root)
   npm install

   # Server dependencies
   cd wordz-server
   npm install
   ```

3. Set up environment variables
   - Create a `.env` file in `wordz-server/` with:
     ```env
     MONGO_URI=your_mongodb_connection_string
     CLIENT_URL=http://localhost:3000
     PORT=4000
     ```
   - Create a `.env.local` file in the repo root with:
     ```env
     NEXT_PUBLIC_SERVER_URL=http://localhost:4000
     ```

4. Seed the word database (first time only)
   ```bash
   cd wordz-server
   npm run seed-words
   ```

5. Start the development servers
   ```bash
   # Option A: Run both services together via Vercel CLI (recommended)
   vercel dev

   # Option B: Run services separately
   # Terminal 1: backend
   cd wordz-server && npm run dev

   # Terminal 2: frontend (from repo root)
   npm run dev
   ```

6. Deploying to Vercel
   - Connect this repository to Vercel (multi-service configuration is defined in `vercel.json`).
   - Add `MONGO_URI` in your Vercel Project Environment Variables.
   - No `NEXT_PUBLIC_SERVER_URL` is needed on Vercel since `/api/*` is routed to `wordz-server` on the same domain.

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
- **Database**: MongoDB (Mongoose)
- **Speech Synthesis**: Web Speech API

## 📝 Future Enhancements

- 🏆 Persistent leaderboards
- 👤 User accounts and statistics
- 🎭 Different game modes (timed mode, challenge mode, etc.)
- 🔍 Custom word lists and difficulty settings
- 🎨 Advanced UI themes and animations


Made with ❤️ by Zafir and Ian

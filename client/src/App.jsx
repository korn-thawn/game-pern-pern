import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SocketProvider } from "./context/SocketContext";
import { GameProvider } from "./context/GameContext";
import Navbar from "./components/Navbar";
import GameSelect from "./pages/GameSelect";
import Settings from "./pages/Settings";
import Lobby from "./pages/Lobby";
import Game from "./pages/Game";
import DoraemonLobby from "./pages/DoraemonLobby";
import DoraemonGame from "./pages/DoraemonGame";
import "./App.css";

export default function App() {
  return (
    <SocketProvider>
      <GameProvider>
        <BrowserRouter>
          <Navbar />
          <main>
            <Routes>
              <Route path="/" element={<GameSelect />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/lobby/doraemon" element={<DoraemonLobby />} />
              <Route path="/game/doraemon" element={<DoraemonGame />} />
              <Route path="/lobby/:gameId" element={<Lobby />} />
              <Route path="/game/:gameId" element={<Game />} />
            </Routes>
          </main>
        </BrowserRouter>
      </GameProvider>
    </SocketProvider>
  );
}

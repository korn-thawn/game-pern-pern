import { createContext, useContext, useState } from "react";

const GameContext = createContext(null);

const SESSION_KEY = "werewolf_session";
export function saveSession(data) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ ...data, savedAt: Date.now() }));
}
export function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
}
export function clearSession() { localStorage.removeItem(SESSION_KEY); }

export function GameProvider({ children }) {
  const [playerName, setPlayerName] = useState("");
  const [room, setRoom] = useState(null);
  const [myRole, setMyRole] = useState(null);
  const [witchPotions, setWitchPotions] = useState(null);
  const [settings, setSettings] = useState({
    soundEnabled: true,
    dayDuration: 120,
    voteDuration: 60,
    turnDuration: 25,
  });

  return (
    <GameContext.Provider value={{
      playerName, setPlayerName,
      room, setRoom,
      myRole, setMyRole,
      witchPotions, setWitchPotions,
      settings, setSettings,
    }}>
      {children}
    </GameContext.Provider>
  );
}

export const useGame = () => useContext(GameContext);

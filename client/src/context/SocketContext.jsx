import { createContext, useContext, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { loadSession, clearSession } from "./GameContext";

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [rejoining, setRejoining] = useState(false);
  const [rejoinResult, setRejoinResult] = useState(null);

  useEffect(() => {
    const socketUrl = import.meta.env.DEV ? "http://localhost:3000" : undefined;
    const socket = io(socketUrl, { autoConnect: true });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      const session = loadSession();
      if (session) {
        setRejoining(true);
        socket.emit("rejoin_room", { roomCode: session.roomCode, playerName: session.playerName }, (res) => {
          setRejoining(false);
          if (res?.error) {
            clearSession();
            setRejoinResult({ success: false });
          } else {
            setRejoinResult({ success: true, data: res, session });
          }
        });
      }
    });

    socket.on("disconnect", () => setConnected(false));
    return () => socket.disconnect();
  }, []);

  function clearRejoinResult() { setRejoinResult(null); }

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected, rejoining, rejoinResult, clearRejoinResult }}>
      {children}
    </SocketContext.Provider>
  );
}

export const useSocket = () => useContext(SocketContext);

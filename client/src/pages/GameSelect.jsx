import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { clearSession } from "../context/GameContext";

const GAMES = [
  {
    id: "werewolf",
    name: "Werewolf",
    desc: "หาหมาป่าให้เจอก่อนที่หมาป่าจะกินชาวบ้านหมด",
    players: "6–12 คน",
    icon: "🐺",
    available: true,
  },
  {
    id: "doraemon",
    name: "โดเรม่อน",
    desc: "ไพ่ 52 ใบ กติกาสนุกๆ",
    players: "2+ คน",
    icon: "🃏",
    available: true,
  },
  {
    id: "uno",
    name: "UNO",
    desc: "เร็วๆ นี้",
    players: "2–10 คน",
    icon: "🎴",
    available: false,
  },
  {
    id: "codenames",
    name: "Codenames",
    desc: "เร็วๆ นี้",
    players: "4–8 คน",
    icon: "🕵️",
    available: false,
  },
];

export default function GameSelect() {
  const navigate = useNavigate();
  useEffect(() => { clearSession(); }, []);

  return (
    <div className="page game-select">
      <h1>เลือกเกม</h1>
      <div className="game-grid">
        {GAMES.map((g) => (
          <div
            key={g.id}
            className={`game-card ${g.available ? "available" : "locked"}`}
            onClick={() => g.available && navigate(`/lobby/${g.id}`)}
          >
            <span className="game-icon">{g.icon}</span>
            <h2>{g.name}</h2>
            <p>{g.desc}</p>
            <small>{g.players}</small>
            {!g.available && <div className="soon-badge">เร็วๆ นี้</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

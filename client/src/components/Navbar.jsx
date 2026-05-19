import { Link, useLocation } from "react-router-dom";
import { useSocket } from "../context/SocketContext";

export default function Navbar() {
  const { connected } = useSocket();
  const location = useLocation();

  const links = [
    { to: "/", label: "เลือกเกม" },
    { to: "/settings", label: "ตั้งค่า" },
  ];

  return (
    <nav className="navbar">
      <span className="navbar-brand">🎲 Board Game</span>
      <div className="navbar-links">
        {links.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className={location.pathname === l.to ? "active" : ""}
          >
            {l.label}
          </Link>
        ))}
      </div>
      <span className={`conn-dot ${connected ? "on" : "off"}`} title={connected ? "Connected" : "Disconnected"} />
    </nav>
  );
}

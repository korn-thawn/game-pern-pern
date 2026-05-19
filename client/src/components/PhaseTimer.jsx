import { useState, useEffect, useRef } from "react";

export default function PhaseTimer({ duration, onExpire }) {
  const [remaining, setRemaining] = useState(duration);
  const intervalRef = useRef(null);

  useEffect(() => {
    setRemaining(duration);
    clearInterval(intervalRef.current);
    if (!duration || duration <= 0) return;

    intervalRef.current = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(intervalRef.current);
          onExpire?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(intervalRef.current);
  }, [duration]);

  if (!duration) return null;

  const r = 40;
  const circ = 2 * Math.PI * r;
  const progress = Math.max(0, remaining / duration);
  const offset = circ * (1 - progress);
  const urgent = remaining <= 10;
  const color = urgent ? "#ef4444" : remaining <= duration * 0.4 ? "#f59e0b" : "#7c6af7";

  return (
    <div className={`phase-timer${urgent ? " urgent" : ""}`}>
      <svg viewBox="0 0 100 100" width="90" height="90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#1a1d27" strokeWidth="10" />
        <circle
          cx="50" cy="50" r={r}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 50 50)"
          style={{ transition: "stroke-dashoffset 1s linear, stroke 0.5s" }}
        />
        <text x="50" y="54" textAnchor="middle" fill="white" fontSize="24" fontWeight="bold" fontFamily="sans-serif">
          {remaining}
        </text>
      </svg>
    </div>
  );
}

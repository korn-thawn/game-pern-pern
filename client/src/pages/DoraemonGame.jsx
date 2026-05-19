import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useSocket } from "../context/SocketContext";

export default function DoraemonGame() {
  const navigate = useNavigate();
  const location = useLocation();
  const { socket } = useSocket();

  const [roomData, setRoomData] = useState(location.state?.room || null);
  const [kModal, setKModal] = useState(null);
  const [kInput, setKInput] = useState("");
  const [kReveal, setKReveal] = useState(null);
  const [gameLog, setGameLog] = useState([]);
  const [gameOver, setGameOver] = useState(false);
  const logRef = useRef(null);

  const addLog = (msg) => {
    const time = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setGameLog(prev => [...prev.slice(-99), { msg, time }]);
  };

  useEffect(() => {
    if (!socket) return;

    // Request room state on mount (fallback for page refresh)
    if (!location.state?.room) {
      socket.emit("doraemon_request_state", {}, (res) => {
        if (res?.error) { localStorage.removeItem("doraemon_session"); navigate("/lobby/doraemon"); }
        else setRoomData(res.room);
      });
    }

    const onRoomUpdated = (room) => setRoomData(room);

    const onCardDrawn = ({ card, rule, effect, targets, silencedPlayer, room }) => {
      setRoomData(room);
      setKReveal(null);
      const drawerName = room.players[room.activePlayerIdx]?.name || "?";
      addLog(`🃏 ${drawerName}: ${card.value}${card.suit} — ${rule.text}`);
      if (["drink", "left_drink", "right_drink"].includes(effect)) {
        targets?.forEach(t => addLog(`🍺 ${t.name} ต้องดื่ม ${t.amount || 1} อึก`));
      }
      if (effect === "redirect") addLog(`↩ ${drawerName} ได้รับ Redirect token`);
      if (silencedPlayer) addLog(`🤐 ${silencedPlayer.name} ถูกห้ามพูดกับ ${drawerName}`);
    };

    const onBuddySet = ({ p1Name, p2Name, room }) => {
      setRoomData(room);
      addLog(`💑 ${p1Name} จับบัดดี้กับ ${p2Name}`);
    };

    const onKPrompt = ({ kNumber, prompt }) => {
      setKModal({ kNumber, prompt });
      setKInput("");
    };

    const onKRevealed = ({ what, where, how, challengerName, room }) => {
      setRoomData(room);
      setKReveal({ what, where, how, challengerName });
      setKModal(null);
      addLog(`👑 K4! ${challengerName} ต้อง: "${what}" ที่ "${where}" โดย "${how}"`);
    };

    const onDrinkUpdated = ({ targets, room }) => {
      setRoomData(room);
    };

    const onDrinkResolved = ({ targets, room }) => {
      setRoomData(room);
      targets?.forEach(t => addLog(`🍺 ${t.name} ดื่ม ${t.amount || 1} อึก`));
    };

    const onTurnChanged = ({ room }) => {
      setRoomData(room);
      setKReveal(null);
    };

    const onGameEnded = ({ room }) => {
      setRoomData(room);
      setGameOver(true);
      localStorage.removeItem("doraemon_session");
      addLog("🎉 เกมจบแล้ว! ไพ่หมดแล้ว");
    };

    socket.on("doraemon_room_updated", onRoomUpdated);
    socket.on("doraemon_card_drawn", onCardDrawn);
    socket.on("doraemon_buddy_set", onBuddySet);
    socket.on("doraemon_k_prompt", onKPrompt);
    socket.on("doraemon_k_revealed", onKRevealed);
    socket.on("doraemon_drink_updated", onDrinkUpdated);
    socket.on("doraemon_drink_resolved", onDrinkResolved);
    socket.on("doraemon_turn_changed", onTurnChanged);
    socket.on("doraemon_game_ended", onGameEnded);

    return () => {
      socket.off("doraemon_room_updated", onRoomUpdated);
      socket.off("doraemon_card_drawn", onCardDrawn);
      socket.off("doraemon_buddy_set", onBuddySet);
      socket.off("doraemon_k_prompt", onKPrompt);
      socket.off("doraemon_k_revealed", onKRevealed);
      socket.off("doraemon_drink_updated", onDrinkUpdated);
      socket.off("doraemon_drink_resolved", onDrinkResolved);
      socket.off("doraemon_turn_changed", onTurnChanged);
      socket.off("doraemon_game_ended", onGameEnded);
    };
  }, [socket]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [gameLog]);

  if (!roomData) return <div className="page"><p style={{ color: "var(--muted)" }}>กำลังโหลด...</p></div>;

  const myId = socket?.id;
  const isHost = roomData.host === myId;
  const activePlayer = roomData.players[roomData.activePlayerIdx];
  const isMyTurn = activePlayer?.id === myId;
  const card = roomData.currentCard;
  const rule = card ? roomData.settings.rules[card.value] : null;
  const effect = rule?.effect || null;
  const pendingType = roomData.pendingEffect?.type || null;
  const gameType = roomData.pendingEffect?.gameType || null;
  const drinkTargets = roomData.pendingEffect?.drinkTargets || [];
  const isRedSuit = card && ["♥", "♦"].includes(card.suit);
  const myPlayer = roomData.players.find(p => p.id === myId);
  const myRedirectCount = myPlayer?.redirectCount || 0;
  const amInDrinkTargets = drinkTargets.some(t => t.id === myId);

  const showDraw = isMyTurn && !card && !pendingType;
  const showNextTurn = (isMyTurn || isHost) && card && (pendingType === null || pendingType === "drink");
  const showBuddyPicker = isMyTurn && pendingType === "pick_buddy";
  const showLoserSelector = isHost && pendingType === "select_loser";

  // Deduplicated buddy pairs for display
  const buddyPairs = [];
  const seenBuddy = new Set();
  for (const [id1, id2] of Object.entries(roomData.buddies)) {
    const key = [id1, id2].sort().join("|");
    if (!seenBuddy.has(key)) {
      seenBuddy.add(key);
      buddyPairs.push([id1, id2]);
    }
  }

  function drawCard() {
    socket.emit("doraemon_draw", {}, (res) => {
      if (res?.error) addLog("⚠️ " + res.error);
    });
  }

  function pickBuddy(buddyId) {
    socket.emit("doraemon_pick_buddy", { buddyId }, (res) => {
      if (res?.error) addLog("⚠️ " + res.error);
    });
  }

  function selectLoser(loserId) {
    socket.emit("doraemon_select_loser", { loserId }, (res) => {
      if (res?.error) addLog("⚠️ " + res.error);
    });
  }

  function reportViolation(violatorId) {
    socket.emit("doraemon_silence_violated", { violatorId }, (res) => {
      if (res?.error) addLog("⚠️ " + res.error);
    });
  }

  function useRedirect(targetId) {
    socket.emit("doraemon_use_redirect", { targetId }, (res) => {
      if (res?.error) addLog("⚠️ " + res.error);
    });
  }

  function submitKWrite() {
    if (!kInput.trim()) return;
    socket.emit("doraemon_k_write", { text: kInput.trim() }, (res) => {
      if (res?.error) return addLog("⚠️ " + res.error);
      setKModal(null);
      setKInput("");
    });
  }

  function nextTurn() {
    socket.emit("doraemon_next_turn", {}, (res) => {
      if (res?.error) addLog("⚠️ " + res.error);
    });
  }

  if (gameOver) {
    return (
      <div className="page game-over">
        <div style={{ fontSize: "3rem", marginBottom: "1rem", textAlign: "center" }}>🃏</div>
        <h1 className="game-over-title">จบเกมแล้ว!</h1>
        <p className="game-over-sub">ไพ่ {roomData.totalCards} ใบหมดแล้ว ขอบคุณที่เล่น</p>
        <button className="btn-primary" style={{ margin: "0 auto", display: "block" }} onClick={() => navigate("/")}>
          กลับหน้าหลัก
        </button>
      </div>
    );
  }

  return (
    <div className="page">
      {/* Deck progress */}
      <div className="dora-header">
        <div className="dora-progress-bar">
          <div className="dora-progress-fill" style={{ width: `${(roomData.drawnCount / roomData.totalCards) * 100}%` }} />
        </div>
        <span className="dora-progress-label">{roomData.drawnCount} / {roomData.totalCards} ใบ</span>
        <span className="dora-k-count">K: {roomData.kProgress.count}/4</span>
      </div>

      {/* Turn indicator */}
      <div className="dora-turn-info">
        {isMyTurn
          ? <span className="dora-turn-active">ตาของคุณ!</span>
          : <span className="dora-turn-waiting">ตา: <strong>{activePlayer?.name}</strong></span>
        }
      </div>

      {/* Draw button */}
      {showDraw && (
        <button className="btn-primary dora-draw-btn" onClick={drawCard}>จั่วไพ่</button>
      )}

      {/* Current card */}
      {card && rule && (
        <div className="dora-card-area">
          <div className={`dora-card ${isRedSuit ? "red" : "black"}`}>
            <span className="dora-card-corner top">{card.value}</span>
            <span className="dora-card-suit-big">{card.suit}</span>
            <span className="dora-card-corner bot">{card.value}</span>
          </div>
          <div className="dora-card-info">
            <p className="dora-rule-text">{rule.text}</p>
            {kReveal && (
              <div className="dora-k-reveal">
                <p className="dora-k-reveal-title">👑 ภารกิจสำหรับ {kReveal.challengerName}</p>
                <div className="dora-k-parts">
                  <span><strong>ทำ:</strong> {kReveal.what}</span>
                  <span><strong>ที่:</strong> {kReveal.where}</span>
                  <span><strong>โดย:</strong> {kReveal.how}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drink targets */}
      {drinkTargets.length > 0 && (
        <div className="dora-drink-targets">
          <h4>🍺 ต้องดื่ม</h4>
          {drinkTargets.map(t => (
            <div key={t.id} className="dora-drink-row">
              <span className="dora-drink-name">{t.name}{t.id === myId ? " (คุณ)" : ""}</span>
              <span className="dora-drink-amount">×{t.amount || 1} อึก</span>
            </div>
          ))}
        </div>
      )}

      {/* Redirect picker */}
      {amInDrinkTargets && myRedirectCount > 0 && pendingType === "drink" && (
        <div className="dora-action-panel">
          <p className="action-prompt">↩ มี {myRedirectCount} Redirect — โอนให้ใคร?</p>
          <div className="dora-btn-grid">
            {roomData.players.filter(p => p.id !== myId).map(p => (
              <button key={p.id} className="btn-secondary" onClick={() => useRedirect(p.id)}>{p.name}</button>
            ))}
          </div>
        </div>
      )}

      {/* Buddy picker */}
      {showBuddyPicker && (
        <div className="dora-action-panel">
          <p className="action-prompt">💑 เลือกบัดดี้ของคุณ:</p>
          <div className="dora-btn-grid">
            {roomData.players.filter(p => p.id !== myId).map(p => (
              <button key={p.id} className="btn-secondary" onClick={() => pickBuddy(p.id)}>{p.name}</button>
            ))}
          </div>
        </div>
      )}

      {/* Loser selector (host only) */}
      {showLoserSelector && (
        <div className="dora-action-panel">
          <p className="action-prompt">
            {gameType === "category" && "📚 เกมหมวดหมู่: ใครแพ้?"}
            {gameType === "seven_game" && "7️⃣ เกมเลข 7: ใครผิด?"}
            {gameType === "copy_game" && "🤙 เกมจับคาง: ใครสุดท้าย?"}
          </p>
          <div className="dora-btn-grid">
            {roomData.players.map(p => (
              <button key={p.id} className="btn-secondary" onClick={() => selectLoser(p.id)}>{p.name}</button>
            ))}
          </div>
        </div>
      )}

      {/* Silence violation reporter (host only) */}
      {roomData.silentPlayers.length > 0 && isHost && (
        <div className="dora-action-panel dora-silence-panel">
          <p className="action-prompt">🤐 ใครพูดกับคนที่ถูก Q?</p>
          <div className="dora-btn-grid">
            {roomData.players.map(p => (
              <button key={p.id} className="btn-ghost dora-violation-btn" onClick={() => reportViolation(p.id)}>
                {p.name}{roomData.silentPlayers.includes(p.id) ? " 🤐" : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Next turn */}
      {showNextTurn && (
        <button className="btn-primary dora-next-btn" onClick={nextTurn}>ตาถัดไป ›</button>
      )}

      {/* Persistent indicators */}
      {(buddyPairs.length > 0 || roomData.silentPlayers.length > 0) && (
        <div className="dora-indicators">
          {buddyPairs.map(([id1, id2]) => {
            const p1 = roomData.players.find(p => p.id === id1);
            const p2 = roomData.players.find(p => p.id === id2);
            if (!p1 || !p2) return null;
            return <span key={`${id1}${id2}`} className="dora-indicator-badge buddy">💑 {p1.name} & {p2.name}</span>;
          })}
          {roomData.silentPlayers.map(id => {
            const p = roomData.players.find(pl => pl.id === id);
            return p ? <span key={id} className="dora-indicator-badge silence">🤐 {p.name}</span> : null;
          })}
        </div>
      )}

      {/* Player list */}
      <div className="player-list" style={{ marginTop: "1.5rem" }}>
        <h3 style={{ color: "var(--muted)", fontSize: ".85rem", marginBottom: ".5rem" }}>ผู้เล่น {roomData.players.length} คน</h3>
        {roomData.players.map((p, i) => (
          <div key={p.id} className={`player-row${i === roomData.activePlayerIdx ? " dora-active-row" : ""}`}>
            <span>{p.name}{p.id === myId ? " (ฉัน)" : ""}</span>
            {i === roomData.activePlayerIdx && <span className="badge" style={{ background: "var(--accent)", color: "#fff" }}>ตานี้</span>}
            {(p.redirectCount || 0) > 0 && <span className="badge" style={{ background: "#1e3a5f", color: "#93c5fd" }}>↩×{p.redirectCount}</span>}
            {roomData.silentPlayers.includes(p.id) && <span style={{ fontSize: ".85rem" }}>🤐</span>}
          </div>
        ))}
      </div>

      {/* Game log */}
      <div className="game-log" ref={logRef} style={{ marginTop: "1rem" }}>
        <h3>บันทึกเกม</h3>
        {gameLog.length === 0
          ? <p className="log-empty">ยังไม่มีการดำเนินการ</p>
          : gameLog.map((entry, i) => (
              <div key={i} className="log-row">
                <span className="log-time">{entry.time}</span>
                <span>{entry.msg}</span>
              </div>
            ))
        }
      </div>

      {/* K write modal (private, only for K holder) */}
      {kModal && (
        <div className="modal-overlay">
          <div className="modal-box" onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: "2.5rem" }}>👑</div>
            <h2>K ใบที่ {kModal.kNumber}</h2>
            <p style={{ color: "var(--muted)", fontSize: ".9rem" }}>{kModal.prompt}</p>
            <input
              type="text"
              value={kInput}
              onChange={e => setKInput(e.target.value)}
              placeholder="เขียนคำตอบ (ลับ)..."
              onKeyDown={e => e.key === "Enter" && submitKWrite()}
              autoFocus
            />
            <button className="btn-primary" disabled={!kInput.trim()} onClick={submitKWrite}>
              ยืนยัน (เห็นแค่คุณ)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

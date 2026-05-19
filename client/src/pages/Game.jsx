import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSocket } from "../context/SocketContext";
import { useGame, clearSession } from "../context/GameContext";
import RoleCard, { ROLES } from "../components/RoleCard";
import PhaseTimer from "../components/PhaseTimer";

const PHASE_LABEL = { night:"🌙 กลางคืน", day:"☀️ กลางวัน", vote:"🗳️ โหวต", ended:"🏁 จบเกม" };

export default function Game() {
  const { socket, rejoinResult, clearRejoinResult } = useSocket();
  const { room, setRoom, myRole, setMyRole, setPlayerName } = useGame();
  const navigate = useNavigate();

  const [showCard, setShowCard] = useState(false);
  const [timerDuration, setTimerDuration] = useState(null);
  const [nightSubPhase, setNightSubPhase] = useState(null);
  const [witchInfo, setWitchInfo] = useState(null);    // { victimName, potions }
  const [healerInfo, setHealerInfo] = useState(null);  // { lastProtected }
  const [loverModal, setLoverModal] = useState(null);  // { partnerName }
  const [hunterModal, setHunterModal] = useState(null);// { targets }
  const [log, setLog] = useState([]);
  const [banner, setBanner] = useState(null);
  const [winner, setWinner] = useState(null);
  const [revealedPlayers, setRevealedPlayers] = useState([]);
  const [seerResult, setSeerResult] = useState(null);
  const [acted, setActed] = useState(false);
  const [voted, setVoted] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState(null);
  const [cupidPair, setCupidPair] = useState([]);       // up to 2 IDs
  // witch state
  const [witchSave, setWitchSave] = useState(false);
  const [witchPoisonTarget, setWitchPoisonTarget] = useState(null);
  const [showPoisonList, setShowPoisonList] = useState(false);

  const addLog = msg => {
    setLog(prev => [{ msg, t: new Date().toLocaleTimeString("th-TH", { hour:"2-digit", minute:"2-digit", second:"2-digit" }) }, ...prev].slice(0, 40));
    setBanner(msg);
  };

  // Auto-rejoin on page refresh
  useEffect(() => {
    if (!rejoinResult) return;
    if (!rejoinResult.success) { navigate("/"); clearRejoinResult(); return; }
    const { data, session } = rejoinResult;
    setRoom(data.room);
    if (session.myRole) setMyRole(session.myRole);
    if (session.playerName) setPlayerName(session.playerName);
    setNightSubPhase(data.nightSubPhase ?? null);
    navigate("/game/werewolf");
    clearRejoinResult();
  }, [rejoinResult]);

  // Show role card on role reveal
  useEffect(() => { if (myRole) setTimeout(() => setShowCard(true), 400); }, [myRole]);

  useEffect(() => {
    if (!socket) return;

    const on = (ev, fn) => { socket.on(ev, fn); return () => socket.off(ev, fn); };

    const offs = [
      on("phase_timer_start", ({ duration }) => { setTimerDuration(duration); }),

      on("night_started", ({ nightNumber, room: r }) => {
        setRoom(r); setActed(false); setVoted(false);
        setNightSubPhase(null); setSelectedTarget(null); setCupidPair([]);
        setWitchSave(false); setWitchPoisonTarget(null); setShowPoisonList(false);
        addLog(`🌙 เริ่มคืนที่ ${nightNumber}`);
      }),

      on("night_turn", ({ role, message, room: r }) => {
        setRoom(r); setNightSubPhase(role); setActed(false);
        setSelectedTarget(null); setCupidPair([]);
        setWitchInfo(null); setWitchSave(false); setWitchPoisonTarget(null); setShowPoisonList(false);
        addLog(message);
      }),

      on("witch_info",   ({ victimName, potions }) => setWitchInfo({ victimName, potions })),
      on("healer_info",  ({ lastProtected }) => setHealerInfo({ lastProtected })),
      on("seer_result",  ({ targetName, role }) => { setSeerResult({ targetName, role }); addLog(`🔮 ${targetName} คือ "${role}"`); }),
      on("lover_reveal", ({ partnerName }) => setLoverModal({ partnerName })),
      on("hunter_must_shoot", ({ targets }) => setHunterModal({ targets })),
      on("hunter_prompt", ({ hunterName }) => addLog(`🏹 ${hunterName} กำลังตัดสินใจยิงเป้าหมาย...`)),

      on("day_started", ({ message, room: r }) => {
        setRoom(r); setNightSubPhase(null); addLog(message);
      }),
      on("phase_changed", ({ message, room: r }) => { setRoom(r); addLog(message); }),
      on("vote_update", ({ votesIn, total }) => addLog(`โหวตแล้ว ${votesIn}/${total} คน`)),
      on("vote_result", ({ message, room: r }) => { setRoom(r); addLog(message); }),
      on("player_died", ({ name, role, reason }) => {
        const reasonTh = { wolf:"ถูกหมาป่ากัด", vote:"ถูกประหาร", witch_poison:"ถูกวางยาพิษ", hunter_shot:"ถูก Hunter ยิง", heartbreak:"สิ้นใจตามคนรัก" };
        addLog(`💀 ${name} เสียชีวิต (${reasonTh[reason] ?? reason}) — บทบาท: ${role}`);
      }),
      on("wolf_team", ({ teammates }) => {
        if (teammates.length > 0) addLog(`🐺 เพื่อนหมาป่าของคุณ: ${teammates.map(t => t.name).join(", ")}`);
      }),
      on("game_log", ({ msg }) => addLog(msg)),
      on("room_updated", setRoom),
      on("host_changed", () => addLog("Host เปลี่ยนแล้ว")),
      on("player_disconnected", ({ name, room: r }) => { setRoom(r); addLog(`📡 ${name} ตัดการเชื่อมต่อ (รอ 30s...)`); }),
      on("player_reconnected", ({ name, room: r }) => { setRoom(r); addLog(`✅ ${name} กลับมาแล้ว`); }),
      on("game_over", ({ winner: w, message, players }) => {
        setWinner(w); setRevealedPlayers(players); setTimerDuration(null); addLog(message);
        clearSession();
      }),
    ];

    return () => offs.forEach(f => f());
  }, [socket]);

  if (!room) return <div className="page"><p style={{ color: "var(--muted)" }}>ไม่พบข้อมูลห้อง</p></div>;

  const me = room.players.find(p => p.id === socket?.id);
  const isHost = room.host === socket?.id;
  const alivePlayers = room.players.filter(p => p.alive);
  const roleInfo = ROLES[myRole] ?? null;

  // ---- send actions ----
  function sendAct(event, payload, onOk) {
    socket.emit(event, payload, res => { if (!res?.error) { setActed(true); onOk?.(); } });
  }

  function doVote() {
    if (!selectedTarget) return;
    socket.emit("vote", { targetId: selectedTarget }, res => { if (!res?.error) setVoted(true); });
    setSelectedTarget(null);
  }

  function doWitchConfirm() {
    socket.emit("witch_action", { save: witchSave, poisonTargetId: witchPoisonTarget ?? null }, res => {
      if (!res?.error) setActed(true);
    });
  }

  function doHunterShoot(targetId) {
    socket.emit("hunter_shoot", { targetId }, res => { if (!res?.error) setHunterModal(null); });
  }

  function doCupidLink() {
    if (cupidPair.length !== 2) return;
    socket.emit("cupid_link", { player1Id: cupidPair[0], player2Id: cupidPair[1] }, res => {
      if (!res?.error) setActed(true);
    });
  }

  // ---- game over ----
  if (winner) {
    return (
      <div className="page game-over">
        <h1>{winner === "villagers" ? "🎉 ชาวบ้านชนะ!" : "🐺 หมาป่าชนะ!"}</h1>
        <p className="game-over-sub">{log[0]?.msg}</p>
        <div className="reveal-list">
          {revealedPlayers.map(p => {
            const ri = ROLES[p.role];
            return (
              <div key={p.id} className={`reveal-row ${p.alive ? "" : "dead"}`}>
                <span className="reveal-name">{p.name}</span>
                <span className={`role-badge ${p.role}`}>{ri?.icon} {ri?.name ?? p.role}</span>
              </div>
            );
          })}
        </div>
        <button className="btn-primary" onClick={() => navigate("/")}>กลับหน้าหลัก</button>
      </div>
    );
  }

  const phase = room.phase;
  const subPhase = nightSubPhase ?? room.nightSubPhase;
  const isMyNightTurn = phase === "night" && subPhase === myRole && me?.alive && !acted;

  return (
    <div className="page game">
      {/* Modals */}
      {showCard && myRole && <RoleCard role={myRole} onClose={() => setShowCard(false)} />}

      {loverModal && (
        <div className="modal-overlay" onClick={() => setLoverModal(null)}>
          <div className="modal-box lover-modal" onClick={e => e.stopPropagation()}>
            <div className="lover-icon">💘</div>
            <h2>คู่รักของคุณคือ</h2>
            <p className="lover-name">{loverModal.partnerName}</p>
            <p className="lover-note">ถ้าเขา/เธอตาย คุณจะสิ้นใจตายตาม</p>
            <button className="btn-primary" onClick={() => setLoverModal(null)}>รับทราบ</button>
          </div>
        </div>
      )}

      {hunterModal && (
        <div className="modal-overlay">
          <div className="modal-box hunter-modal">
            <div className="hunter-icon">🏹</div>
            <h2>Hunter — เลือกเป้าหมาย!</h2>
            <p>คุณกำลังจะตาย ยิงใครสักคนก่อน!</p>
            <div className="hunter-targets">
              {hunterModal.targets.map(t => (
                <button key={t.id} className="btn-secondary hunter-target-btn" onClick={() => doHunterShoot(t.id)}>
                  {t.name}
                </button>
              ))}
            </div>
            <button className="btn-ghost" onClick={() => { socket.emit("hunter_shoot", { targetId: "_pass" }); setHunterModal(null); }}>
              ไม่ยิงใคร (เสียโอกาส)
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="game-header">
        <div className="phase-info">
          <span className="phase-label">{PHASE_LABEL[phase] ?? phase}</span>
          {phase === "night" && subPhase && <span className="phase-desc">{ROLES[subPhase]?.icon} {ROLES[subPhase]?.name ?? subPhase}</span>}
        </div>
        <div className="game-header-right">
          <PhaseTimer duration={timerDuration} />
          {isHost && phase !== "lobby" && phase !== "ended" && (
            <button className="btn-skip" onClick={() => socket.emit("skip_phase", {})} title="ข้ามเฟสนี้">⏭ Skip</button>
          )}
        </div>
      </div>

      {/* My role mini-card */}
      {roleInfo && (
        <button className="role-mini-card" style={{ borderColor: roleInfo.borderColor, color: roleInfo.borderColor }} onClick={() => setShowCard(true)}>
          <span className="role-mini-icon">{roleInfo.icon}</span>
          <span>{roleInfo.name}</span>
          {!me?.alive && <span className="dead-tag">💀 เสียชีวิตแล้ว</span>}
        </button>
      )}

      {/* Seer result */}
      {seerResult && (
        <div className="seer-popup">
          <span>🔮 {seerResult.targetName} คือ <strong>{ROLES[seerResult.role]?.icon} {seerResult.role}</strong></span>
          <button onClick={() => setSeerResult(null)}>✕</button>
        </div>
      )}

      {/* Event banner */}
      {banner && <div className="event-banner">{banner}</div>}

      {/* Player grid */}
      <div className="player-grid">
        {room.players.map(p => {
          const ri = ROLES[p.role];
          const nightClickable = isMyNightTurn && p.id !== socket?.id && p.alive &&
            !(subPhase === "werewolf" && p.role === "werewolf");
          const voteClickable = phase === "vote" && !voted && p.id !== socket?.id && p.alive;
          const clickable = nightClickable || voteClickable;
          const isInCupidPair = cupidPair.includes(p.id);
          const isSelected = selectedTarget === p.id || isInCupidPair;
          const cantProtect = subPhase === "healer" && healerInfo && p.id === healerInfo.lastProtected;
          return (
            <div
              key={p.id}
              className={["player-tile", !p.alive?"dead":"", isSelected?"selected":"", clickable&&!cantProtect?"clickable":"", p.id===socket?.id?"is-me":"", cantProtect?"cant-protect":""].join(" ")}
              onClick={() => {
                if (!clickable || cantProtect) return;
                if (subPhase === "cupid") {
                  setCupidPair(prev => {
                    if (prev.includes(p.id)) return prev.filter(x => x !== p.id);
                    if (prev.length >= 2) return [...prev.slice(1), p.id];
                    return [...prev, p.id];
                  });
                } else if (subPhase === "witch" && showPoisonList) {
                  setWitchPoisonTarget(witchPoisonTarget === p.id ? null : p.id);
                } else if (phase === "vote") {
                  setSelectedTarget(prev => prev === p.id ? null : p.id);
                } else {
                  setSelectedTarget(prev => prev === p.id ? null : p.id);
                }
              }}
            >
              <span className="tile-avatar">{p.isBot ? "🤖" : p.name.charAt(0).toUpperCase()}</span>
              <span className="tile-name">{p.name}</span>
              {p.id === socket?.id && <span className="me-tag">คุณ</span>}
              {p.id === room.host && <span className="badge host">H</span>}
              {p.disconnected && <span className="disconn-tag">📡</span>}
              {cantProtect && <span className="cant-tag">🚫</span>}
              {!p.alive && <div className="dead-overlay">💀</div>}
            </div>
          );
        })}
      </div>

      {/* Night waiting message (non-actors) */}
      {phase === "night" && subPhase && !isMyNightTurn && !acted && me?.alive && (
        <div className="night-wait">
          <span>{ROLES[subPhase]?.icon ?? "🌙"}</span>
          <p>ทุกคนหลับตา... <br />{ROLES[subPhase]?.name ?? subPhase} กำลังกระทำ</p>
        </div>
      )}

      {/* Night action panels */}
      {isMyNightTurn && (
        <div className="action-bar">
          {/* Werewolf */}
          {subPhase === "werewolf" && (
            <>
              <p className="action-prompt">🐺 เลือกเหยื่อที่จะกัดคืนนี้</p>
              <button className="btn-primary" disabled={!selectedTarget} onClick={() => sendAct("night_kill", { targetId: selectedTarget })}>
                ✓ ยืนยัน{selectedTarget ? ` (${room.players.find(p=>p.id===selectedTarget)?.name})` : ""}
              </button>
            </>
          )}

          {/* Seer */}
          {subPhase === "seer" && (
            <>
              <p className="action-prompt">🔮 เลือกผู้เล่นที่ต้องการตรวจสอบบทบาท</p>
              <button className="btn-primary" disabled={!selectedTarget} onClick={() => sendAct("seer_check", { targetId: selectedTarget })}>
                ✓ ตรวจสอบ{selectedTarget ? ` (${room.players.find(p=>p.id===selectedTarget)?.name})` : ""}
              </button>
            </>
          )}

          {/* Healer */}
          {subPhase === "healer" && (
            <>
              <p className="action-prompt">💉 เลือกผู้เล่นที่จะปกป้องคืนนี้{healerInfo?.lastProtected ? " (🚫 ห้ามเลือกคนเดิมติดกัน)" : ""}</p>
              <button className="btn-primary" disabled={!selectedTarget} onClick={() => sendAct("healer_protect", { targetId: selectedTarget })}>
                ✓ ปกป้อง{selectedTarget ? ` (${room.players.find(p=>p.id===selectedTarget)?.name})` : ""}
              </button>
            </>
          )}

          {/* Cupid */}
          {subPhase === "cupid" && (
            <>
              <p className="action-prompt">💘 เลือก 2 คนที่จะเป็นคู่รัก ({cupidPair.length}/2)</p>
              {cupidPair.length === 2 && (
                <p className="action-sub">
                  {room.players.find(p=>p.id===cupidPair[0])?.name} 💘 {room.players.find(p=>p.id===cupidPair[1])?.name}
                </p>
              )}
              <button className="btn-primary" disabled={cupidPair.length < 2} onClick={doCupidLink}>
                ✓ จับคู่
              </button>
            </>
          )}

          {/* Witch */}
          {subPhase === "witch" && witchInfo && (
            <>
              <p className="action-prompt">🧙‍♀️ ตัดสินใจใช้ยา</p>
              {witchInfo.victimName && (
                <div className="witch-victim">
                  หมาป่าเลือก <strong>{witchInfo.victimName}</strong> เป็นเหยื่อ
                </div>
              )}
              <div className="witch-btns">
                {witchInfo.potions.heal && witchInfo.victimName && (
                  <button className={`btn-potion heal ${witchSave?"active":""}`} onClick={() => setWitchSave(v => !v)}>
                    💊 รักษา {witchInfo.victimName} {witchSave ? "✓" : ""}
                  </button>
                )}
                {witchInfo.potions.poison && (
                  <button className={`btn-potion poison ${showPoisonList?"active":""}`} onClick={() => setShowPoisonList(v => !v)}>
                    ☠️ วางยาพิษ{witchPoisonTarget ? ` (${room.players.find(p=>p.id===witchPoisonTarget)?.name})` : ""}
                  </button>
                )}
              </div>
              <div className="witch-actions">
                <button className="btn-primary" onClick={doWitchConfirm}>
                  ✓ ยืนยัน{!witchSave && !witchPoisonTarget ? " (ผ่าน)" : ""}
                </button>
                <button className="btn-ghost" onClick={() => { setWitchSave(false); setWitchPoisonTarget(null); setActed(true); socket.emit("witch_action", {}); }}>
                  ผ่าน
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Vote action */}
      {phase === "vote" && me?.alive && !voted && (
        <div className="action-bar">
          <p className="action-prompt">🗳️ เลือกผู้ต้องสงสัยเพื่อประชาทัณฑ์</p>
          <button className="btn-primary" disabled={!selectedTarget} onClick={doVote}>
            ✓ โหวต{selectedTarget ? ` (${room.players.find(p=>p.id===selectedTarget)?.name})` : ""}
          </button>
        </div>
      )}

      {(acted || voted) && me?.alive && (
        <div className="action-done">
          {acted ? "✓ ส่งคำสั่งแล้ว รอผู้เล่นคนอื่น..." : "✓ โหวตแล้ว รอผู้เล่นคนอื่น..."}
        </div>
      )}

      {/* Event log */}
      <div className="game-log">
        <h3>บันทึกเหตุการณ์</h3>
        {log.length === 0 && <p className="log-empty">ยังไม่มีเหตุการณ์</p>}
        {log.map((l, i) => (
          <div key={i} className="log-row">
            <span className="log-time">{l.t}</span>
            <span>{l.msg}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

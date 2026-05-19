import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useSocket } from "../context/SocketContext";

const CARD_VALUES = ["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
const DRINK_VALUES = ["A","2","3","4"];

export default function DoraemonLobby() {
  const navigate = useNavigate();
  const { socket } = useSocket();

  const [mode, setMode] = useState(null);
  const [nameInput, setNameInput] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [roomData, setRoomData] = useState(null);
  const [error, setError] = useState("");
  const [showRuleEditor, setShowRuleEditor] = useState(false);
  const [editRules, setEditRules] = useState(null);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("doraemon_session"));
      if (s?.playerName) setNameInput(s.playerName);
    } catch {}
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onRoomUpdated = (room) => setRoomData(room);
    const onGameStarted = ({ room }) => {
      localStorage.setItem("doraemon_session", JSON.stringify({ roomCode: room.code, playerName: nameInput }));
      navigate("/game/doraemon", { state: { room } });
    };
    socket.on("doraemon_room_updated", onRoomUpdated);
    socket.on("doraemon_game_started", onGameStarted);
    return () => {
      socket.off("doraemon_room_updated", onRoomUpdated);
      socket.off("doraemon_game_started", onGameStarted);
    };
  }, [socket, nameInput]);

  function handleCreate() {
    if (!nameInput.trim()) return setError("กรุณาใส่ชื่อผู้เล่น");
    socket.emit("doraemon_create", { playerName: nameInput.trim() }, (res) => {
      if (res?.error) return setError(res.error);
      setRoomData(res.room);
      setError("");
    });
  }

  function handleJoin() {
    if (!nameInput.trim()) return setError("กรุณาใส่ชื่อผู้เล่น");
    if (!joinCode.trim()) return setError("กรุณาใส่รหัสห้อง");
    socket.emit("doraemon_join", { roomCode: joinCode.toUpperCase().trim(), playerName: nameInput.trim() }, (res) => {
      if (res?.error) return setError(res.error);
      setRoomData(res.room);
      setError("");
    });
  }

  function handleStart() {
    socket.emit("doraemon_start", {}, (res) => {
      if (res?.error) setError(res.error);
    });
  }

  function openRuleEditor() {
    setEditRules(JSON.parse(JSON.stringify(roomData.settings.rules)));
    setShowRuleEditor(true);
  }

  function saveRules() {
    socket.emit("doraemon_update_rules", { rules: editRules }, (res) => {
      if (res?.error) return setError(res.error);
      setShowRuleEditor(false);
    });
  }

  const isHost = roomData?.host === socket?.id;
  const canStart = (roomData?.players?.length ?? 0) >= 2;

  if (roomData) {
    return (
      <div className="page lobby">
        <h1>🃏 โดเรม่อน</h1>
        <div className="room-code-box">
          <span>รหัสห้อง</span>
          <strong>{roomData.code}</strong>
          <button className="btn-small" onClick={() => navigator.clipboard.writeText(roomData.code)}>คัดลอก</button>
        </div>

        <div className="player-list">
          <h3>ผู้เล่น ({roomData.players.length} คน)</h3>
          {roomData.players.map((p) => (
            <div key={p.id} className="player-row">
              <span>{p.name}</span>
              {p.id === roomData.host && <span className="badge host">Host</span>}
            </div>
          ))}
        </div>

        {error && <p className="error">{error}</p>}

        {isHost ? (
          <div className="btn-group" style={{ marginTop: "1rem" }}>
            <button className="btn-secondary" onClick={openRuleEditor}>ปรับกติกา</button>
            <button className="btn-primary" disabled={!canStart} onClick={handleStart}>
              {canStart ? `เริ่มเกม (${roomData.players.length} คน)` : "รอผู้เล่นเพิ่ม (ต้องมี 2 คน)"}
            </button>
          </div>
        ) : (
          <p className="waiting-text">รอ Host เริ่มเกม...</p>
        )}

        {showRuleEditor && editRules && (
          <div className="modal-overlay" onClick={() => setShowRuleEditor(false)}>
            <div className="modal-box rule-editor-modal" onClick={e => e.stopPropagation()}>
              <h2 style={{ fontSize: "1.1rem", marginBottom: ".75rem" }}>ปรับกติกาการ์ด</h2>
              <div className="rule-editor-list">
                {CARD_VALUES.map(v => (
                  <div key={v} className="rule-editor-row">
                    <span className="rule-value-label">{v}</span>
                    <input
                      type="text"
                      value={editRules[v]?.text || ""}
                      onChange={e => setEditRules(prev => ({ ...prev, [v]: { ...prev[v], text: e.target.value } }))}
                      className="rule-text-input"
                    />
                    {DRINK_VALUES.includes(v) && (
                      <input
                        type="number"
                        min={1} max={10}
                        value={editRules[v]?.amount ?? 1}
                        onChange={e => setEditRules(prev => ({ ...prev, [v]: { ...prev[v], amount: Math.max(1, parseInt(e.target.value) || 1) } }))}
                        className="rule-amount-input"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="btn-group" style={{ justifyContent: "flex-end", marginTop: ".75rem" }}>
                <button className="btn-ghost" onClick={() => setShowRuleEditor(false)}>ยกเลิก</button>
                <button className="btn-primary" onClick={saveRules}>บันทึก</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page lobby">
      <h1>🃏 โดเรม่อน</h1>
      <p className="sub">2+ ผู้เล่น · ไพ่ 52 ใบ · กติกาสนุกๆ</p>

      <label className="field">
        ชื่อผู้เล่น
        <input
          type="text"
          value={nameInput}
          onChange={e => setNameInput(e.target.value)}
          placeholder="ชื่อของคุณ"
          maxLength={20}
        />
      </label>

      {!mode && (
        <div className="btn-group">
          <button className="btn-primary" onClick={() => setMode("create")}>สร้างห้อง</button>
          <button className="btn-secondary" onClick={() => setMode("join")}>เข้าห้อง</button>
        </div>
      )}

      {mode === "create" && (
        <div className="form-block">
          <button className="btn-primary" onClick={handleCreate}>สร้างห้องใหม่</button>
          <button className="btn-ghost" onClick={() => setMode(null)}>ยกเลิก</button>
        </div>
      )}

      {mode === "join" && (
        <div className="form-block">
          <label className="field">
            รหัสห้อง
            <input
              type="text"
              value={joinCode}
              onChange={e => setJoinCode(e.target.value.toUpperCase())}
              placeholder="เช่น AB3XY"
              maxLength={5}
            />
          </label>
          <button className="btn-primary" onClick={handleJoin}>เข้าร่วม</button>
          <button className="btn-ghost" onClick={() => setMode(null)}>ยกเลิก</button>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </div>
  );
}

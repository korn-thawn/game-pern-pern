import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useSocket } from "../context/SocketContext";
import { useGame } from "../context/GameContext";
import { ROLES, OPTIONAL_ROLES } from "../components/RoleCard";
import { saveSession, loadSession } from "../context/GameContext";

const MAX_PLAYERS = 12;

export default function Lobby() {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const { socket } = useSocket();
  const { playerName, setPlayerName, setRoom, setMyRole, settings } = useGame();

  const [mode, setMode] = useState(null);
  const [joinCode, setJoinCode] = useState("");
  const [roomData, setRoomData] = useState(null);
  const [error, setError] = useState("");
  const [nameInput, setNameInput] = useState(playerName);
  const [selectedRoles, setSelectedRoles] = useState([]);

  const botCount = roomData?.players.filter(p => p.isBot).length ?? 0;
  const wolfCount = (roomData?.players.length ?? 6) <= 8 ? 2 : 3;
  const optionalSlots = Math.max(0, (roomData?.players.length ?? 6) - wolfCount - 1);
  const canEnable = (role) => selectedRoles.includes(role) || selectedRoles.length < optionalSlots;

  useEffect(() => {
    if (!socket) return;

    const onRoomUpdated = (room) => setRoomData(room);
    const onPlayerLeft = ({ room }) => setRoomData(room);
    const onGameStarted = ({ room }) => {
      setRoom(room);
      const s = loadSession();
      if (s) saveSession({ ...s, myRole: null });
      navigate(`/game/${gameId}`);
    };
    const onRoleAssigned = ({ role }) => {
      setMyRole(role);
      const s = loadSession();
      if (s) saveSession({ ...s, myRole: role });
    };
    const onLobbySettingsChanged = ({ selectedRoles: sr }) => setSelectedRoles(sr);

    socket.on("room_updated", onRoomUpdated);
    socket.on("player_left", onPlayerLeft);
    socket.on("game_started", onGameStarted);
    socket.on("role_assigned", onRoleAssigned);
    socket.on("lobby_settings_changed", onLobbySettingsChanged);

    return () => {
      socket.off("room_updated", onRoomUpdated);
      socket.off("player_left", onPlayerLeft);
      socket.off("game_started", onGameStarted);
      socket.off("role_assigned", onRoleAssigned);
      socket.off("lobby_settings_changed", onLobbySettingsChanged);
    };
  }, [socket]);

  function handleCreate() {
    if (!nameInput.trim()) return setError("กรุณาใส่ชื่อผู้เล่น");
    setPlayerName(nameInput.trim());
    socket.emit("create_room", { playerName: nameInput.trim() }, (res) => {
      if (res.error) return setError(res.error);
      setRoomData(res.room);
      saveSession({ roomCode: res.room.code, playerName: nameInput.trim(), myRole: null });
      setError("");
    });
  }

  function handleJoin() {
    if (!nameInput.trim()) return setError("กรุณาใส่ชื่อผู้เล่น");
    if (!joinCode.trim()) return setError("กรุณาใส่รหัสห้อง");
    setPlayerName(nameInput.trim());
    socket.emit("join_room", { roomCode: joinCode.toUpperCase().trim(), playerName: nameInput.trim() }, (res) => {
      if (res.error) return setError(res.error);
      setRoomData(res.room);
      saveSession({ roomCode: res.room.code, playerName: nameInput.trim(), myRole: null });
      setError("");
    });
  }

  function handleStart() {
    socket.emit("start_game", {
      settings: {
        dayDuration: settings.dayDuration,
        voteDuration: settings.voteDuration,
        turnDuration: settings.turnDuration,
        customRoles: selectedRoles.length > 0 ? selectedRoles : null,
      }
    }, (res) => {
      if (res?.error) setError(res.error);
    });
  }

  function toggleRole(role) {
    const isOn = selectedRoles.includes(role);
    if (!isOn && !canEnable(role)) return;
    const next = isOn ? selectedRoles.filter(r => r !== role) : [...selectedRoles, role];
    setSelectedRoles(next);
    socket.emit("update_lobby_settings", { selectedRoles: next });
  }

  function addBot() { socket.emit("add_bot", {}, (res) => { if (res?.error) setError(res.error); }); }
  function removeBot() { socket.emit("remove_bot", {}, (res) => { if (res?.error) setError(res.error); }); }

  const isHost = roomData?.host === socket?.id;
  const canStart = roomData?.players?.length >= 6;

  // ---- waiting room ----
  if (roomData) {
    return (
      <div className="page lobby">
        <h1>ห้องรอ — {roomData.code}</h1>
        <div className="room-code-box">
          <span>รหัสห้อง</span>
          <strong>{roomData.code}</strong>
          <button className="btn-small" onClick={() => navigator.clipboard.writeText(roomData.code)}>
            คัดลอก
          </button>
        </div>

        <div className="player-list">
          <h3>ผู้เล่น ({roomData.players.length}/{MAX_PLAYERS})</h3>
          {roomData.players.map((p) => (
            <div key={p.id} className="player-row">
              <span>{p.name}</span>
              {p.isBot && <span className="badge bot">🤖</span>}
              {p.id === roomData.host && <span className="badge host">Host</span>}
              {p.disconnected && <span className="badge disconn">📡</span>}
            </div>
          ))}
        </div>

        {/* Bot controls — host only */}
        {isHost && (
          <div className="bot-controls">
            <h3>เพิ่ม Bot</h3>
            <div className="bot-row">
              <button className="btn-small" onClick={removeBot} disabled={botCount === 0}>− ลด</button>
              <span className="bot-count">{botCount} บอท</span>
              <button className="btn-small" onClick={addBot} disabled={roomData.players.length >= MAX_PLAYERS}>+ เพิ่ม</button>
            </div>
          </div>
        )}

        {/* Role selector — host only */}
        {isHost && (
          <div className="role-selector">
            <h3>เลือกบทบาทพิเศษ ({selectedRoles.length}/{optionalSlots} ช่อง)</h3>
            <p className="role-selector-fixed">
              ตายตัว: 🐺×{wolfCount} + 🔮 Seer — เหลือ {optionalSlots} ช่องพิเศษ
            </p>
            <div className="role-toggle-grid">
              {OPTIONAL_ROLES.map(role => {
                const ri = ROLES[role];
                const isOn = selectedRoles.includes(role);
                const disabled = !isOn && !canEnable(role);
                return (
                  <button
                    key={role}
                    className={`role-toggle ${isOn ? "on" : ""} ${disabled ? "disabled" : ""}`}
                    onClick={() => toggleRole(role)}
                  >
                    <span className="rt-icon">{ri.icon}</span>
                    <span className="rt-name">{ri.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Non-host: read-only role list */}
        {!isHost && selectedRoles.length > 0 && (
          <div className="role-selector-readonly">
            <p>บทบาทพิเศษ: {selectedRoles.map(r => `${ROLES[r]?.icon} ${ROLES[r]?.name}`).join("  ")}</p>
          </div>
        )}

        {error && <p className="error">{error}</p>}

        {isHost ? (
          <button className="btn-primary" disabled={!canStart} onClick={handleStart}>
            {canStart
              ? `เริ่มเกม (${roomData.players.length} คน)`
              : `รอผู้เล่นเพิ่ม (ต้องมี 6 คน / มีอยู่ ${roomData.players.length} คน)`}
          </button>
        ) : (
          <p className="waiting-text">รอ Host เริ่มเกม...</p>
        )}
      </div>
    );
  }

  // ---- mode select / form ----
  return (
    <div className="page lobby">
      <h1>🐺 Werewolf</h1>
      <p className="sub">6–12 ผู้เล่น · หมาป่า, นักทำนาย, ชาวบ้าน</p>

      <label className="field">
        ชื่อผู้เล่น
        <input
          type="text"
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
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
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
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

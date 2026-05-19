import { useGame } from "../context/GameContext";

export default function Settings() {
  const { settings, setSettings, playerName, setPlayerName } = useGame();
  const update = (key, val) => setSettings(s => ({ ...s, [key]: val }));

  return (
    <div className="page settings">
      <h1>ตั้งค่า</h1>

      <section className="settings-section">
        <h2>ผู้เล่น</h2>
        <label>
          ชื่อผู้เล่น
          <input type="text" value={playerName} onChange={e => setPlayerName(e.target.value)}
            placeholder="ใส่ชื่อของคุณ" maxLength={20} />
        </label>
      </section>

      <section className="settings-section">
        <h2>เสียง</h2>
        <label className="toggle-row">
          เปิดเสียง
          <input type="checkbox" checked={settings.soundEnabled} onChange={e => update("soundEnabled", e.target.checked)} />
        </label>
      </section>

      <section className="settings-section">
        <h2>เวลาในเกม (Werewolf)</h2>
        <Slider label="เวลาต่อ turn กลางคืน" value={settings.turnDuration}
          min={10} max={60} step={5} unit="s" onChange={v => update("turnDuration", v)} />
        <Slider label="เวลากลางวัน (ถกเถียง)" value={settings.dayDuration}
          min={30} max={300} step={10} unit="s" onChange={v => update("dayDuration", v)} />
        <Slider label="เวลาโหวต" value={settings.voteDuration}
          min={15} max={120} step={5} unit="s" onChange={v => update("voteDuration", v)} />
      </section>

      <section className="settings-section">
        <h2>บทบาทที่มีในเกม (ตามจำนวนผู้เล่น)</h2>
        <div className="role-table">
          {[
            ["6 คน",  "🐺×2 🔮×1 🧑×3"],
            ["7 คน",  "🐺×2 🔮×1 🧙‍♀️×1 🧑×3"],
            ["8 คน",  "🐺×2 🔮×1 🧙‍♀️×1 💉×1 🧑×3"],
            ["9 คน",  "🐺×3 🔮×1 🧙‍♀️×1 💉×1 🏹×1 🧑×2"],
            ["10 คน", "🐺×3 🔮×1 🧙‍♀️×1 💉×1 🏹×1 🧑×3"],
            ["11 คน", "🐺×3 🔮×1 🧙‍♀️×1 💉×1 🏹×1 🧑‍⚖️×1 🧑×3"],
            ["12 คน", "🐺×3 🔮×1 🧙‍♀️×1 💉×1 🏹×1 🧑‍⚖️×1 💘×1 🧕×1 🧑×2"],
          ].map(([count, roles]) => (
            <div key={count} className="role-table-row">
              <span className="role-table-count">{count}</span>
              <span className="role-table-roles">{roles}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Slider({ label, value, min, max, step, unit, onChange }) {
  return (
    <label>
      <div className="slider-header">
        <span>{label}</span>
        <strong className="slider-val">{value}{unit}</strong>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
    </label>
  );
}

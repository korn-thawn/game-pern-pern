import { useState } from "react";

export const OPTIONAL_ROLES = ["witch","healer","hunter","mayor","cupid","red_riding_hood"];

export const ROLES = {
  werewolf: {
    icon: "🐺", name: "หมาป่า", team: "ทีมหมาป่า",
    teamColor: "#fca5a5", borderColor: "#ef4444", glowColor: "rgba(239,68,68,.35)",
    gradient: "linear-gradient(160deg,#1a0505 0%,#450a0a 50%,#7f1d1d 100%)",
    ability: "ทุกคืน เลือกกินเหยื่อ 1 คนร่วมกับหมาป่าตัวอื่น",
    goal: "กำจัดชาวบ้านจนหมาป่ามีจำนวนเท่ากับหรือมากกว่าชาวบ้าน",
    tip: "อย่าให้ตัวเองดูน่าสงสัยในตอนกลางวัน ช่วยกันชี้นิ้วไปที่คนอื่น",
  },
  seer: {
    icon: "🔮", name: "นักทำนาย", team: "ทีมชาวบ้าน",
    teamColor: "#93c5fd", borderColor: "#3b82f6", glowColor: "rgba(59,130,246,.35)",
    gradient: "linear-gradient(160deg,#020c1b 0%,#0c1a3a 50%,#1e3a5f 100%)",
    ability: "ทุกคืน เปิดเผยบทบาทที่แท้จริงของผู้เล่น 1 คน",
    goal: "ช่วยชาวบ้านระบุและกำจัดหมาป่าทั้งหมด",
    tip: "ระวังการเปิดเผยตัวเองเร็วเกินไป หมาป่าจะกำจัดคุณก่อน",
  },
  villager: {
    icon: "🧑", name: "ชาวบ้าน", team: "ทีมชาวบ้าน",
    teamColor: "#86efac", borderColor: "#22c55e", glowColor: "rgba(34,197,94,.35)",
    gradient: "linear-gradient(160deg,#011208 0%,#052e16 50%,#14532d 100%)",
    ability: "ไม่มีพลังพิเศษ ช่วยโหวตประหารหมาป่า",
    goal: "สังเกตพฤติกรรมและโหวตประชาทัณฑ์หมาป่าในตอนกลางวัน",
    tip: "ฟังการสนทนาให้ดี คนที่โต้แย้งมากผิดปกติอาจซ่อนอะไรบางอย่าง",
  },
  witch: {
    icon: "🧙‍♀️", name: "แม่มด", team: "ทีมชาวบ้าน",
    teamColor: "#d8b4fe", borderColor: "#9333ea", glowColor: "rgba(147,51,234,.35)",
    gradient: "linear-gradient(160deg,#1a0a2e 0%,#2d1457 50%,#4a1d96 100%)",
    ability: "มียารักษา 1 ขวด + ยาพิษ 1 ขวด (ใช้ได้ตลอดเกมขวดละครั้งเดียว)",
    goal: "ทุกคืน ดูเหยื่อของหมาป่าและตัดสินใจใช้ยาหรือไม่",
    tip: "ยาพิษชนะ Healer ถ้าถูกทั้งสองอย่างในคืนเดียวกัน จะตายอยู่ดี",
  },
  healer: {
    icon: "💉", name: "หมอ", team: "ทีมชาวบ้าน",
    teamColor: "#6ee7b7", borderColor: "#10b981", glowColor: "rgba(16,185,129,.35)",
    gradient: "linear-gradient(160deg,#01170e 0%,#064e3b 50%,#065f46 100%)",
    ability: "ทุกคืน ปกป้อง 1 คนจากหมาป่า (ห้ามคนเดิม 2 คืนติดกัน)",
    goal: "ปกป้องสมาชิกสำคัญของทีมชาวบ้าน เช่น Seer หรือ Witch",
    tip: "สามารถปกป้องตัวเองได้ แต่ห้ามติดกัน 2 คืน",
  },
  hunter: {
    icon: "🏹", name: "นักล่า", team: "ทีมชาวบ้าน",
    teamColor: "#fbbf24", borderColor: "#d97706", glowColor: "rgba(217,119,6,.35)",
    gradient: "linear-gradient(160deg,#1c1202 0%,#451a03 50%,#78350f 100%)",
    ability: "เมื่อตาย (ไม่ว่าสาเหตุใด) ยิง 1 คนตายตามทันที",
    goal: "ใช้ตัวเองเป็นกับดัก ถ้าตายขณะหมาป่ายังเยอะ ให้ยิงหมาป่าตายตาม",
    tip: "อย่าเปิดเผยว่าคุณเป็น Hunter ไม่งั้นหมาป่าจะหลีกเลี่ยงการกัดคุณ",
  },
  red_riding_hood: {
    icon: "🧕", name: "หนูน้อยหมวกแดง", team: "ทีมชาวบ้าน",
    teamColor: "#fca5a5", borderColor: "#dc2626", glowColor: "rgba(220,38,38,.35)",
    gradient: "linear-gradient(160deg,#1c0101 0%,#450a0a 40%,#991b1b 100%)",
    ability: "ตราบที่ Hunter ยังมีชีวิตอยู่ หมาป่าจะกัดคุณไม่ได้",
    goal: "ช่วยซับกระสุนให้ชาวบ้านโดยที่หมาป่าไม่สามารถกำจัดคุณด้วยกำลัง",
    tip: "คุณยังตายได้จากยาพิษ Witch หรือการโหวตประชาทัณฑ์ได้นะ",
  },
  mayor: {
    icon: "🧑‍⚖️", name: "นายกเทศมนตรี", team: "ทีมชาวบ้าน",
    teamColor: "#fde68a", borderColor: "#ca8a04", glowColor: "rgba(202,138,4,.35)",
    gradient: "linear-gradient(160deg,#1c1400 0%,#451900 50%,#713f12 100%)",
    ability: "เสียงโหวตของคุณนับเป็น 2 เสียงเสมอ",
    goal: "ใช้เสียงพิเศษชี้ขาดในสถานการณ์ที่คะแนนสูสี",
    tip: "เปิดเผยตัวเองเมื่อจำเป็นจริงๆ เพราะหมาป่าจะตีคุณค่าคุณสูง",
  },
  cupid: {
    icon: "💘", name: "คิวปิด", team: "ทีมชาวบ้าน",
    teamColor: "#f9a8d4", borderColor: "#db2777", glowColor: "rgba(219,39,119,.35)",
    gradient: "linear-gradient(160deg,#1c0010 0%,#500724 50%,#831843 100%)",
    ability: "คืนแรก: จับคู่คนรัก 2 คน — คนใดตาย อีกคนตายตาม",
    goal: "จับคู่ให้ดี ถ้า Lover 2 คนชนะด้วยกัน จะชนะกับฝ่ายชาวบ้าน",
    tip: "ถ้าคุณจับตัวเองคู่กับหมาป่า คุณจะต้องสู้เพื่อให้หมาป่าชนะแทน!",
  },
};

export default function RoleCard({ role, onClose }) {
  const info = ROLES[role] ?? ROLES.villager;
  const [imgErr, setImgErr] = useState(false);

  return (
    <div className="role-card-overlay" onClick={onClose}>
      <div
        className="role-card"
        style={{ background: info.gradient, borderColor: info.borderColor, boxShadow: `0 0 60px ${info.glowColor},0 20px 60px rgba(0,0,0,.6)` }}
        onClick={e => e.stopPropagation()}
      >
        <span className="rc-corner tl">✦</span>
        <span className="rc-corner tr">✦</span>

        <div className="rc-team" style={{ color: info.teamColor, borderColor: info.teamColor + "55" }}>
          {info.team}
        </div>

        {/* image or emoji */}
        <div className="rc-art">
          {!imgErr ? (
            <img
              src={`/cards/${role}.png`}
              alt={info.name}
              className="rc-img"
              onError={() => setImgErr(true)}
            />
          ) : (
            <span className="rc-emoji">{info.icon}</span>
          )}
        </div>

        <h2 className="rc-name">{info.name}</h2>
        <div className="rc-divider" style={{ background: info.borderColor + "66" }} />

        <div className="rc-row">
          <span className="rc-label" style={{ color: info.teamColor }}>ความสามารถ</span>
          <p>{info.ability}</p>
        </div>
        <div className="rc-row">
          <span className="rc-label" style={{ color: info.teamColor }}>เป้าหมาย</span>
          <p>{info.goal}</p>
        </div>
        <div className="rc-tip"><span>💡</span> {info.tip}</div>

        <span className="rc-corner bl">✦</span>
        <span className="rc-corner br">✦</span>

        <button className="btn-primary rc-btn" style={{ background: info.borderColor }} onClick={onClose}>
          รับทราบบทบาท
        </button>
      </div>
    </div>
  );
}

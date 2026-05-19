const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const app = express();
app.use(express.static(path.join(__dirname, "client/dist")));
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const PORT = process.env.PORT || 3000;
const MIN_PLAYERS = 6;
const MAX_PLAYERS = 12;

const PHASES = { LOBBY: "lobby", NIGHT: "night", DAY: "day", VOTE: "vote", ENDED: "ended" };

const DEFAULT_SETTINGS = { dayDuration: 120, voteDuration: 60, turnDuration: 25 };

// Night turn order — first night includes Cupid step
const NIGHT_ORDER_FIRST = ["cupid", "werewolf", "seer", "witch", "healer"];
const NIGHT_ORDER = ["werewolf", "seer", "witch", "healer"];

// Preset role pools per player count (balanced toward rules' score ≈ 0)
const ROLE_POOLS = {
  6:  ["werewolf","werewolf","seer","villager","villager","villager"],
  7:  ["werewolf","werewolf","seer","witch","villager","villager","villager"],
  8:  ["werewolf","werewolf","seer","witch","healer","villager","villager","villager"],
  9:  ["werewolf","werewolf","werewolf","seer","witch","healer","hunter","villager","villager"],
  10: ["werewolf","werewolf","werewolf","seer","witch","healer","hunter","villager","villager","villager"],
  11: ["werewolf","werewolf","werewolf","seer","witch","healer","hunter","mayor","villager","villager","villager"],
  12: ["werewolf","werewolf","werewolf","seer","witch","healer","hunter","mayor","cupid","red_riding_hood","villager","villager"],
};

const OPTIONAL_ROLES = ["witch","healer","hunter","mayor","cupid","red_riding_hood"];

function buildCustomRolePool(playerCount, customRoles) {
  const wolfCount = playerCount <= 8 ? 2 : 3;
  const optionalSlots = playerCount - wolfCount - 1;
  const valid = customRoles.every(r => OPTIONAL_ROLES.includes(r))
    && new Set(customRoles).size === customRoles.length
    && customRoles.length <= optionalSlots;
  if (!valid) return null;
  const villagers = Array(optionalSlots - customRoles.length).fill("villager");
  return [...Array(wolfCount).fill("werewolf"), "seer", ...customRoles, ...villagers];
}

const rooms = {};

// ---- Doraemon constants ----

const DORAEMON_DEFAULT_RULES = {
  "A":  { text: "ดื่ม 1 อึก", effect: "drink", amount: 1 },
  "2":  { text: "ดื่ม 2 อึก", effect: "drink", amount: 2 },
  "3":  { text: "ดื่ม 3 อึก", effect: "drink", amount: 3 },
  "4":  { text: "ดื่ม 4 อึก", effect: "drink", amount: 4 },
  "5":  { text: "เลือกบัดดี้ — คุณหรือบัดดี้โดนดื่ม อีกคนดื่มด้วย", effect: "buddy" },
  "6":  { text: "เกมหมวดหมู่ — ตอบไม่ได้/ช้าดื่ม 1 อึก", effect: "category" },
  "7":  { text: "เกมเลข 7 — ข้ามเลขหาร 7 ลงตัว/ลงท้าย 7 ผิดดื่ม 1 อึก", effect: "seven_game" },
  "8":  { text: "เก็บไว้โอนการดื่มให้คนอื่น 1 ครั้ง", effect: "redirect" },
  "9":  { text: "คนทางซ้ายดื่ม 1 อึก", effect: "left_drink" },
  "10": { text: "คนทางขวาดื่ม 1 อึก", effect: "right_drink" },
  "J":  { text: "เกมจับคาง — คนสุดท้ายในวงดื่ม 1 อึก", effect: "copy_game" },
  "Q":  { text: "ห้ามพูดกับคนนี้ตลอดเกม ถ้าพูดด้วยโดน 1 อึก", effect: "silence" },
  "K":  { text: "K challenge — K1:ทำอะไร K2:ที่ไหน K3:ยังไง K4:ต้องทำ!", effect: "king_challenge" },
};

const doraemonRooms = {};

// ---- helpers ----

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do { code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join(""); }
  while (rooms[code]);
  return code;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function getPublicRoom(room) {
  return {
    code: room.code, phase: room.phase, host: room.host,
    nightSubPhase: room.nightSubPhase, nightNumber: room.nightNumber,
    players: room.players.map(p => ({
      id: p.id, name: p.name, alive: p.alive,
      disconnected: p.disconnected ?? false,
      isBot: p.isBot ?? false,
    })),
  };
}

const fp = (room, id) => room.players.find(p => p.id === id);
const aliveAs = (room, role) => room.players.filter(p => p.alive && p.role === role);

function broadcast(room, event, payload) { io.to(room.code).emit(event, payload); }

// ---- Doraemon helpers ----

function generateDoraemonRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do { code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join(""); }
  while (doraemonRooms[code] || rooms[code]);
  return code;
}

function createDeck() {
  const suits = ["♠", "♣", "♥", "♦"];
  const values = ["A","2","3","4","5","6","7","8","9","10","J","Q","K"];
  return shuffle(suits.flatMap(s => values.map(v => ({ suit: s, value: v, id: `${v}${s}` }))));
}

function deepCopyRules(rules) {
  const copy = {};
  for (const [k, v] of Object.entries(rules)) copy[k] = { ...v };
  return copy;
}

function applyBuddySystem(room, targets) {
  const seen = new Set(targets.map(t => t.id));
  const extra = [];
  for (const t of targets) {
    const buddyId = room.buddies[t.id];
    if (buddyId && !seen.has(buddyId)) {
      const buddy = room.players.find(p => p.id === buddyId);
      if (buddy) { seen.add(buddyId); extra.push({ id: buddyId, name: buddy.name, amount: t.amount }); }
    }
  }
  return [...targets, ...extra];
}

function getDoraemonPublicRoom(room) {
  return {
    code: room.code, host: room.host, phase: room.phase,
    players: room.players.map(p => ({ id: p.id, name: p.name, redirectCount: p.redirectCount || 0, disconnected: p.disconnected ?? false })),
    settings: { rules: room.settings.rules },
    drawnCount: room.drawnCount, totalCards: room.totalCards,
    activePlayerIdx: room.activePlayerIdx,
    currentCard: room.currentCard,
    buddies: room.buddies,
    silentPlayers: room.silentPlayers,
    kProgress: { count: room.kProgress.count },
    pendingEffect: room.pendingEffect
      ? { type: room.pendingEffect.type, gameType: room.pendingEffect.gameType || null, drinkTargets: room.pendingEffect.drinkTargets || [] }
      : null,
  };
}

function resolveCardEffect(room, card, drawerId) {
  const rule = room.settings.rules[card.value] || DORAEMON_DEFAULT_RULES[card.value];
  const effect = rule.effect;
  const drawerIdx = room.players.findIndex(p => p.id === drawerId);
  const drawer = room.players[drawerIdx];

  if (effect === "drink") {
    const targets = applyBuddySystem(room, [{ id: drawerId, name: drawer.name, amount: rule.amount }]);
    room.pendingEffect = { type: "drink", drinkTargets: targets };
    return { card, rule, effect, targets };
  }
  if (effect === "left_drink") {
    const lp = room.players[(drawerIdx - 1 + room.players.length) % room.players.length];
    const targets = applyBuddySystem(room, [{ id: lp.id, name: lp.name, amount: 1 }]);
    room.pendingEffect = { type: "drink", drinkTargets: targets };
    return { card, rule, effect, targets };
  }
  if (effect === "right_drink") {
    const rp = room.players[(drawerIdx + 1) % room.players.length];
    const targets = applyBuddySystem(room, [{ id: rp.id, name: rp.name, amount: 1 }]);
    room.pendingEffect = { type: "drink", drinkTargets: targets };
    return { card, rule, effect, targets };
  }
  if (effect === "redirect") {
    drawer.redirectCount = (drawer.redirectCount || 0) + 1;
    room.pendingEffect = null;
    return { card, rule, effect, targets: [] };
  }
  if (effect === "silence") {
    if (!room.silentPlayers.includes(drawerId)) room.silentPlayers.push(drawerId);
    room.pendingEffect = null;
    return { card, rule, effect, targets: [], silencedPlayer: { id: drawerId, name: drawer.name } };
  }
  if (effect === "buddy") {
    room.pendingEffect = { type: "pick_buddy", drawerId };
    return { card, rule, effect, targets: [], pendingAction: "pick_buddy" };
  }
  if (effect === "category" || effect === "seven_game" || effect === "copy_game") {
    room.pendingEffect = { type: "select_loser", gameType: effect, drawerId };
    return { card, rule, effect, targets: [], pendingAction: "select_loser", gameType: effect };
  }
  if (effect === "king_challenge") {
    room.kProgress.count++;
    room.kProgress.holders.push(drawerId);
    if (room.kProgress.count === 4) {
      const [what, where, how] = room.kProgress.parts;
      const kReveal = { what: what || "?", where: where || "?", how: how || "?", challengerName: drawer?.name };
      room.kProgress = { count: 0, parts: [null, null, null], holders: [] };
      room.pendingEffect = null;
      return { card, rule, effect, targets: [], kReveal };
    }
    const kNumber = room.kProgress.count;
    const prompts = ["ทำอะไร?", "ที่ไหน?", "ยังไง?"];
    io.to(drawerId).emit("doraemon_k_prompt", { kNumber, prompt: prompts[kNumber - 1] });
    room.pendingEffect = { type: "k_write", drawerId };
    return { card, rule, effect, targets: [], pendingAction: "k_write" };
  }
  room.pendingEffect = null;
  return { card, rule, effect, targets: [] };
}

// ---- win condition ----

function checkWin(room) {
  const alive = room.players.filter(p => p.alive);
  const wolves = alive.filter(p => p.role === "werewolf");
  const others = alive.filter(p => p.role !== "werewolf");
  if (wolves.length === 0) return { winner: "villagers", message: "ชาวบ้านชนะ! หมาป่าถูกกำจัดหมดแล้ว 🎉" };
  if (wolves.length >= others.length) return { winner: "werewolves", message: "หมาป่าชนะ! หมาป่ามีจำนวนเท่ากับหรือมากกว่าชาวบ้าน 🐺" };
  return null;
}

// ---- death chain (hunter → lover) ----

function killPlayer(room, playerId, reason, onDone) {
  const p = fp(room, playerId);
  if (!p || !p.alive) { onDone(room); return; }
  p.alive = false;
  broadcast(room, "player_died", { id: p.id, name: p.name, role: p.role, reason, room: getPublicRoom(room) });

  if (p.role === "hunter") {
    triggerHunterShoot(room, p.id, r => checkLoverDeath(r, p.id, onDone));
    return;
  }
  checkLoverDeath(room, p.id, onDone);
}

function checkLoverDeath(room, diedId, onDone) {
  if (!room.lovers) { onDone(room); return; }
  const [l1, l2] = room.lovers;
  const partnerId = l1 === diedId ? l2 : l2 === diedId ? l1 : null;
  if (!partnerId) { onDone(room); return; }
  const partner = fp(room, partnerId);
  if (!partner || !partner.alive) { onDone(room); return; }
  broadcast(room, "game_log", { msg: `💔 ${partner.name} สิ้นใจตายตามคนรัก` });
  killPlayer(room, partnerId, "heartbreak", onDone);
}

function triggerHunterShoot(room, hunterId, onDone) {
  const hunter = fp(room, hunterId);
  const targets = room.players.filter(p => p.alive).map(p => ({ id: p.id, name: p.name }));
  broadcast(room, "hunter_prompt", { hunterName: hunter.name });
  io.to(hunterId).emit("hunter_must_shoot", { targets });

  const dur = (room.settings.turnDuration || 25) * 1000;
  room.pendingHunter = {
    hunterId, onDone,
    timerHandle: setTimeout(() => {
      if (!room.pendingHunter) return;
      const pend = room.pendingHunter;
      room.pendingHunter = null;
      broadcast(room, "game_log", { msg: `🏹 ${hunter.name} ไม่ได้ยิงใคร (หมดเวลา)` });
      pend.onDone(room);
    }, dur),
  };

  // Bot hunter: auto-shoot after 2s
  if (room.bots?.has(hunterId)) {
    setTimeout(() => {
      if (!room.pendingHunter || room.pendingHunter.hunterId !== hunterId) return;
      const alive = room.players.filter(p => p.alive);
      clearTimeout(room.pendingHunter.timerHandle);
      const pend = room.pendingHunter;
      room.pendingHunter = null;
      if (alive.length === 0) { pend.onDone(room); return; }
      const target = alive[Math.floor(Math.random() * alive.length)];
      broadcast(room, "game_log", { msg: `🏹 ${hunter.name} (Bot) ยิง ${target.name}!` });
      killPlayer(room, target.id, "hunter_shot", r => {
        const win = checkWin(r); if (win) { endGame(r, win); return; }
        pend.onDone(r);
      });
    }, 2000);
  }
}

// ---- bot night logic ----

function scheduleBotAction(room, role, bots) {
  const delay = 2000 + Math.random() * 1000;
  setTimeout(() => {
    if (room.phase !== PHASES.NIGHT || room.nightSubPhase !== role) return;
    executeBotNightAction(room, role, bots[0]);
  }, delay);
}

function executeBotNightAction(room, role, bot) {
  const alive = room.players.filter(p => p.alive);

  if (role === "werewolf") {
    const targets = alive.filter(p => p.role !== "werewolf");
    if (targets.length === 0) { advanceNightTurn(room); return; }
    const target = targets[Math.floor(Math.random() * targets.length)];
    room.nightActions.kill = target.id;
    advanceNightTurn(room);

  } else if (role === "seer") {
    const unchecked = alive.filter(p => p.id !== bot.id && !room.seerCheckedIds.has(p.id));
    const pool = unchecked.length > 0 ? unchecked : alive.filter(p => p.id !== bot.id);
    if (pool.length === 0) { advanceNightTurn(room); return; }
    const target = pool[Math.floor(Math.random() * pool.length)];
    room.seerCheckedIds.add(target.id);
    room.nightActions.seerCheck = target.id;
    broadcast(room, "game_log", { msg: `🔮 นักทำนาย (Bot) ตรวจสอบผู้เล่น...` });
    advanceNightTurn(room);

  } else if (role === "witch") {
    const pot = room.witchPotions[bot.id] || { heal: true, poison: true };
    if (pot.heal && room.nightActions.kill && Math.random() < 0.5) {
      room.nightActions.witchSave = true;
      pot.heal = false;
    }
    if (pot.poison && !room.nightActions.witchSave && Math.random() < 0.3) {
      const poisonTargets = alive.filter(p => p.id !== bot.id && p.role !== "werewolf");
      if (poisonTargets.length > 0) {
        const target = poisonTargets[Math.floor(Math.random() * poisonTargets.length)];
        room.nightActions.witchPoison = target.id;
        pot.poison = false;
      }
    }
    room.witchPotions[bot.id] = pot;
    advanceNightTurn(room);

  } else if (role === "healer") {
    const targets = alive.filter(p => p.id !== room.healerLastProtected);
    const pool = targets.length > 0 ? targets : alive;
    if (pool.length === 0) { advanceNightTurn(room); return; }
    const target = pool[Math.floor(Math.random() * pool.length)];
    room.nightActions.healerProtect = target.id;
    advanceNightTurn(room);

  } else if (role === "cupid") {
    const candidates = alive.filter(p => p.id !== bot.id);
    if (candidates.length < 2) { advanceNightTurn(room); return; }
    const shuffled = shuffle(candidates);
    room.nightActions.cupidLovers = [shuffled[0].id, shuffled[1].id];
    advanceNightTurn(room);

  } else {
    advanceNightTurn(room);
  }
}

// ---- night system ----

function startNight(room) {
  room.nightNumber++;
  const isFirst = room.nightNumber === 1;
  const order = isFirst ? NIGHT_ORDER_FIRST : NIGHT_ORDER;
  const rolesInGame = new Set(room.players.map(p => p.role));
  room.nightQueue = order.filter(r => rolesInGame.has(r));
  room.nightSubPhase = null;
  room.nightActions = { kill: null, seerCheck: null, witchSave: false, witchPoison: null, healerProtect: null };
  room.aliveAtNightStart = new Set(room.players.filter(p => p.alive).map(p => p.id));
  room.phase = PHASES.NIGHT;
  broadcast(room, "night_started", { nightNumber: room.nightNumber, room: getPublicRoom(room) });
  advanceNightTurn(room);
}

function advanceNightTurn(room) {
  clearPhaseTimer(room);

  // Set room.lovers immediately when Cupid's sub-phase ends
  if (room.nightSubPhase === "cupid" && room.nightActions.cupidLovers) {
    room.lovers = room.nightActions.cupidLovers;
    const [l1id, l2id] = room.lovers;
    const l1 = fp(room, l1id), l2 = fp(room, l2id);
    if (l1 && l2) {
      io.to(l1id).emit("lover_reveal", { partnerName: l2.name });
      io.to(l2id).emit("lover_reveal", { partnerName: l1.name });
    }
  }

  if (room.nightQueue.length === 0) { processNight(room); return; }

  const role = room.nightQueue.shift();

  // skip if no alive actor
  if (role === "witch") {
    const w = aliveAs(room, "witch")[0];
    if (!w) { advanceNightTurn(room); return; }
    const pot = room.witchPotions[w.id] || { heal: true, poison: true };
    if (!pot.heal && !pot.poison) { advanceNightTurn(room); return; }
  } else if (aliveAs(room, role).length === 0) {
    advanceNightTurn(room); return;
  }

  room.nightSubPhase = role;
  const dur = room.settings.turnDuration || 25;
  broadcast(room, "night_turn", { role, duration: dur, message: NIGHT_MSGS[role] || `${role} ตื่นขึ้น`, room: getPublicRoom(room) });

  // send extra info to (human) witch and healer
  if (role === "witch") {
    const w = aliveAs(room, "witch")[0];
    const pot = room.witchPotions[w.id] || { heal: true, poison: true };
    const victim = room.nightActions.kill ? fp(room, room.nightActions.kill) : null;
    io.to(w.id).emit("witch_info", { victimName: victim?.name ?? null, potions: pot });
  }
  if (role === "healer") {
    aliveAs(room, "healer").forEach(h =>
      io.to(h.id).emit("healer_info", { lastProtected: room.healerLastProtected })
    );
  }

  startPhaseTimer(room);

  // Auto-process if actors for this role are all bots
  const botActors = aliveAs(room, role).filter(p => room.bots?.has(p.id));
  if (botActors.length > 0) scheduleBotAction(room, role, botActors);
}

const NIGHT_MSGS = {
  cupid:   "💘 Cupid ตื่นขึ้น... จับคู่คนรัก 2 คน",
  werewolf:"🐺 หมาป่าตื่นขึ้น... เลือกเหยื่อ",
  seer:    "🔮 นักทำนายตื่นขึ้น... ตรวจสอบผู้เล่น",
  witch:   "🧙‍♀️ แม่มดตื่นขึ้น... ตัดสินใจใช้ยา",
  healer:  "💉 หมอตื่นขึ้น... เลือกคนที่จะปกป้อง",
};

function processNight(room) {
  const { kill, witchSave, witchPoison, healerProtect } = room.nightActions;
  const deaths = [];

  if (kill) {
    const t = fp(room, kill);
    if (t?.alive) {
      const rrh = t.role === "red_riding_hood" && aliveAs(room, "hunter").length > 0;
      const healed = healerProtect === kill;
      const saved = witchSave;
      if (rrh) broadcast(room, "game_log", { msg: "🧕 Red Riding Hood รอดชีวิต (Hunter ยังมีชีวิตอยู่)" });
      else if (healed) broadcast(room, "game_log", { msg: "💉 เหยื่อได้รับการปกป้องจาก Healer" });
      else if (saved) broadcast(room, "game_log", { msg: "🧪 เหยื่อรอดชีวิตด้วยยารักษาของ Witch" });
      else deaths.push({ id: kill, reason: "wolf" });
    }
  }
  if (witchPoison) {
    const t = fp(room, witchPoison);
    if (t?.alive) deaths.push({ id: witchPoison, reason: "witch_poison" });
  }

  room.healerLastProtected = healerProtect || null;

  const unique = [...new Map(deaths.map(d => [d.id, d])).values()];
  processDeathChain(room, unique, 0, () => advanceNightToDay(room));
}

function processDeathChain(room, deaths, i, onDone) {
  if (i >= deaths.length) { onDone(); return; }
  const { id, reason } = deaths[i];
  const p = fp(room, id);
  if (!p || !p.alive) { processDeathChain(room, deaths, i + 1, onDone); return; }
  killPlayer(room, id, reason, r => processDeathChain(r, deaths, i + 1, onDone));
}

function advanceNightToDay(room) {
  room.phase = PHASES.DAY;
  room.nightSubPhase = null;
  const win = checkWin(room);
  if (win) { endGame(room, win); return; }
  const allDeadThisNight = room.players.filter(p => !p.alive && room.aliveAtNightStart?.has(p.id));
  const names = allDeadThisNight.map(p => p.name);
  const msg = names.length > 0
    ? `รุ่งเช้าแล้ว... ผู้เสียชีวิต: ${names.join(", ")}`
    : "รุ่งเช้าแล้ว... ไม่มีใครเสียชีวิตคืนนี้ 🙏";
  broadcast(room, "day_started", {
    phase: PHASES.DAY, message: msg,
    deaths: allDeadThisNight.map(p => ({ id: p.id, name: p.name })),
    room: getPublicRoom(room),
  });
  startPhaseTimer(room);
}

// ---- vote system ----

function startVote(room) {
  clearPhaseTimer(room);
  room.phase = PHASES.VOTE;
  room.votes = {};
  broadcast(room, "phase_changed", { phase: PHASES.VOTE, message: "เริ่มการโหวต! ทุกคนเลือกคนที่สงสัย", room: getPublicRoom(room) });
  startPhaseTimer(room);

  // Schedule bot votes (3–5s delay per bot)
  room.players.filter(p => p.alive && room.bots?.has(p.id)).forEach(bot => {
    setTimeout(() => {
      if (room.phase !== PHASES.VOTE || room.votes[bot.id]) return;
      const targets = room.players.filter(p => p.alive && p.id !== bot.id);
      if (targets.length === 0) return;
      const target = targets[Math.floor(Math.random() * targets.length)];
      room.votes[bot.id] = target.id;
      const aliveCount = room.players.filter(p => p.alive).length;
      broadcast(room, "vote_update", { votesIn: Object.keys(room.votes).length, total: aliveCount });
      if (Object.keys(room.votes).length >= aliveCount) resolveVoteAndAdvance(room);
    }, 3000 + Math.random() * 2000);
  });
}

function resolveVoteAndAdvance(room) {
  clearPhaseTimer(room);
  const tally = {};
  const mayor = room.players.find(p => p.role === "mayor" && p.alive);
  for (const [voterId, targetId] of Object.entries(room.votes)) {
    const w = mayor && voterId === mayor.id ? 2 : 1;
    tally[targetId] = (tally[targetId] || 0) + w;
  }
  let max = 0, lynched = null, tie = false;
  for (const [tid, cnt] of Object.entries(tally)) {
    if (cnt > max) { max = cnt; lynched = tid; tie = false; }
    else if (cnt === max) { tie = true; lynched = null; }
  }
  const target = lynched ? fp(room, lynched) : null;
  const lynchedMsg = target
    ? `${target.name} ถูกประชาทัณฑ์! บทบาท: ${target.role}`
    : tie ? "คะแนนเสมอกัน ไม่มีการประหาร" : "ไม่มีการประหาร";
  broadcast(room, "vote_result", {
    message: lynchedMsg,
    lynchedPlayer: target ? { id: target.id, name: target.name, role: target.role } : null,
    room: getPublicRoom(room),
  });
  if (target) {
    killPlayer(room, target.id, "vote", r => {
      const win = checkWin(r); if (win) { endGame(r, win); return; } startNight(r);
    });
  } else {
    const win = checkWin(room); if (win) { endGame(room, win); return; } startNight(room);
  }
}

// ---- timers ----

function getTimerDuration(room) {
  if (room.phase === PHASES.NIGHT) return room.settings.turnDuration || 25;
  if (room.phase === PHASES.DAY)   return room.settings.dayDuration || 120;
  if (room.phase === PHASES.VOTE)  return room.settings.voteDuration || 60;
  return null;
}

function startPhaseTimer(room) {
  clearPhaseTimer(room);
  const dur = getTimerDuration(room);
  if (!dur) return;
  broadcast(room, "phase_timer_start", { duration: dur, phase: room.phase, subPhase: room.nightSubPhase });
  room.phaseTimerHandle = setTimeout(() => { room.phaseTimerHandle = null; onTimerExpired(room); }, dur * 1000);
}

function clearPhaseTimer(room) {
  if (room.phaseTimerHandle) { clearTimeout(room.phaseTimerHandle); room.phaseTimerHandle = null; }
}

function onTimerExpired(room) {
  if (room.phase === PHASES.NIGHT)  advanceNightTurn(room);
  else if (room.phase === PHASES.DAY)  startVote(room);
  else if (room.phase === PHASES.VOTE) resolveVoteAndAdvance(room);
}

function endGame(room, { winner, message }) {
  clearPhaseTimer(room);
  room.phase = PHASES.ENDED;
  broadcast(room, "game_over", {
    winner, message,
    players: room.players.map(p => ({ id: p.id, name: p.name, role: p.role, alive: p.alive })),
  });
  console.log(`[game] ห้อง ${room.code} จบเกม — ${winner} ชนะ`);
  setTimeout(() => { delete rooms[room.code]; }, 60_000);
}

// ---- socket handlers ----

io.on("connection", socket => {
  console.log(`[connect] ${socket.id}`);

  socket.on("create_room", ({ playerName }, cb) => {
    if (!playerName?.trim()) return cb({ error: "ต้องระบุชื่อผู้เล่น" });
    const code = generateRoomCode();
    rooms[code] = {
      code, host: socket.id, phase: PHASES.LOBBY,
      players: [{ id: socket.id, name: playerName.trim(), alive: true, role: null }],
      votes: {}, settings: { ...DEFAULT_SETTINGS },
      phaseTimerHandle: null, pendingHunter: null,
      nightNumber: 0, nightQueue: [], nightSubPhase: null, nightActions: {},
      witchPotions: {}, healerLastProtected: null, lovers: null,
      bots: new Set(), botCount: 0, seerCheckedIds: new Set(),
    };
    socket.join(code); socket.data.roomCode = code;
    cb({ roomCode: code, room: getPublicRoom(rooms[code]) });
  });

  socket.on("join_room", ({ roomCode, playerName }, cb) => {
    if (!playerName?.trim()) return cb({ error: "ต้องระบุชื่อผู้เล่น" });
    const room = rooms[roomCode];
    if (!room) return cb({ error: "ไม่พบห้องนี้" });
    if (room.phase !== PHASES.LOBBY) return cb({ error: "เกมเริ่มแล้ว" });
    if (room.players.length >= MAX_PLAYERS) return cb({ error: `ห้องเต็ม (สูงสุด ${MAX_PLAYERS} คน)` });
    if (room.players.find(p => p.name === playerName.trim())) return cb({ error: "ชื่อนี้ถูกใช้ไปแล้ว" });
    room.players.push({ id: socket.id, name: playerName.trim(), alive: true, role: null });
    socket.join(roomCode); socket.data.roomCode = roomCode;
    broadcast(room, "room_updated", getPublicRoom(room));
    if (room.settings.selectedRoles) {
      io.to(socket.id).emit("lobby_settings_changed", { selectedRoles: room.settings.selectedRoles, playerCount: room.players.length });
    }
    cb({ room: getPublicRoom(room) });
  });

  socket.on("rejoin_room", ({ roomCode, playerName }, cb) => {
    const room = rooms[roomCode];
    if (!room) return cb({ error: "ไม่พบห้องนี้" });
    const player = room.players.find(p => p.name === playerName && p.disconnected);
    if (!player) return cb({ error: "ไม่พบผู้เล่นที่ตัดการเชื่อมต่อ" });

    clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
    const oldId = player.id;
    player.id = socket.id;
    player.disconnected = false;

    // Transfer all ID references
    if (room.witchPotions[oldId]) { room.witchPotions[socket.id] = room.witchPotions[oldId]; delete room.witchPotions[oldId]; }
    if (room.host === oldId) room.host = socket.id;
    if (room.pendingHunter?.hunterId === oldId) room.pendingHunter.hunterId = socket.id;
    if (room.lovers) room.lovers = room.lovers.map(id => id === oldId ? socket.id : id);
    if (room.votes[oldId]) { room.votes[socket.id] = room.votes[oldId]; delete room.votes[oldId]; }
    for (const [vid, tid] of Object.entries(room.votes)) {
      if (tid === oldId) room.votes[vid] = socket.id;
    }
    for (const key of ["kill","seerCheck","witchPoison","healerProtect"]) {
      if (room.nightActions[key] === oldId) room.nightActions[key] = socket.id;
    }

    socket.join(roomCode);
    socket.data.roomCode = roomCode;

    // Re-send private info
    if (player.role === "werewolf") {
      const teammates = room.players.filter(p => p.role === "werewolf" && p.id !== socket.id).map(p => ({ id: p.id, name: p.name }));
      io.to(socket.id).emit("wolf_team", { teammates });
    }
    if (room.phase === PHASES.NIGHT && room.nightSubPhase === "witch" && player.role === "witch") {
      const victim = room.nightActions.kill ? fp(room, room.nightActions.kill) : null;
      io.to(socket.id).emit("witch_info", { victimName: victim?.name ?? null, potions: room.witchPotions[socket.id] });
    }
    if (room.pendingHunter?.hunterId === socket.id) {
      const targets = room.players.filter(p => p.alive).map(p => ({ id: p.id, name: p.name }));
      io.to(socket.id).emit("hunter_must_shoot", { targets });
    }

    broadcast(room, "player_reconnected", { name: player.name, room: getPublicRoom(room) });
    cb({
      room: getPublicRoom(room),
      role: player.role,
      phase: room.phase,
      nightSubPhase: room.nightSubPhase,
      witchPotions: player.role === "witch" ? room.witchPotions[socket.id] : undefined,
      healerLastProtected: player.role === "healer" ? room.healerLastProtected : undefined,
      isHost: room.host === socket.id,
    });
  });

  socket.on("start_game", ({ settings } = {}, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return cb?.({ error: "ไม่พบห้อง" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if (room.phase !== PHASES.LOBBY) return cb?.({ error: "เกมเริ่มแล้ว" });
    if (room.players.length < MIN_PLAYERS) return cb?.({ error: `ต้องมีอย่างน้อย ${MIN_PLAYERS} คน` });
    if (!ROLE_POOLS[room.players.length]) return cb?.({ error: `ไม่รองรับ ${room.players.length} คน` });
    if (settings) {
      room.settings = {
        ...room.settings,
        dayDuration:  Math.max(30,  Math.min(300, settings.dayDuration  ?? 120)),
        voteDuration: Math.max(15,  Math.min(120, settings.voteDuration ?? 60)),
        turnDuration: Math.max(10,  Math.min(60,  settings.turnDuration ?? 25)),
      };
    }

    // Build role pool (custom or default)
    let pool = ROLE_POOLS[room.players.length];
    if (settings?.customRoles?.length > 0) {
      const custom = buildCustomRolePool(room.players.length, settings.customRoles);
      if (custom) pool = custom;
    }

    room.seerCheckedIds = new Set();
    const roles = shuffle(pool);
    room.players.forEach((p, i) => { p.role = roles[i]; });
    room.players.forEach(p => { if (p.role === "witch") room.witchPotions[p.id] = { heal: true, poison: true }; });
    room.players.forEach(p => { if (!room.bots.has(p.id)) io.to(p.id).emit("role_assigned", { role: p.role }); });
    const wolves = room.players.filter(p => p.role === "werewolf").map(p => ({ id: p.id, name: p.name }));
    wolves.filter(w => !room.bots.has(w.id)).forEach(w =>
      io.to(w.id).emit("wolf_team", { teammates: wolves.filter(m => m.id !== w.id) })
    );
    broadcast(room, "game_started", { room: getPublicRoom(room) });
    cb?.({ success: true });
    console.log(`[game] ${room.code} เริ่ม (${room.players.length} คน, ${room.bots.size} บอท)`);
    setTimeout(() => startNight(room), 1500);
  });

  socket.on("update_lobby_settings", ({ selectedRoles } = {}, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return cb?.({ error: "ไม่พบห้อง" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if (room.phase !== PHASES.LOBBY) return cb?.({ error: "เกมเริ่มแล้ว" });
    if (!Array.isArray(selectedRoles)) return cb?.({ error: "รูปแบบไม่ถูกต้อง" });
    room.settings.selectedRoles = selectedRoles;
    broadcast(room, "lobby_settings_changed", { selectedRoles, playerCount: room.players.length });
    cb?.({ selectedRoles });
  });

  socket.on("add_bot", (_, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return cb?.({ error: "ไม่พบห้อง" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if (room.phase !== PHASES.LOBBY) return cb?.({ error: "เกมเริ่มแล้ว" });
    if (room.players.length >= MAX_PLAYERS) return cb?.({ error: `ห้องเต็ม (สูงสุด ${MAX_PLAYERS} คน)` });
    room.botCount++;
    const botId = `bot_${room.botCount}`;
    room.bots.add(botId);
    room.players.push({ id: botId, name: `Bot ${room.botCount}`, alive: true, role: null, isBot: true });
    broadcast(room, "room_updated", getPublicRoom(room));
    cb?.({ room: getPublicRoom(room) });
  });

  socket.on("remove_bot", (_, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room) return cb?.({ error: "ไม่พบห้อง" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if (room.phase !== PHASES.LOBBY) return cb?.({ error: "เกมเริ่มแล้ว" });
    const botIds = [...room.bots];
    if (botIds.length === 0) return cb?.({ error: "ไม่มี bot" });
    const lastBotId = botIds[botIds.length - 1];
    room.bots.delete(lastBotId);
    const idx = room.players.findIndex(p => p.id === lastBotId);
    if (idx !== -1) room.players.splice(idx, 1);
    broadcast(room, "room_updated", getPublicRoom(room));
    cb?.({ room: getPublicRoom(room) });
  });

  // ---- night actions ----

  socket.on("night_kill", ({ targetId }, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.phase !== PHASES.NIGHT || room.nightSubPhase !== "werewolf") return cb?.({ error: "ไม่ใช่เวลาของหมาป่า" });
    const me = fp(room, socket.id);
    if (!me || me.role !== "werewolf" || !me.alive) return cb?.({ error: "เฉพาะหมาป่าที่มีชีวิต" });
    const t = fp(room, targetId);
    if (!t || !t.alive || t.role === "werewolf") return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
    room.nightActions.kill = targetId;
    cb?.({ success: true });
    advanceNightTurn(room);
  });

  socket.on("seer_check", ({ targetId }, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.phase !== PHASES.NIGHT || room.nightSubPhase !== "seer") return cb?.({ error: "ไม่ใช่เวลาของนักทำนาย" });
    const me = fp(room, socket.id);
    if (!me || me.role !== "seer" || !me.alive) return cb?.({ error: "เฉพาะนักทำนายที่มีชีวิต" });
    const t = fp(room, targetId);
    if (!t || !t.alive || targetId === socket.id) return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
    room.nightActions.seerCheck = targetId;
    io.to(socket.id).emit("seer_result", { targetName: t.name, role: t.role });
    cb?.({ success: true });
    advanceNightTurn(room);
  });

  socket.on("witch_action", ({ save = false, poisonTargetId = null } = {}, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.phase !== PHASES.NIGHT || room.nightSubPhase !== "witch") return cb?.({ error: "ไม่ใช่เวลาของ Witch" });
    const me = fp(room, socket.id);
    if (!me || me.role !== "witch" || !me.alive) return cb?.({ error: "เฉพาะ Witch ที่มีชีวิต" });
    const pot = room.witchPotions[socket.id] || { heal: true, poison: true };
    if (save) {
      if (!pot.heal) return cb?.({ error: "ยารักษาหมดแล้ว" });
      if (!room.nightActions.kill) return cb?.({ error: "ไม่มีเหยื่อให้รักษา" });
      room.nightActions.witchSave = true;
      pot.heal = false;
    }
    if (poisonTargetId) {
      if (!pot.poison) return cb?.({ error: "ยาพิษหมดแล้ว" });
      const t = fp(room, poisonTargetId);
      if (!t || !t.alive) return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
      room.nightActions.witchPoison = poisonTargetId;
      pot.poison = false;
    }
    room.witchPotions[socket.id] = pot;
    cb?.({ success: true });
    advanceNightTurn(room);
  });

  socket.on("healer_protect", ({ targetId }, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.phase !== PHASES.NIGHT || room.nightSubPhase !== "healer") return cb?.({ error: "ไม่ใช่เวลาของ Healer" });
    const me = fp(room, socket.id);
    if (!me || me.role !== "healer" || !me.alive) return cb?.({ error: "เฉพาะ Healer ที่มีชีวิต" });
    if (targetId === room.healerLastProtected) return cb?.({ error: "ห้ามปกป้องคนเดิม 2 คืนติดกัน" });
    const t = fp(room, targetId);
    if (!t || !t.alive) return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
    room.nightActions.healerProtect = targetId;
    cb?.({ success: true });
    advanceNightTurn(room);
  });

  socket.on("cupid_link", ({ player1Id, player2Id }, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.phase !== PHASES.NIGHT || room.nightSubPhase !== "cupid") return cb?.({ error: "ไม่ใช่เวลาของ Cupid" });
    const me = fp(room, socket.id);
    if (!me || me.role !== "cupid" || !me.alive) return cb?.({ error: "เฉพาะ Cupid ที่มีชีวิต" });
    if (player1Id === player2Id) return cb?.({ error: "ต้องเลือก 2 คนที่ต่างกัน" });
    const p1 = fp(room, player1Id), p2 = fp(room, player2Id);
    if (!p1?.alive || !p2?.alive) return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
    room.nightActions.cupidLovers = [player1Id, player2Id];
    cb?.({ success: true });
    advanceNightTurn(room);
  });

  socket.on("hunter_shoot", ({ targetId }, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room?.pendingHunter || room.pendingHunter.hunterId !== socket.id) return cb?.({ error: "ยิงไม่ได้ตอนนี้" });
    if (targetId === "_pass") {
      clearTimeout(room.pendingHunter.timerHandle);
      const pend = room.pendingHunter;
      room.pendingHunter = null;
      const hunter = fp(room, socket.id);
      broadcast(room, "game_log", { msg: `🏹 ${hunter?.name ?? "Hunter"} เลือกไม่ยิงใคร` });
      pend.onDone(room);
      return cb?.({ success: true });
    }
    const t = fp(room, targetId);
    if (!t?.alive) return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
    clearTimeout(room.pendingHunter.timerHandle);
    const pend = room.pendingHunter;
    room.pendingHunter = null;
    broadcast(room, "game_log", { msg: `🏹 Hunter ยิง ${t.name}!` });
    killPlayer(room, targetId, "hunter_shot", r => {
      const win = checkWin(r); if (win) { endGame(r, win); return; }
      pend.onDone(r);
    });
    cb?.({ success: true });
  });

  // ---- vote ----

  socket.on("vote", ({ targetId }, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.phase !== PHASES.VOTE) return cb?.({ error: "ยังไม่ถึงเวลาโหวต" });
    const voter = fp(room, socket.id);
    if (!voter?.alive) return cb?.({ error: "ไม่สามารถโหวตได้" });
    if (room.votes[socket.id]) return cb?.({ error: "โหวตไปแล้ว" });
    const t = fp(room, targetId);
    if (!t?.alive) return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
    room.votes[socket.id] = targetId;
    const aliveCount = room.players.filter(p => p.alive).length;
    broadcast(room, "vote_update", { votesIn: Object.keys(room.votes).length, total: aliveCount });
    if (Object.keys(room.votes).length >= aliveCount) resolveVoteAndAdvance(room);
    cb?.({ success: true });
  });

  socket.on("skip_phase", (_, cb) => {
    const room = rooms[socket.data.roomCode];
    if (!room || room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if ([PHASES.LOBBY, PHASES.ENDED].includes(room.phase)) return cb?.({ error: "ไม่สามารถ skip" });
    clearPhaseTimer(room);
    onTimerExpired(room);
    cb?.({ success: true });
  });

  // ---- Doraemon socket handlers ----

  socket.on("doraemon_create", ({ playerName } = {}, cb) => {
    if (!playerName?.trim()) return cb?.({ error: "ต้องระบุชื่อผู้เล่น" });
    const code = generateDoraemonRoomCode();
    doraemonRooms[code] = {
      code, host: socket.id, phase: "lobby",
      players: [{ id: socket.id, name: playerName.trim(), redirectCount: 0 }],
      settings: { rules: deepCopyRules(DORAEMON_DEFAULT_RULES) },
      deck: [], drawnCount: 0, totalCards: 52,
      activePlayerIdx: 0, currentCard: null, pendingEffect: null,
      buddies: {}, silentPlayers: [],
      kProgress: { count: 0, parts: [null, null, null], holders: [] },
    };
    socket.join(code);
    socket.data.doraemonRoomCode = code;
    cb?.({ room: getDoraemonPublicRoom(doraemonRooms[code]) });
  });

  socket.on("doraemon_join", ({ roomCode, playerName } = {}, cb) => {
    if (!playerName?.trim()) return cb?.({ error: "ต้องระบุชื่อผู้เล่น" });
    const room = doraemonRooms[roomCode?.toUpperCase()];
    if (!room) return cb?.({ error: "ไม่พบห้องนี้" });
    if (room.phase !== "lobby") return cb?.({ error: "เกมเริ่มแล้ว" });
    if (room.players.find(p => p.name === playerName.trim())) return cb?.({ error: "ชื่อนี้ถูกใช้ไปแล้ว" });
    room.players.push({ id: socket.id, name: playerName.trim(), redirectCount: 0 });
    socket.join(roomCode.toUpperCase());
    socket.data.doraemonRoomCode = roomCode.toUpperCase();
    io.to(room.code).emit("doraemon_room_updated", getDoraemonPublicRoom(room));
    cb?.({ room: getDoraemonPublicRoom(room) });
  });

  socket.on("doraemon_request_state", (_, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room) return cb?.({ error: "ไม่พบห้อง" });
    cb?.({ room: getDoraemonPublicRoom(room) });
  });

  socket.on("doraemon_update_rules", ({ rules } = {}, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room) return cb?.({ error: "ไม่พบห้อง" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if (room.phase !== "lobby") return cb?.({ error: "เกมเริ่มแล้ว" });
    if (!rules || typeof rules !== "object") return cb?.({ error: "รูปแบบไม่ถูกต้อง" });
    for (const [k, v] of Object.entries(rules)) {
      if (room.settings.rules[k]) {
        if (typeof v.text === "string") room.settings.rules[k].text = v.text;
        if (typeof v.amount === "number" && v.amount >= 1) room.settings.rules[k].amount = v.amount;
      }
    }
    io.to(room.code).emit("doraemon_room_updated", getDoraemonPublicRoom(room));
    cb?.({ success: true });
  });

  socket.on("doraemon_start", (_, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room) return cb?.({ error: "ไม่พบห้อง" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if (room.phase !== "lobby") return cb?.({ error: "เกมเริ่มแล้ว" });
    if (room.players.length < 2) return cb?.({ error: "ต้องมีอย่างน้อย 2 คน" });
    room.deck = createDeck();
    room.phase = "playing";
    io.to(room.code).emit("doraemon_game_started", { room: getDoraemonPublicRoom(room) });
    cb?.({ success: true });
  });

  socket.on("doraemon_draw", (_, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room || room.phase !== "playing") return cb?.({ error: "ไม่อยู่ในเกม" });
    if (room.players[room.activePlayerIdx]?.id !== socket.id) return cb?.({ error: "ไม่ใช่ตาของคุณ" });
    if (room.pendingEffect) return cb?.({ error: "ยังมีผลไพ่ค้างอยู่" });
    if (room.deck.length === 0) return cb?.({ error: "ไพ่หมดแล้ว" });
    const card = room.deck.pop();
    room.drawnCount++;
    room.currentCard = card;
    const result = resolveCardEffect(room, card, socket.id);
    if (result.kReveal) {
      io.to(room.code).emit("doraemon_k_revealed", { ...result.kReveal, room: getDoraemonPublicRoom(room) });
    } else {
      io.to(room.code).emit("doraemon_card_drawn", { ...result, room: getDoraemonPublicRoom(room) });
    }
    cb?.({ success: true });
  });

  socket.on("doraemon_pick_buddy", ({ buddyId } = {}, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room || room.phase !== "playing") return cb?.({ error: "ไม่อยู่ในเกม" });
    if (!room.pendingEffect || room.pendingEffect.type !== "pick_buddy") return cb?.({ error: "ไม่มี pending buddy" });
    if (room.pendingEffect.drawerId !== socket.id) return cb?.({ error: "ไม่ใช่ตาของคุณ" });
    if (buddyId === socket.id) return cb?.({ error: "ไม่สามารถเลือกตัวเองเป็นบัดดี้" });
    const buddy = room.players.find(p => p.id === buddyId);
    if (!buddy) return cb?.({ error: "ไม่พบผู้เล่น" });
    const oldA = room.buddies[socket.id], oldB = room.buddies[buddyId];
    if (oldA) delete room.buddies[oldA];
    if (oldB) delete room.buddies[oldB];
    room.buddies[socket.id] = buddyId;
    room.buddies[buddyId] = socket.id;
    room.pendingEffect = null;
    const drawer = room.players.find(p => p.id === socket.id);
    io.to(room.code).emit("doraemon_buddy_set", { p1Name: drawer?.name, p2Name: buddy.name, room: getDoraemonPublicRoom(room) });
    cb?.({ success: true });
  });

  socket.on("doraemon_k_write", ({ text } = {}, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room || room.phase !== "playing") return cb?.({ error: "ไม่อยู่ในเกม" });
    if (!room.pendingEffect || room.pendingEffect.type !== "k_write") return cb?.({ error: "ไม่มี pending K write" });
    if (room.pendingEffect.drawerId !== socket.id) return cb?.({ error: "ไม่ใช่ผู้ถือ K" });
    const holderIdx = room.kProgress.holders.indexOf(socket.id);
    if (holderIdx !== -1 && holderIdx < 3) room.kProgress.parts[holderIdx] = text?.trim() || "?";
    room.pendingEffect = null;
    room.currentCard = null;
    room.activePlayerIdx = (room.activePlayerIdx + 1) % room.players.length;
    if (room.deck.length === 0) {
      room.phase = "ended";
      io.to(room.code).emit("doraemon_game_ended", { room: getDoraemonPublicRoom(room) });
    } else {
      io.to(room.code).emit("doraemon_turn_changed", { room: getDoraemonPublicRoom(room) });
    }
    cb?.({ success: true });
  });

  socket.on("doraemon_use_redirect", ({ targetId } = {}, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room || room.phase !== "playing") return cb?.({ error: "ไม่อยู่ในเกม" });
    const player = room.players.find(p => p.id === socket.id);
    if (!player || (player.redirectCount || 0) <= 0) return cb?.({ error: "ไม่มี redirect token" });
    if (!room.pendingEffect || room.pendingEffect.type !== "drink") return cb?.({ error: "ไม่มี drink targets" });
    const isInTargets = room.pendingEffect.drinkTargets.find(t => t.id === socket.id);
    if (!isInTargets) return cb?.({ error: "คุณไม่ได้อยู่ในรายการดื่ม" });
    const target = room.players.find(p => p.id === targetId);
    if (!target || targetId === socket.id) return cb?.({ error: "เป้าหมายไม่ถูกต้อง" });
    player.redirectCount--;
    const swapped = room.pendingEffect.drinkTargets.map(t =>
      t.id === socket.id ? { id: targetId, name: target.name, amount: t.amount } : t
    );
    const seen = new Set();
    const deduped = swapped.filter(t => seen.has(t.id) ? false : seen.add(t.id));
    room.pendingEffect.drinkTargets = applyBuddySystem(room, deduped);
    io.to(room.code).emit("doraemon_drink_updated", { targets: room.pendingEffect.drinkTargets, room: getDoraemonPublicRoom(room) });
    cb?.({ success: true });
  });

  socket.on("doraemon_select_loser", ({ loserId } = {}, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room || room.phase !== "playing") return cb?.({ error: "ไม่อยู่ในเกม" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    if (!room.pendingEffect || room.pendingEffect.type !== "select_loser") return cb?.({ error: "ไม่มี pending loser" });
    const loser = room.players.find(p => p.id === loserId);
    if (!loser) return cb?.({ error: "ไม่พบผู้เล่น" });
    const targets = applyBuddySystem(room, [{ id: loserId, name: loser.name, amount: 1 }]);
    room.pendingEffect = { type: "drink", drinkTargets: targets };
    io.to(room.code).emit("doraemon_drink_resolved", { targets, room: getDoraemonPublicRoom(room) });
    cb?.({ success: true });
  });

  socket.on("doraemon_silence_violated", ({ violatorId } = {}, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room || room.phase !== "playing") return cb?.({ error: "ไม่อยู่ในเกม" });
    if (room.host !== socket.id) return cb?.({ error: "เฉพาะ host" });
    const violator = room.players.find(p => p.id === violatorId);
    if (!violator) return cb?.({ error: "ไม่พบผู้เล่น" });
    const targets = applyBuddySystem(room, [{ id: violatorId, name: violator.name, amount: 1 }]);
    io.to(room.code).emit("doraemon_drink_resolved", { targets, room: getDoraemonPublicRoom(room) });
    cb?.({ success: true });
  });

  socket.on("doraemon_next_turn", (_, cb) => {
    const room = doraemonRooms[socket.data.doraemonRoomCode];
    if (!room || room.phase !== "playing") return cb?.({ error: "ไม่อยู่ในเกม" });
    const activePlayer = room.players[room.activePlayerIdx];
    if (activePlayer?.id !== socket.id && room.host !== socket.id) return cb?.({ error: "เฉพาะ active player หรือ host" });
    const pe = room.pendingEffect;
    if (pe && pe.type !== "drink") return cb?.({ error: "ยังมีผลไพ่ค้างอยู่" });
    room.pendingEffect = null;
    room.currentCard = null;
    room.activePlayerIdx = (room.activePlayerIdx + 1) % room.players.length;
    if (room.deck.length === 0) {
      room.phase = "ended";
      io.to(room.code).emit("doraemon_game_ended", { room: getDoraemonPublicRoom(room) });
    } else {
      io.to(room.code).emit("doraemon_turn_changed", { room: getDoraemonPublicRoom(room) });
    }
    cb?.({ success: true });
  });

  // ---- disconnect ----

  socket.on("disconnect", () => {
    // Doraemon disconnect
    const droom = doraemonRooms[socket.data.doraemonRoomCode];
    if (droom) {
      const dIdx = droom.players.findIndex(p => p.id === socket.id);
      if (dIdx !== -1) {
        if (droom.phase === "lobby") {
          droom.players.splice(dIdx, 1);
          if (droom.players.length === 0) { delete doraemonRooms[droom.code]; }
          else {
            if (droom.host === socket.id) droom.host = droom.players[0].id;
            io.to(droom.code).emit("doraemon_room_updated", getDoraemonPublicRoom(droom));
          }
        } else {
          const dplayer = droom.players[dIdx];
          dplayer.disconnected = true;
          io.to(droom.code).emit("doraemon_room_updated", getDoraemonPublicRoom(droom));
          dplayer.disconnectTimer = setTimeout(() => {
            const idx2 = droom.players.indexOf(dplayer);
            if (idx2 !== -1) droom.players.splice(idx2, 1);
            if (droom.players.length === 0) { delete doraemonRooms[droom.code]; return; }
            if (droom.host === socket.id) droom.host = droom.players[0].id;
            io.to(droom.code).emit("doraemon_room_updated", getDoraemonPublicRoom(droom));
          }, 30_000);
        }
      }
    }

    const room = rooms[socket.data.roomCode];
    if (!room) return;
    if (room.bots?.has(socket.id)) return; // bots have no socket
    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    if (room.phase === PHASES.LOBBY) {
      // In lobby: remove immediately
      const idx = room.players.indexOf(player);
      room.players.splice(idx, 1);
      if (room.players.length === 0) { clearPhaseTimer(room); delete rooms[room.code]; return; }
      if (room.host === socket.id) { room.host = room.players[0].id; broadcast(room, "host_changed", { newHost: room.host }); }
      broadcast(room, "player_left", { name: player.name, room: getPublicRoom(room) });
      return;
    }

    // In-game: 30s grace period
    player.disconnected = true;
    broadcast(room, "player_disconnected", { name: player.name, room: getPublicRoom(room) });
    player.disconnectTimer = setTimeout(() => {
      const idx = room.players.indexOf(player);
      if (idx !== -1) room.players.splice(idx, 1);
      if (room.players.length === 0) { clearPhaseTimer(room); delete rooms[room.code]; return; }
      if (room.host === socket.id) { room.host = room.players[0].id; broadcast(room, "host_changed", { newHost: room.host }); }
      broadcast(room, "player_left", { name: player.name, room: getPublicRoom(room) });
    }, 30_000);
  });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "client/dist/index.html"));
});

server.listen(PORT, () => console.log(`Werewolf server running on port ${PORT}`));

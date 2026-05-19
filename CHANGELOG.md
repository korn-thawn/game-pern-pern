# Changelog

All notable changes to this project will be documented in this file.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [1.1.1] - 2026-05-19

### Fixed
- Serve React static build from Express so Render deployment no longer returns 404
- SPA catch-all route added so React Router deep links work on production
- Socket.io URL now uses same-origin on production (was hardcoded to localhost)

### Build
- Added `npm run build` script (`cd client && npm install && npm run build`) for Render

---

## [1.1.0] - 2026-05-19

### Added
- **Doraemon card game** (2+ players, 52-card deck)
  - Card effects: drink (A–4), buddy (5), category game (6), seven game (7), redirect token (8), left/right drink (9–10), copy game (J), silence (Q), K challenge (K)
  - Buddy system: bidirectional pair, both drink when either is targeted
  - Redirect token: trade your drink to another player once per token
  - K challenge: K1–3 holders write secretly, K4 reveals all three parts
  - Mini-games (6, 7, J): show rules text, players resolve physically
  - Silence (Q): host reports violations, violator drinks
  - Customizable rules per card value before game starts (text + drink amount)
  - Deck progress indicator (X/52 cards drawn)
  - Game log with timestamps
  - Disconnect grace period (30s) during play

---

## [1.0.0] - 2026-05-19

### Added
- **Werewolf multiplayer game** (6–12 players)
  - Roles: Werewolf, Seer, Villager, Witch, Healer, Hunter, Mayor, Cupid, Red Riding Hood
  - Night phase queue system with per-role timers
  - Day discussion + voting phase with tie handling
  - Mayor double-vote, Hunter last-shot, Lover death chain, Red Riding Hood immunity
  - Witch heal + poison potions (one use each)
  - Healer protection (no repeat on same player)
  - Cupid lover pair on first night
- **Role selection in Lobby**: host picks optional roles before start (slots calculated from player count)
- **Smart bots**: auto-act during night phases and voting; wolf avoids teammates, seer prefers unchecked players
- **Auto-rejoin on refresh**: 30s grace period + localStorage session restore
- **Host controls**: skip phase, bot add/remove, room code copy
- Real-time player grid with alive/dead/disconnected status
- Role card reveal modal with ability, goal, and tip
- Phase timer with urgent animation
- Game log with event history

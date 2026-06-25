/* ═══════════════════════════════════════════════════════════════════
   CarromBoard.jsx — Full Carrom Board Game (Single React Component)
   Physics · AI Bot (3 levels) · 2-Player Local · Touch + Mouse
   ═══════════════════════════════════════════════════════════════════ */

const { useState, useRef, useEffect, useCallback } = React;

// ────────────────────────── CONSTANTS ──────────────────────────
const BOARD_LOGICAL = 600;            // logical board size (square)
const BORDER       = 50;              // wooden border width
const SURFACE      = BOARD_LOGICAL - BORDER * 2; // playing area
const POCKET_R     = 22;              // pocket hole radius
const COIN_R       = 13;              // coin radius
const QUEEN_R      = 13;
const STRIKER_R    = 16;              // striker is slightly larger
const FRICTION     = 0.982;           // per-frame friction multiplier
const RESTITUTION  = 0.75;           // wall + coin bounce factor
const MIN_VEL      = 0.15;           // below this → stop
const MAX_POWER    = 22;             // max shoot speed
const STRIKER_Y_P1 = BORDER + SURFACE - 55;  // player 1 striker line
const STRIKER_Y_P2 = BORDER + 55;            // player 2 striker line
const CENTER_X     = BOARD_LOGICAL / 2;
const CENTER_Y     = BOARD_LOGICAL / 2;

const POCKETS = [
  { x: BORDER + 6,          y: BORDER + 6 },
  { x: BOARD_LOGICAL - BORDER - 6, y: BORDER + 6 },
  { x: BORDER + 6,          y: BOARD_LOGICAL - BORDER - 6 },
  { x: BOARD_LOGICAL - BORDER - 6, y: BOARD_LOGICAL - BORDER - 6 },
];

const COLORS = {
  border: '#5C3A1E', borderLight: '#7A5230', borderDark: '#3E2610',
  surface: '#F5E6C8', surfaceLine: '#D4C4A0',
  black: '#1a1a1a', white: '#f0f0f0', queen: '#CC2200',
  striker: '#FFD700', strikerBorder: '#8B7500',
  pocket: '#1a0a00', pocketRing: '#3E2610',
  bg: '#111', panel: '#1a1a1a', panelBorder: '#333',
  accent: '#FFD700', accentDim: '#B8960F',
  text: '#fff', textDim: '#999',
  green: '#2ecc71', red: '#e74c3c',
};

// ────────────────────────── HELPERS ──────────────────────────
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

function createStartingCoins() {
  const coins = [];
  // Queen at center
  coins.push({ x: CENTER_X, y: CENTER_Y, vx: 0, vy: 0, r: QUEEN_R, type: 'queen', pocketed: false });

  // Inner ring: 6 coins at radius ~28 (coin diameter apart)
  const innerR = 28;
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 6) + (i * Math.PI / 3); // start at 30°
    const type = i % 2 === 0 ? 'white' : 'black';
    coins.push({
      x: CENTER_X + Math.cos(angle) * innerR,
      y: CENTER_Y + Math.sin(angle) * innerR,
      vx: 0, vy: 0, r: COIN_R, type, pocketed: false,
    });
  }

  // Outer ring: 12 coins at radius ~56
  const outerR = 56;
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI / 6);
    const type = i % 2 === 0 ? 'black' : 'white';
    coins.push({
      x: CENTER_X + Math.cos(angle) * outerR,
      y: CENTER_Y + Math.sin(angle) * outerR,
      vx: 0, vy: 0, r: COIN_R, type, pocketed: false,
    });
  }
  return coins;
}

// ────────────────────────── PHYSICS ──────────────────────────
function resolveCircleCollision(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const overlap = a.r + b.r - d;
  if (overlap <= 0 || d === 0) return false;

  // Separate
  const nx = dx / d, ny = dy / d;
  const sep = overlap / 2 + 0.5;
  a.x -= nx * sep; a.y -= ny * sep;
  b.x += nx * sep; b.y += ny * sep;

  // Relative velocity along normal
  const dvx = a.vx - b.vx, dvy = a.vy - b.vy;
  const dvn = dvx * nx + dvy * ny;
  if (dvn <= 0) return true; // moving apart

  const massA = a.r * a.r; // mass proportional to area
  const massB = b.r * b.r;
  const impulse = (2 * dvn) / (massA + massB) * RESTITUTION;

  a.vx -= impulse * massB * nx;
  a.vy -= impulse * massB * ny;
  b.vx += impulse * massA * nx;
  b.vy += impulse * massA * ny;
  return true;
}

function wallBounce(c, minX, minY, maxX, maxY) {
  if (c.x - c.r < minX) { c.x = minX + c.r; c.vx = Math.abs(c.vx) * RESTITUTION; }
  if (c.x + c.r > maxX) { c.x = maxX - c.r; c.vx = -Math.abs(c.vx) * RESTITUTION; }
  if (c.y - c.r < minY) { c.y = minY + c.r; c.vy = Math.abs(c.vy) * RESTITUTION; }
  if (c.y + c.r > maxY) { c.y = maxY - c.r; c.vy = -Math.abs(c.vy) * RESTITUTION; }
}

function checkPocket(c) {
  for (const p of POCKETS) {
    if (dist(c, p) < POCKET_R + c.r * 0.4) return true;
  }
  return false;
}

// ────────────────────────── BOT AI ──────────────────────────
function botShoot(coins, striker, difficulty) {
  const active = coins.filter(c => !c.pocketed);
  const botColor = 'white'; // bot is always player 2 for simplicity; we determine in game
  const own = active.filter(c => c.type === botColor || c.type === 'queen');
  const targets = own.length > 0 ? own : active.filter(c => c.type !== 'queen');

  if (targets.length === 0) {
    return { angle: Math.random() * Math.PI * 2, power: MAX_POWER * 0.5 };
  }

  if (difficulty === 'easy') {
    // Aim roughly at nearest coin ± random offset
    const nearest = targets.reduce((a, b) => dist(striker, a) < dist(striker, b) ? a : b);
    const baseAngle = Math.atan2(nearest.y - striker.y, nearest.x - striker.x);
    const jitter = ((Math.random() - 0.5) * 2) * (40 * Math.PI / 180);
    return { angle: baseAngle + jitter, power: MAX_POWER * (0.3 + Math.random() * 0.4) };
  }

  if (difficulty === 'medium') {
    // Aim at nearest coin toward closest pocket
    const nearest = targets.reduce((a, b) => dist(striker, a) < dist(striker, b) ? a : b);
    const closestPocket = POCKETS.reduce((a, b) => dist(nearest, a) < dist(nearest, b) ? a : b);
    // Angle to push coin toward pocket
    const coinToPocket = Math.atan2(closestPocket.y - nearest.y, closestPocket.x - nearest.x);
    // Striker needs to hit coin from opposite side
    const hitX = nearest.x - Math.cos(coinToPocket) * (COIN_R + STRIKER_R);
    const hitY = nearest.y - Math.sin(coinToPocket) * (COIN_R + STRIKER_R);
    const angle = Math.atan2(hitY - striker.y, hitX - striker.x);
    const jitter = ((Math.random() - 0.5) * 2) * (10 * Math.PI / 180);
    return { angle: angle + jitter, power: MAX_POWER * (0.5 + Math.random() * 0.25) };
  }

  // Hard: calculate exact bank shot
  let bestScore = -Infinity;
  let bestAngle = 0;
  let bestPower = MAX_POWER * 0.7;

  // Prioritize queen if available and coverable
  const queenAvail = active.find(c => c.type === 'queen');
  const priorityTargets = queenAvail ? [queenAvail, ...targets.filter(c => c.type !== 'queen')] : targets;

  for (const coin of priorityTargets) {
    for (const pocket of POCKETS) {
      const coinToPocket = Math.atan2(pocket.y - coin.y, pocket.x - coin.x);
      const hitX = coin.x - Math.cos(coinToPocket) * (COIN_R + STRIKER_R);
      const hitY = coin.y - Math.sin(coinToPocket) * (COIN_R + STRIKER_R);
      const angle = Math.atan2(hitY - striker.y, hitX - striker.x);
      const distToHit = dist(striker, { x: hitX, y: hitY });
      const coinToPocketDist = dist(coin, pocket);

      // Score: closer pocket + closer hit point + bonus for queen
      let score = 1000 - coinToPocketDist - distToHit * 0.5;
      if (coin.type === 'queen') score += 200;

      // Check if path is clear-ish (simple line-of-sight)
      let blocked = false;
      for (const other of active) {
        if (other === coin) continue;
        const sx = striker.x, sy = striker.y;
        const dx = hitX - sx, dy = hitY - sy;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const nx = dx / len, ny = dy / len;
        const ox = other.x - sx, oy = other.y - sy;
        const proj = ox * nx + oy * ny;
        if (proj < 0 || proj > len) continue;
        const perpDist = Math.abs(ox * ny - oy * nx);
        if (perpDist < COIN_R + STRIKER_R + 2) { blocked = true; break; }
      }
      if (blocked) score -= 500;

      if (score > bestScore) {
        bestScore = score;
        bestAngle = angle;
        const idealPower = clamp(distToHit / 25, 0.5, 0.85);
        bestPower = MAX_POWER * idealPower;
      }
    }
  }
  const jitter = ((Math.random() - 0.5) * 2) * (3 * Math.PI / 180);
  return { angle: bestAngle + jitter, power: bestPower };
}

// ────────────────────────── RENDERING ──────────────────────────
function drawBoard(ctx, scale) {
  const s = scale;
  // Outer border (wood)
  const grad = ctx.createLinearGradient(0, 0, BOARD_LOGICAL * s, BOARD_LOGICAL * s);
  grad.addColorStop(0, COLORS.borderLight);
  grad.addColorStop(0.3, COLORS.border);
  grad.addColorStop(0.7, COLORS.borderDark);
  grad.addColorStop(1, COLORS.borderLight);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, BOARD_LOGICAL * s, BOARD_LOGICAL * s);

  // Wood grain texture lines
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i < BOARD_LOGICAL * s; i += 7) {
    ctx.beginPath();
    ctx.moveTo(i + Math.sin(i * 0.1) * 3, 0);
    ctx.lineTo(i + Math.sin(i * 0.1 + 4) * 3, BOARD_LOGICAL * s);
    ctx.stroke();
  }

  // Inner border line (decorative)
  ctx.strokeStyle = COLORS.borderDark;
  ctx.lineWidth = 2 * s;
  ctx.strokeRect(BORDER * s * 0.6, BORDER * s * 0.6,
    (BOARD_LOGICAL - BORDER * 1.2) * s, (BOARD_LOGICAL - BORDER * 1.2) * s);

  // Playing surface
  ctx.fillStyle = COLORS.surface;
  ctx.fillRect(BORDER * s, BORDER * s, SURFACE * s, SURFACE * s);

  // Surface subtle grid texture
  ctx.strokeStyle = 'rgba(180,160,130,0.15)';
  ctx.lineWidth = 0.5;
  for (let i = BORDER * s; i < (BORDER + SURFACE) * s; i += 20 * s) {
    ctx.beginPath(); ctx.moveTo(i, BORDER * s); ctx.lineTo(i, (BORDER + SURFACE) * s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(BORDER * s, i); ctx.lineTo((BORDER + SURFACE) * s, i); ctx.stroke();
  }

  // Border inner edge (3D bevel)
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 3 * s;
  ctx.strokeRect(BORDER * s, BORDER * s, SURFACE * s, SURFACE * s);
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1 * s;
  ctx.strokeRect((BORDER + 1) * s, (BORDER + 1) * s, (SURFACE - 2) * s, (SURFACE - 2) * s);

  // Center circle
  ctx.beginPath();
  ctx.arc(CENTER_X * s, CENTER_Y * s, 38 * s, 0, Math.PI * 2);
  ctx.strokeStyle = COLORS.surfaceLine;
  ctx.lineWidth = 2 * s;
  ctx.stroke();

  // Inner center circle
  ctx.beginPath();
  ctx.arc(CENTER_X * s, CENTER_Y * s, 18 * s, 0, Math.PI * 2);
  ctx.stroke();

  // Diagonal lines in corners (arrow markings)
  const cornerOffset = BORDER + 45;
  const arrowLen = 50;
  const corners = [
    { cx: BORDER, cy: BORDER, dx: 1, dy: 1 },
    { cx: BOARD_LOGICAL - BORDER, cy: BORDER, dx: -1, dy: 1 },
    { cx: BORDER, cy: BOARD_LOGICAL - BORDER, dx: 1, dy: -1 },
    { cx: BOARD_LOGICAL - BORDER, cy: BOARD_LOGICAL - BORDER, dx: -1, dy: -1 },
  ];
  ctx.strokeStyle = COLORS.surfaceLine;
  ctx.lineWidth = 1.5 * s;
  for (const c of corners) {
    // Two arrow lines pointing toward pocket
    for (let offset = -12; offset <= 12; offset += 24) {
      ctx.beginPath();
      const sx = (c.cx + c.dx * 35 + c.dy * offset) * s;
      const sy = (c.cy + c.dy * 35 - c.dx * offset) * s;
      const ex = (c.cx + c.dx * 80 + c.dy * offset * 0.3) * s;
      const ey = (c.cy + c.dy * 80 - c.dx * offset * 0.3) * s;
      ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
    }
  }

  // Baseline circles (striker position guides)
  const baseY1 = STRIKER_Y_P1;
  const baseY2 = STRIKER_Y_P2;
  const baselineWidth = SURFACE * 0.6;
  const blStartX = CENTER_X - baselineWidth / 2;
  const blEndX = CENTER_X + baselineWidth / 2;

  ctx.strokeStyle = COLORS.surfaceLine;
  ctx.lineWidth = 1.5 * s;

  // Player 1 baseline
  ctx.beginPath(); ctx.moveTo(blStartX * s, baseY1 * s); ctx.lineTo(blEndX * s, baseY1 * s); ctx.stroke();
  ctx.beginPath(); ctx.arc(blStartX * s, baseY1 * s, 8 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(blEndX * s, baseY1 * s, 8 * s, 0, Math.PI * 2); ctx.stroke();

  // Player 2 baseline
  ctx.beginPath(); ctx.moveTo(blStartX * s, baseY2 * s); ctx.lineTo(blEndX * s, baseY2 * s); ctx.stroke();
  ctx.beginPath(); ctx.arc(blStartX * s, baseY2 * s, 8 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(blEndX * s, baseY2 * s, 8 * s, 0, Math.PI * 2); ctx.stroke();

  // Pockets
  for (const p of POCKETS) {
    // Pocket shadow
    ctx.beginPath();
    ctx.arc(p.x * s, p.y * s, (POCKET_R + 5) * s, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fill();
    // Pocket hole
    ctx.beginPath();
    ctx.arc(p.x * s, p.y * s, POCKET_R * s, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.pocket;
    ctx.fill();
    // Pocket rim
    ctx.beginPath();
    ctx.arc(p.x * s, p.y * s, (POCKET_R + 3) * s, 0, Math.PI * 2);
    ctx.strokeStyle = COLORS.pocketRing;
    ctx.lineWidth = 3 * s;
    ctx.stroke();
  }
}

function drawCoin(ctx, c, scale) {
  if (c.pocketed) return;
  const s = scale;
  const colors = {
    black: { fill: COLORS.black, stroke: '#444', inner: '#333' },
    white: { fill: COLORS.white, stroke: '#bbb', inner: '#ddd' },
    queen: { fill: COLORS.queen, stroke: '#881100', inner: '#ff4422' },
  };
  const col = colors[c.type] || colors.black;

  // Shadow
  ctx.beginPath();
  ctx.arc((c.x + 2) * s, (c.y + 2) * s, c.r * s, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fill();

  // Main body
  ctx.beginPath();
  ctx.arc(c.x * s, c.y * s, c.r * s, 0, Math.PI * 2);
  ctx.fillStyle = col.fill;
  ctx.fill();
  ctx.strokeStyle = col.stroke;
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();

  // Inner ring detail
  ctx.beginPath();
  ctx.arc(c.x * s, c.y * s, c.r * 0.6 * s, 0, Math.PI * 2);
  ctx.strokeStyle = col.inner;
  ctx.lineWidth = 1 * s;
  ctx.stroke();

  // Highlight
  ctx.beginPath();
  ctx.arc((c.x - c.r * 0.25) * s, (c.y - c.r * 0.25) * s, c.r * 0.3 * s, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fill();
}

function drawStriker(ctx, striker, scale) {
  const s = scale;
  // Shadow
  ctx.beginPath();
  ctx.arc((striker.x + 2) * s, (striker.y + 2) * s, STRIKER_R * s, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fill();

  // Body
  ctx.beginPath();
  ctx.arc(striker.x * s, striker.y * s, STRIKER_R * s, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(
    (striker.x - 3) * s, (striker.y - 3) * s, 2 * s,
    striker.x * s, striker.y * s, STRIKER_R * s
  );
  grad.addColorStop(0, '#FFE87C');
  grad.addColorStop(0.7, COLORS.striker);
  grad.addColorStop(1, COLORS.accentDim);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = COLORS.strikerBorder;
  ctx.lineWidth = 2 * s;
  ctx.stroke();

  // Center dot
  ctx.beginPath();
  ctx.arc(striker.x * s, striker.y * s, 3 * s, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.strikerBorder;
  ctx.fill();
}

function drawAimLine(ctx, striker, aimAngle, power, scale) {
  const s = scale;
  const len = 60 + (power / MAX_POWER) * 120;
  const ex = striker.x + Math.cos(aimAngle) * len;
  const ey = striker.y + Math.sin(aimAngle) * len;

  ctx.beginPath();
  ctx.setLineDash([6 * s, 4 * s]);
  ctx.moveTo(striker.x * s, striker.y * s);
  ctx.lineTo(ex * s, ey * s);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrow head
  const headLen = 8 * s;
  const a1 = aimAngle + Math.PI * 0.85;
  const a2 = aimAngle - Math.PI * 0.85;
  ctx.beginPath();
  ctx.moveTo(ex * s, ey * s);
  ctx.lineTo(ex * s + Math.cos(a1) * headLen, ey * s + Math.sin(a1) * headLen);
  ctx.moveTo(ex * s, ey * s);
  ctx.lineTo(ex * s + Math.cos(a2) * headLen, ey * s + Math.sin(a2) * headLen);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
}

// ══════════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ══════════════════════════════════════════════════════════════
function CarromBoard() {
  // ── State ──
  const [screen, setScreen]       = useState('menu');  // menu | game | win
  const [mode, setMode]           = useState('2p');     // 2p | bot
  const [difficulty, setDifficulty] = useState('medium');
  const [winner, setWinner]       = useState(null);

  // Game state stored in ref for 60fps loop (no re-render per frame)
  const gameRef = useRef(null);
  const canvasRef = useRef(null);
  const animRef  = useRef(null);
  const containerRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState(600);
  const [, forceUpdate] = useState(0); // to re-render UI panel

  // ── Responsive sizing ──
  const updateSize = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isMobile = w < 768;
    // On mobile: fill width with small padding. On desktop: limit size
    const maxBoard = isMobile ? w - 16 : Math.min(600, w - 380, h - 160);
    setCanvasSize(Math.max(280, maxBoard));
  }, []);

  useEffect(() => {
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [updateSize]);

  const scale = canvasSize / BOARD_LOGICAL;
  const dpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;

  // ── Initialize game ──
  const initGame = useCallback(() => {
    const coins = createStartingCoins();
    const strikerY = STRIKER_Y_P1;
    gameRef.current = {
      coins,
      striker: { x: CENTER_X, y: strikerY, vx: 0, vy: 0, r: STRIKER_R, active: true },
      turn: 1,            // 1 or 2
      phase: 'aim',       // aim | moving | pocketed | foul | botThinking
      scores: { 1: 0, 2: 0 },
      pocketed1: [],      // types pocketed by p1
      pocketed2: [],
      queenPocketed: false,
      queenCoveredBy: 0,  // 0 = not covered, 1 or 2
      queenPendingCover: 0, // player who needs to cover
      lastPocketed: [],   // coins pocketed this turn
      strikerPocketed: false,
      message: 'Player 1 — Aim and shoot!',
      aimAngle: -Math.PI / 2,
      aimPower: 0,
      isDragging: false,
      dragStart: null,
      strikerPlaceMode: true, // can slide striker along baseline
      botTimer: 0,
      p1Color: 'black',
      p2Color: 'white',
    };
  }, []);

  // ── Start Game ──
  const startGame = useCallback(() => {
    initGame();
    setScreen('game');
    setWinner(null);
  }, [initGame]);

  // ── Get striker baseline Y for current player ──
  const getStrikerY = useCallback((turn) => {
    return turn === 1 ? STRIKER_Y_P1 : STRIKER_Y_P2;
  }, []);

  // ── Reset striker position ──
  const resetStriker = useCallback((g) => {
    g.striker.x = CENTER_X;
    g.striker.y = getStrikerY(g.turn);
    g.striker.vx = 0;
    g.striker.vy = 0;
    g.striker.active = true;
    g.strikerPlaceMode = true;
    g.isDragging = false;
    g.phase = 'aim';
  }, [getStrikerY]);

  // ── Check win condition ──
  const checkWin = useCallback((g) => {
    const p1Coins = g.coins.filter(c => c.type === g.p1Color && c.pocketed).length;
    const p2Coins = g.coins.filter(c => c.type === g.p2Color && c.pocketed).length;
    const queenCovered = g.queenCoveredBy > 0;

    // Player needs all 9 of their coins + queen must be covered by someone
    if (p1Coins === 9 && queenCovered) return 1;
    if (p2Coins === 9 && queenCovered) return 2;

    // Score-based: if both sides nearly done
    return 0;
  }, []);

  // ── Return a coin to center (find open spot near center) ──
  const returnCoinToBoard = useCallback((g, coinType) => {
    // Find a pocketed coin of this type and un-pocket it
    const coin = g.coins.find(c => c.type === coinType && c.pocketed);
    if (!coin) return;
    coin.pocketed = false;
    coin.vx = 0; coin.vy = 0;
    // Place near center, find open spot
    let placed = false;
    for (let r = 0; r < 100 && !placed; r += COIN_R) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
        const tx = CENTER_X + Math.cos(a) * r;
        const ty = CENTER_Y + Math.sin(a) * r;
        const blocked = g.coins.some(c => !c.pocketed && c !== coin && dist(c, { x: tx, y: ty }) < c.r + coin.r + 2);
        if (!blocked && tx > BORDER + coin.r && tx < BOARD_LOGICAL - BORDER - coin.r &&
            ty > BORDER + coin.r && ty < BOARD_LOGICAL - BORDER - coin.r) {
          coin.x = tx; coin.y = ty;
          placed = true; break;
        }
      }
    }
    if (!placed) { coin.x = CENTER_X; coin.y = CENTER_Y; }
  }, []);

  // ── Process turn end ──
  const processTurnEnd = useCallback((g) => {
    const currentPlayer = g.turn;
    const ownColor = currentPlayer === 1 ? g.p1Color : g.p2Color;
    let ownPocketed = g.lastPocketed.filter(c => c.type === ownColor);
    let queenPocketedThisTurn = g.lastPocketed.some(c => c.type === 'queen');

    // Handle striker foul
    if (g.strikerPocketed) {
      g.message = `Foul! Striker pocketed. Turn passes.`;
      // Opponent gets a point
      const opp = currentPlayer === 1 ? 2 : 1;
      g.scores[opp] += 1;
      // Return last pocketed coin of current player's color to board
      if (ownPocketed.length > 0) {
        returnCoinToBoard(g, ownColor);
      }
      // Reset striker pocketed flag
      g.strikerPocketed = false;
      // Switch turn
      g.turn = currentPlayer === 1 ? 2 : 1;
      resetStriker(g);
      return;
    }

    // Queen cover logic
    if (queenPocketedThisTurn) {
      // Player pocketed queen. Need to cover it (pocket own coin same turn).
      const coveredThisTurn = ownPocketed.length > 0; // pocketed own coin besides queen
      if (coveredThisTurn) {
        g.queenCoveredBy = currentPlayer;
        g.queenPendingCover = 0;
        g.scores[currentPlayer] += 3; // queen + cover bonus
        g.message = `Queen covered! +3 points.`;
      } else {
        // Queen returns to center
        g.queenPendingCover = 0;
        const queen = g.coins.find(c => c.type === 'queen');
        if (queen && queen.pocketed) {
          queen.pocketed = false;
          queen.x = CENTER_X; queen.y = CENTER_Y;
          queen.vx = 0; queen.vy = 0;
          // Find open spot if center blocked
          const blocked = g.coins.some(c => !c.pocketed && c !== queen && dist(c, queen) < c.r + queen.r + 2);
          if (blocked) {
            for (let r = COIN_R * 2; r < 100; r += COIN_R) {
              for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
                const tx = CENTER_X + Math.cos(a) * r;
                const ty = CENTER_Y + Math.sin(a) * r;
                const b2 = g.coins.some(c2 => !c2.pocketed && c2 !== queen && dist(c2, { x: tx, y: ty }) < c2.r + queen.r + 2);
                if (!b2) { queen.x = tx; queen.y = ty; break; }
              }
              if (!g.coins.some(c => !c.pocketed && c !== queen && dist(c, queen) < c.r + queen.r + 2)) break;
            }
          }
        }
        g.message = `Queen not covered! Returns to center.`;
      }
    }

    // Score for own pocketed coins (non-queen)
    const ownNonQueen = g.lastPocketed.filter(c => c.type === ownColor);
    g.scores[currentPlayer] += ownNonQueen.length;

    // Did player pocket any of their own coins?
    if (ownPocketed.length > 0 || (queenPocketedThisTurn && g.queenCoveredBy === currentPlayer)) {
      // Player gets another turn
      if (!queenPocketedThisTurn) g.message = `Nice shot! Go again.`;
      // Check win
      const w = checkWin(g);
      if (w) {
        setWinner(w);
        setScreen('win');
        return;
      }
      resetStriker(g);
    } else {
      // No own coin pocketed, turn passes
      if (g.lastPocketed.length === 0 && !queenPocketedThisTurn) {
        g.message = `No coins pocketed. Turn passes.`;
      }
      // Check win
      const w = checkWin(g);
      if (w) {
        setWinner(w);
        setScreen('win');
        return;
      }
      g.turn = currentPlayer === 1 ? 2 : 1;
      resetStriker(g);
      g.message = `Player ${g.turn}'s turn${mode === 'bot' && g.turn === 2 ? ' (Bot)' : ''}.`;
    }

    forceUpdate(n => n + 1);
  }, [mode, resetStriker, returnCoinToBoard, checkWin]);

  // ── Physics step ──
  const physicsStep = useCallback(() => {
    const g = gameRef.current;
    if (!g || g.phase !== 'moving') return;

    const allPieces = [...g.coins.filter(c => !c.pocketed), g.striker.active ? g.striker : null].filter(Boolean);
    const wallMin = BORDER + 2;
    const wallMax = BOARD_LOGICAL - BORDER - 2;

    // Move
    for (const p of allPieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= FRICTION;
      p.vy *= FRICTION;
      if (Math.abs(p.vx) < MIN_VEL && Math.abs(p.vy) < MIN_VEL) { p.vx = 0; p.vy = 0; }
    }

    // Collisions (multiple passes for stability)
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < allPieces.length; i++) {
        for (let j = i + 1; j < allPieces.length; j++) {
          resolveCircleCollision(allPieces[i], allPieces[j]);
        }
      }
    }

    // Walls
    for (const p of allPieces) {
      wallBounce(p, wallMin, wallMin, wallMax, wallMax);
    }

    // Pocket detection
    g.lastPocketed = g.lastPocketed || [];
    for (const c of g.coins) {
      if (c.pocketed) continue;
      if (checkPocket(c)) {
        c.pocketed = true;
        c.vx = 0; c.vy = 0;
        g.lastPocketed.push(c);
      }
    }

    // Striker pocket
    if (g.striker.active && checkPocket(g.striker)) {
      g.strikerPocketed = true;
      g.striker.active = false;
      g.striker.vx = 0;
      g.striker.vy = 0;
    }

    // Check if everything stopped
    const moving = allPieces.some(p => Math.abs(p.vx) > MIN_VEL || Math.abs(p.vy) > MIN_VEL);
    if (!moving) {
      g.phase = 'resolved';
      processTurnEnd(g);
    }
  }, [processTurnEnd]);

  // ── Bot action ──
  const doBotTurn = useCallback(() => {
    const g = gameRef.current;
    if (!g || g.turn !== 2 || mode !== 'bot') return;

    // Determine bot color
    const botColor = g.p2Color;
    const shot = botShoot(g.coins, g.striker, difficulty);
    g.striker.vx = Math.cos(shot.angle) * shot.power;
    g.striker.vy = Math.sin(shot.angle) * shot.power;
    g.phase = 'moving';
    g.lastPocketed = [];
    g.strikerPocketed = false;
    g.strikerPlaceMode = false;
    g.message = 'Bot is shooting...';
    forceUpdate(n => n + 1);
  }, [mode, difficulty]);

  // ── Main animation loop ──
  useEffect(() => {
    if (screen !== 'game') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let frameCount = 0;

    const loop = () => {
      const g = gameRef.current;
      if (!g) { animRef.current = requestAnimationFrame(loop); return; }

      // Physics
      if (g.phase === 'moving') {
        physicsStep();
      }

      // Bot thinking
      if (g.phase === 'aim' && g.turn === 2 && mode === 'bot') {
        g.botTimer = (g.botTimer || 0) + 1;
        if (g.botTimer > 60) { // ~1 second delay
          // Bot positions striker
          const baselineWidth = SURFACE * 0.6;
          const blStartX = CENTER_X - baselineWidth / 2 + STRIKER_R;
          const blEndX = CENTER_X + baselineWidth / 2 - STRIKER_R;
          g.striker.x = blStartX + Math.random() * (blEndX - blStartX);
          g.striker.y = getStrikerY(2);
          g.botTimer = 0;
          doBotTurn();
        }
      }

      // ─── Render ───
      const s = scale;
      const w = BOARD_LOGICAL * s * dpr;
      const h = BOARD_LOGICAL * s * dpr;
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${BOARD_LOGICAL * s}px`;
      canvas.style.height = `${BOARD_LOGICAL * s}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Board
      drawBoard(ctx, s);

      // Coins
      for (const c of g.coins) drawCoin(ctx, c, s);

      // Striker
      if (g.striker.active) drawStriker(ctx, g.striker, s);

      // Aim line
      if (g.phase === 'aim' && g.isDragging) {
        drawAimLine(ctx, g.striker, g.aimAngle, g.aimPower, s);
      }

      // Striker placement indicator
      if (g.phase === 'aim' && g.strikerPlaceMode && !(g.turn === 2 && mode === 'bot')) {
        ctx.beginPath();
        ctx.arc(g.striker.x * s, g.striker.y * s, (STRIKER_R + 4) * s, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,215,0,${0.4 + Math.sin(frameCount * 0.08) * 0.3})`;
        ctx.lineWidth = 2 * s;
        ctx.stroke();
      }

      frameCount++;
      animRef.current = requestAnimationFrame(loop);
    };

    animRef.current = requestAnimationFrame(loop);
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current); };
  }, [screen, scale, dpr, physicsStep, mode, doBotTurn, getStrikerY]);

  // ── Input handlers ──
  const getCanvasPos = useCallback((clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / scale;
    const y = (clientY - rect.top) / scale;
    return { x, y };
  }, [scale]);

  const handlePointerDown = useCallback((clientX, clientY) => {
    const g = gameRef.current;
    if (!g || g.phase !== 'aim') return;
    if (g.turn === 2 && mode === 'bot') return; // bot's turn

    const pos = getCanvasPos(clientX, clientY);
    const strikerDist = dist(pos, g.striker);

    if (strikerDist < STRIKER_R * 3) {
      g.isDragging = true;
      g.dragStart = { x: clientX, y: clientY };
      g.strikerPlaceMode = false;
    } else if (g.strikerPlaceMode) {
      // Move striker along baseline
      const baselineWidth = SURFACE * 0.6;
      const blStartX = CENTER_X - baselineWidth / 2 + STRIKER_R;
      const blEndX = CENTER_X + baselineWidth / 2 - STRIKER_R;
      const newX = clamp(pos.x, blStartX, blEndX);

      // Check collision with coins
      const blocked = g.coins.some(c => !c.pocketed && dist(c, { x: newX, y: g.striker.y }) < c.r + STRIKER_R + 2);
      if (!blocked) {
        g.striker.x = newX;
      }
    }
  }, [mode, getCanvasPos]);

  const handlePointerMove = useCallback((clientX, clientY) => {
    const g = gameRef.current;
    if (!g || !g.isDragging || g.phase !== 'aim') return;

    const dx = g.dragStart.x - clientX;
    const dy = g.dragStart.y - clientY;

    // Aim direction = from drag point back to striker (drag away to aim)
    // The direction the striker will go is OPPOSITE to drag direction
    const dragDist = Math.hypot(dx, dy);
    if (dragDist > 5) {
      g.aimAngle = Math.atan2(dy, dx);
      // Invert: striker shoots in drag direction (dragging down-right = shoot up-left)
      // Actually: drag away from striker, the aim line points in the drag-away direction
      // We want: drag down = aim up. So use the vector FROM drag point TO start
      g.aimAngle = Math.atan2(dy, dx);
      g.aimPower = clamp(dragDist / (4 / scale), 0, MAX_POWER);
    }
    forceUpdate(n => n + 1);
  }, [scale]);

  const handlePointerUp = useCallback(() => {
    const g = gameRef.current;
    if (!g || !g.isDragging || g.phase !== 'aim') return;

    g.isDragging = false;
    if (g.aimPower > 1) {
      // Shoot!
      g.striker.vx = Math.cos(g.aimAngle) * g.aimPower;
      g.striker.vy = Math.sin(g.aimAngle) * g.aimPower;
      g.phase = 'moving';
      g.lastPocketed = [];
      g.strikerPocketed = false;
      g.message = 'Moving...';
      forceUpdate(n => n + 1);
    }
    g.aimPower = 0;
  }, []);

  // ── Canvas event binding ──
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || screen !== 'game') return;

    const onMouseDown = (e) => { e.preventDefault(); handlePointerDown(e.clientX, e.clientY); };
    const onMouseMove = (e) => { e.preventDefault(); handlePointerMove(e.clientX, e.clientY); };
    const onMouseUp = (e) => { e.preventDefault(); handlePointerUp(); };
    const onTouchStart = (e) => { e.preventDefault(); const t = e.touches[0]; handlePointerDown(t.clientX, t.clientY); };
    const onTouchMove = (e) => { e.preventDefault(); const t = e.touches[0]; handlePointerMove(t.clientX, t.clientY); };
    const onTouchEnd = (e) => { e.preventDefault(); handlePointerUp(); };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: false });

    return () => {
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [screen, handlePointerDown, handlePointerMove, handlePointerUp]);

  // ── Derive display state from ref ──
  const g = gameRef.current;
  const turn = g?.turn || 1;
  const scores = g?.scores || { 1: 0, 2: 0 };
  const message = g?.message || '';
  const aimPower = g?.aimPower || 0;
  const isDragging = g?.isDragging || false;
  const phase = g?.phase || 'aim';

  const p1Remaining = g ? g.coins.filter(c => c.type === g.p1Color && !c.pocketed).length : 9;
  const p2Remaining = g ? g.coins.filter(c => c.type === g.p2Color && !c.pocketed).length : 9;
  const queenStatus = g ? (g.queenCoveredBy > 0 ? 'Covered' : g.coins.find(c => c.type === 'queen')?.pocketed ? 'Pocketed' : 'On Board') : 'On Board';

  const isMobile = canvasSize < 600;

  // ════════════════════════ RENDER ════════════════════════

  // ── MENU SCREEN ──
  if (screen === 'menu') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        minHeight: '100dvh', width: '100%', padding: '20px',
        background: 'linear-gradient(145deg, #0a0a0a 0%, #1a1200 50%, #0a0a0a 100%)',
      }}>
        {/* Decorative top accent */}
        <div style={{
          width: 80, height: 4, borderRadius: 2,
          background: 'linear-gradient(90deg, transparent, #FFD700, transparent)',
          marginBottom: 32,
        }} />

        <h1 style={{
          fontSize: isMobile ? 36 : 52, fontWeight: 800, letterSpacing: -1,
          background: 'linear-gradient(135deg, #FFD700, #FFA500, #FFD700)',
          WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
          textAlign: 'center', marginBottom: 8,
          textShadow: '0 0 40px rgba(255,215,0,0.3)',
        }}>
          CARROM
        </h1>
        <p style={{
          fontSize: isMobile ? 14 : 18, color: COLORS.textDim, letterSpacing: 6,
          textTransform: 'uppercase', marginBottom: 48, fontWeight: 400,
        }}>
          Board Game
        </p>

        {/* Mode selector */}
        <div style={{ marginBottom: 28, width: '100%', maxWidth: 340 }}>
          <p style={{ fontSize: 13, color: COLORS.textDim, marginBottom: 10, textTransform: 'uppercase', letterSpacing: 2 }}>
            Game Mode
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            {[
              { val: '2p', label: '2 Players', icon: '👥' },
              { val: 'bot', label: 'vs Bot', icon: '🤖' },
            ].map(m => (
              <button key={m.val} onClick={() => setMode(m.val)} style={{
                flex: 1, padding: '14px 10px', borderRadius: 12,
                border: mode === m.val ? '2px solid #FFD700' : '2px solid #333',
                background: mode === m.val ? 'rgba(255,215,0,0.1)' : 'rgba(255,255,255,0.03)',
                color: mode === m.val ? '#FFD700' : '#888',
                fontSize: 15, fontWeight: 600, cursor: 'pointer',
                fontFamily: 'Outfit, sans-serif',
                transition: 'all 0.2s ease',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
              }}>
                <span style={{ fontSize: 24 }}>{m.icon}</span>
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Difficulty selector (only for bot mode) */}
        {mode === 'bot' && (
          <div style={{
            marginBottom: 28, width: '100%', maxWidth: 340,
            animation: 'fadeIn 0.3s ease',
          }}>
            <p style={{ fontSize: 13, color: COLORS.textDim, marginBottom: 10, textTransform: 'uppercase', letterSpacing: 2 }}>
              Bot Difficulty
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              {[
                { val: 'easy', label: 'Easy', color: '#2ecc71' },
                { val: 'medium', label: 'Medium', color: '#f39c12' },
                { val: 'hard', label: 'Hard', color: '#e74c3c' },
              ].map(d => (
                <button key={d.val} onClick={() => setDifficulty(d.val)} style={{
                  flex: 1, padding: '12px 8px', borderRadius: 10,
                  border: difficulty === d.val ? `2px solid ${d.color}` : '2px solid #333',
                  background: difficulty === d.val ? `${d.color}15` : 'rgba(255,255,255,0.03)',
                  color: difficulty === d.val ? d.color : '#666',
                  fontSize: 14, fontWeight: 600, cursor: 'pointer',
                  fontFamily: 'Outfit, sans-serif',
                  transition: 'all 0.2s ease',
                }}>
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Start button */}
        <button onClick={startGame} style={{
          padding: '16px 60px', borderRadius: 14,
          border: 'none', cursor: 'pointer',
          background: 'linear-gradient(135deg, #FFD700, #FFA500)',
          color: '#1a1a1a', fontSize: 18, fontWeight: 700,
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: 1, textTransform: 'uppercase',
          boxShadow: '0 4px 24px rgba(255,215,0,0.3), inset 0 1px 0 rgba(255,255,255,0.3)',
          transition: 'all 0.2s ease',
        }}
          onMouseEnter={e => { e.target.style.transform = 'translateY(-2px)'; e.target.style.boxShadow = '0 6px 32px rgba(255,215,0,0.4)'; }}
          onMouseLeave={e => { e.target.style.transform = 'translateY(0)'; e.target.style.boxShadow = '0 4px 24px rgba(255,215,0,0.3)'; }}
        >
          Start Game
        </button>

        {/* Instructions */}
        <div style={{
          marginTop: 40, padding: '16px 24px', borderRadius: 12,
          background: 'rgba(255,255,255,0.04)', border: '1px solid #222',
          maxWidth: 340, width: '100%',
        }}>
          <p style={{ fontSize: 12, color: COLORS.textDim, lineHeight: 1.8 }}>
            🎯 <strong style={{ color: '#ccc' }}>Tap</strong> baseline to position striker<br/>
            ↕️ <strong style={{ color: '#ccc' }}>Drag away</strong> from striker to aim<br/>
            💥 <strong style={{ color: '#ccc' }}>Release</strong> to shoot — longer drag = more power
          </p>
        </div>

        <style>{`
          @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        `}</style>
      </div>
    );
  }

  // ── WIN SCREEN ──
  if (screen === 'win') {
    const winnerLabel = winner === 1 ? 'Player 1' : (mode === 'bot' ? 'Bot' : 'Player 2');
    const winnerColor = winner === 1 ? '#FFD700' : (mode === 'bot' ? '#e74c3c' : '#4FC3F7');
    return (
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        minHeight: '100dvh', width: '100%', padding: 20,
        background: 'linear-gradient(145deg, #0a0a0a 0%, #1a1200 50%, #0a0a0a 100%)',
      }}>
        <div style={{
          fontSize: 64, marginBottom: 16,
          animation: 'bounce 0.6s ease',
        }}>🏆</div>
        <h2 style={{
          fontSize: isMobile ? 32 : 44, fontWeight: 800,
          color: winnerColor, marginBottom: 12,
          textShadow: `0 0 30px ${winnerColor}40`,
        }}>
          {winnerLabel} Wins!
        </h2>
        <p style={{ fontSize: 18, color: COLORS.textDim, marginBottom: 8 }}>
          Final Score
        </p>
        <div style={{
          display: 'flex', gap: 24, marginBottom: 40,
          fontSize: 28, fontWeight: 700,
        }}>
          <span style={{ color: '#FFD700' }}>P1: {scores[1]}</span>
          <span style={{ color: '#444' }}>—</span>
          <span style={{ color: '#4FC3F7' }}>{mode === 'bot' ? 'Bot' : 'P2'}: {scores[2]}</span>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button onClick={startGame} style={{
            padding: '14px 40px', borderRadius: 12,
            border: 'none', cursor: 'pointer',
            background: 'linear-gradient(135deg, #FFD700, #FFA500)',
            color: '#1a1a1a', fontSize: 16, fontWeight: 700,
            fontFamily: 'Outfit, sans-serif',
          }}>
            Play Again
          </button>
          <button onClick={() => setScreen('menu')} style={{
            padding: '14px 40px', borderRadius: 12,
            border: '2px solid #444', cursor: 'pointer',
            background: 'transparent',
            color: '#aaa', fontSize: 16, fontWeight: 600,
            fontFamily: 'Outfit, sans-serif',
          }}>
            Main Menu
          </button>
        </div>
        <style>{`
          @keyframes bounce { 0% { transform: scale(0); } 60% { transform: scale(1.2); } 100% { transform: scale(1); } }
        `}</style>
      </div>
    );
  }

  // ── GAME SCREEN ──
  const scorePanel = (
    <div style={{
      display: 'flex', flexDirection: isMobile ? 'row' : 'column',
      gap: 12, padding: isMobile ? '8px 0' : '0 16px',
      width: isMobile ? '100%' : 300,
      flexWrap: 'wrap', justifyContent: 'center', alignItems: 'stretch',
    }}>
      {/* Player 1 card */}
      <div style={{
        flex: isMobile ? '1 1 45%' : 'none',
        padding: '12px 16px', borderRadius: 12,
        background: turn === 1 ? 'rgba(255,215,0,0.08)' : 'rgba(255,255,255,0.03)',
        border: turn === 1 ? '2px solid #FFD700' : '2px solid #2a2a2a',
        transition: 'all 0.3s ease',
        position: 'relative', overflow: 'hidden',
      }}>
        {turn === 1 && <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 3,
          background: 'linear-gradient(90deg, transparent, #FFD700, transparent)',
        }}/>}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: turn === 1 ? '#FFD700' : '#888', letterSpacing: 1 }}>
            PLAYER 1
          </span>
          <span style={{ fontSize: 22, fontWeight: 800, color: '#fff' }}>{scores[1]}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{
            width: 14, height: 14, borderRadius: '50%',
            background: g?.p1Color === 'black' ? COLORS.black : COLORS.white,
            border: '2px solid #555',
          }}/>
          <span style={{ fontSize: 12, color: '#666' }}>
            {p1Remaining} remaining
          </span>
        </div>
      </div>

      {/* Queen status */}
      <div style={{
        flex: isMobile ? '1 1 100%' : 'none',
        padding: '8px 16px', borderRadius: 10,
        background: 'rgba(204,34,0,0.06)',
        border: '1px solid #3a1a1a',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        order: isMobile ? 3 : 0,
      }}>
        <div style={{
          width: 16, height: 16, borderRadius: '50%',
          background: COLORS.queen, border: '2px solid #881100',
        }}/>
        <span style={{ fontSize: 12, color: '#888' }}>Queen: </span>
        <span style={{
          fontSize: 12, fontWeight: 700,
          color: queenStatus === 'Covered' ? COLORS.green : queenStatus === 'Pocketed' ? COLORS.accent : '#888',
        }}>
          {queenStatus}
        </span>
      </div>

      {/* Player 2 card */}
      <div style={{
        flex: isMobile ? '1 1 45%' : 'none',
        padding: '12px 16px', borderRadius: 12,
        background: turn === 2 ? 'rgba(79,195,247,0.08)' : 'rgba(255,255,255,0.03)',
        border: turn === 2 ? '2px solid #4FC3F7' : '2px solid #2a2a2a',
        transition: 'all 0.3s ease',
        position: 'relative', overflow: 'hidden',
      }}>
        {turn === 2 && <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 3,
          background: 'linear-gradient(90deg, transparent, #4FC3F7, transparent)',
        }}/>}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: turn === 2 ? '#4FC3F7' : '#888', letterSpacing: 1 }}>
            {mode === 'bot' ? 'BOT' : 'PLAYER 2'}
            {mode === 'bot' && <span style={{ fontSize: 10, color: '#555', marginLeft: 6 }}>({difficulty})</span>}
          </span>
          <span style={{ fontSize: 22, fontWeight: 800, color: '#fff' }}>{scores[2]}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{
            width: 14, height: 14, borderRadius: '50%',
            background: g?.p2Color === 'white' ? COLORS.white : COLORS.black,
            border: '2px solid #555',
          }}/>
          <span style={{ fontSize: 12, color: '#666' }}>
            {p2Remaining} remaining
          </span>
        </div>
      </div>
    </div>
  );

  const powerBar = (
    <div style={{
      width: isMobile ? '90%' : canvasSize,
      maxWidth: canvasSize,
      height: 18, borderRadius: 9,
      background: '#1a1a1a', border: '1px solid #333',
      overflow: 'hidden', margin: '6px auto',
      opacity: isDragging ? 1 : 0.3,
      transition: 'opacity 0.2s',
    }}>
      <div style={{
        height: '100%', borderRadius: 9,
        width: `${(aimPower / MAX_POWER) * 100}%`,
        background: aimPower < MAX_POWER * 0.4
          ? 'linear-gradient(90deg, #2ecc71, #27ae60)'
          : aimPower < MAX_POWER * 0.7
            ? 'linear-gradient(90deg, #f39c12, #e67e22)'
            : 'linear-gradient(90deg, #e74c3c, #c0392b)',
        transition: isDragging ? 'none' : 'width 0.2s',
      }}/>
    </div>
  );

  return (
    <div ref={containerRef} style={{
      display: 'flex',
      flexDirection: isMobile ? 'column' : 'row',
      alignItems: isMobile ? 'center' : 'flex-start',
      justifyContent: 'center',
      gap: isMobile ? 8 : 24,
      padding: isMobile ? '8px' : '24px',
      minHeight: '100dvh',
      width: '100%',
      background: 'linear-gradient(180deg, #0a0a0a, #111, #0a0a0a)',
    }}>
      <div style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        order: isMobile ? 0 : 0,
      }}>
        {/* Message bar */}
        <div style={{
          padding: '8px 20px', borderRadius: 10, marginBottom: 8,
          background: 'rgba(255,255,255,0.05)', border: '1px solid #2a2a2a',
          fontSize: 13, color: '#ccc', fontWeight: 600,
          textAlign: 'center', maxWidth: canvasSize, width: '100%',
          minHeight: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {message}
        </div>

        {/* Canvas */}
        <canvas
          ref={canvasRef}
          style={{
            borderRadius: 8,
            boxShadow: '0 8px 32px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,215,0,0.1)',
            cursor: phase === 'aim' ? 'crosshair' : 'default',
            touchAction: 'none',
          }}
        />

        {/* Power meter */}
        <div style={{ marginTop: 6, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: '#555', marginBottom: 2, letterSpacing: 1 }}>POWER</span>
          {powerBar}
        </div>

        {/* Mobile: score panel below */}
        {isMobile && <div style={{ width: '100%', marginTop: 8 }}>{scorePanel}</div>}

        {/* Restart button */}
        <button onClick={() => setScreen('menu')} style={{
          marginTop: 12, padding: '10px 28px', borderRadius: 10,
          border: '1px solid #333', background: 'rgba(255,255,255,0.04)',
          color: '#888', fontSize: 13, fontWeight: 600, cursor: 'pointer',
          fontFamily: 'Outfit, sans-serif',
          transition: 'all 0.2s',
        }}
          onMouseEnter={e => { e.target.style.borderColor = '#555'; e.target.style.color = '#ccc'; }}
          onMouseLeave={e => { e.target.style.borderColor = '#333'; e.target.style.color = '#888'; }}
        >
          ← Main Menu
        </button>
      </div>

      {/* Desktop: score panel on side */}
      {!isMobile && <div style={{ order: 1, marginTop: 40 }}>{scorePanel}</div>}
    </div>
  );
}

// Make it available globally for the HTML file
window.CarromBoard = CarromBoard;

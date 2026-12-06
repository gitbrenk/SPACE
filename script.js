"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;

const scoreEl = document.getElementById("score");
const levelEl = document.getElementById("level");
const livesEl = document.getElementById("lives");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const startBtn = document.getElementById("start");

// Sprites (11x8 invaders, two animation frames per type)
const SPRITES = [
  [
    ["00100000100", "00010001000", "00111111100", "01101110110", "11111111111", "10111111101", "10100000101", "00011011000"],
    ["00100000100", "10010001001", "10111111101", "11101110111", "11111111111", "01111111110", "00100000100", "01000000010"],
  ],
  [
    ["00111111100", "01111111110", "11111111111", "11100100111", "11111111111", "00011011000", "00110110110", "11000000011"],
    ["00111111100", "01111111110", "11111111111", "11100100111", "11111111111", "00110110110", "01100000110", "00110000110"],
  ],
  [
    ["00011111000", "01111111110", "11111111111", "11011111011", "11111111111", "00111011100", "01100000110", "00011011000"],
    ["00011111000", "01111111110", "11111111111", "11011111011", "11111111111", "00111011100", "01101110110", "11000000011"],
  ],
];
const COLORS = ["#ff4d6d", "#ffd23f", "#39ff14"];
const PX = 3; // pixel size of sprite cells

const COLS = 10, ROWS = 5;
const INV_W = 11 * PX, INV_H = 8 * PX;
const GAP_X = 18, GAP_Y = 16;

const keys = { left: false, right: false, fire: false };
let state; // "ready" | "playing" | "paused" | "over"
let player, invaders, bullets, bombs, shields, particles, ufo;
let dir, stepTimer, frame, score, lives, level, shotCooldown, ufoTimer;
let last = 0;

function resetGame() {
  score = 0; lives = 3; level = 1;
  newLevel();
}

function newLevel() {
  player = { x: W / 2 - 20, y: H - 40, w: 40, h: 16, speed: 280 };
  invaders = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      invaders.push({
        x: 60 + c * (INV_W + GAP_X),
        y: 70 + r * (INV_H + GAP_Y) + Math.min(level - 1, 5) * 12,
        col: c,
        type: r === 0 ? 0 : r < 3 ? 1 : 2,
        alive: true,
      });
    }
  }
  bullets = []; bombs = []; particles = []; ufo = null;
  dir = 1; stepTimer = 0; frame = 0; shotCooldown = 0; ufoTimer = 15;
  buildShields();
  updateHud();
}

function buildShields() {
  shields = [];
  const n = 4, bw = 66, bh = 44;
  for (let i = 0; i < n; i++) {
    const x0 = (W / n) * i + (W / n - bw) / 2;
    const y0 = H - 130;
    for (let y = 0; y < bh; y += 4) {
      for (let x = 0; x < bw; x += 4) {
        // carve an arch at the bottom
        if (y > bh - 14 && x > bw / 2 - 12 && x < bw / 2 + 12) continue;
        // round the top corners
        if (y < 8 && (x < 8 || x > bw - 12)) continue;
        shields.push({ x: x0 + x, y: y0 + y, w: 4, h: 4 });
      }
    }
  }
}

function updateHud() {
  scoreEl.textContent = score;
  levelEl.textContent = level;
  livesEl.textContent = lives;
}

function showOverlay(title, text, btn) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  startBtn.textContent = btn;
  overlay.classList.remove("hidden");
}

function startGame() {
  resetGame();
  state = "playing";
  overlay.classList.add("hidden");
  startBtn.blur();
}

function boom(x, y, color, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 120;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5, color });
  }
}

const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function update(dt) {
  // Player
  const move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  player.x = Math.max(10, Math.min(W - player.w - 10, player.x + move * player.speed * dt));
  shotCooldown -= dt;
  if (keys.fire && shotCooldown <= 0 && bullets.length < 1) {
    bullets.push({ x: player.x + player.w / 2 - 1.5, y: player.y - 10, w: 3, h: 10 });
    shotCooldown = 0.25;
  }

  // Player bullets
  for (const b of bullets) b.y -= 520 * dt;
  bullets = bullets.filter((b) => b.y > -10);

  // Invader movement: speeds up as fewer remain
  const alive = invaders.filter((i) => i.alive);
  const interval = Math.max(0.05, (0.8 * alive.length) / (COLS * ROWS)) / (1 + (level - 1) * 0.15);
  stepTimer += dt;
  if (stepTimer >= interval) {
    stepTimer = 0;
    frame ^= 1;
    const minX = Math.min(...alive.map((i) => i.x));
    const maxX = Math.max(...alive.map((i) => i.x + INV_W));
    const stepX = 8 * dir;
    if ((dir === 1 && maxX + stepX > W - 10) || (dir === -1 && minX + stepX < 10)) {
      dir *= -1;
      for (const i of alive) i.y += 16;
    } else {
      for (const i of alive) i.x += stepX;
    }
  }

  // Invader bombs
  if (alive.length && Math.random() < dt * (1.2 + level * 0.3)) {
    // pick a bottom-most invader in a random column
    const cols = {};
    for (const i of alive) {
      const key = i.col;
      if (!cols[key] || i.y > cols[key].y) cols[key] = i;
    }
    const shooters = Object.values(cols);
    const s = shooters[Math.floor(Math.random() * shooters.length)];
    bombs.push({ x: s.x + INV_W / 2 - 1.5, y: s.y + INV_H, w: 3, h: 10 });
  }
  for (const b of bombs) b.y += (190 + level * 15) * dt;
  bombs = bombs.filter((b) => b.y < H);

  // UFO
  ufoTimer -= dt;
  if (!ufo && ufoTimer <= 0) {
    const fromLeft = Math.random() < 0.5;
    ufo = { x: fromLeft ? -40 : W, y: 40, w: 36, h: 14, vx: fromLeft ? 110 : -110 };
    ufoTimer = 20 + Math.random() * 15;
  }
  if (ufo) {
    ufo.x += ufo.vx * dt;
    if (ufo.x < -50 || ufo.x > W + 10) ufo = null;
  }

  // Bullet collisions
  for (const b of bullets) {
    for (const i of alive) {
      if (i.alive && hit(b, { x: i.x, y: i.y, w: INV_W, h: INV_H })) {
        i.alive = false; b.y = -100;
        score += [30, 20, 10][i.type];
        boom(i.x + INV_W / 2, i.y + INV_H / 2, COLORS[i.type]);
      }
    }
    if (ufo && hit(b, ufo)) {
      score += [50, 100, 150, 300][Math.floor(Math.random() * 4)];
      boom(ufo.x + ufo.w / 2, ufo.y + ufo.h / 2, "#ff4dff", 20);
      ufo = null; b.y = -100;
    }
  }
  // Shield collisions
  for (const list of [bullets, bombs]) {
    for (const b of list) {
      const idx = shields.findIndex((s) => hit(b, s));
      if (idx >= 0) {
        // chew a small area out of the shield
        const cx = shields[idx].x, cy = shields[idx].y;
        shields = shields.filter((s) => Math.abs(s.x - cx) > 6 || Math.abs(s.y - cy) > 6);
        b.y = list === bullets ? -100 : H + 100;
      }
    }
  }
  // Invaders eat shields & reaching the ground
  for (const i of alive) {
    if (!i.alive) continue;
    const box = { x: i.x, y: i.y, w: INV_W, h: INV_H };
    shields = shields.filter((s) => !hit(box, s));
    if (i.y + INV_H >= player.y) { gameOver(); return; }
  }
  // Bombs hit player
  for (const b of bombs) {
    if (hit(b, player)) {
      b.y = H + 100;
      lives--;
      boom(player.x + player.w / 2, player.y + 8, "#6df", 25);
      bombs = []; bullets = [];
      updateHud();
      if (lives <= 0) { gameOver(); return; }
    }
  }

  // Particles
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  particles = particles.filter((p) => p.life > 0);

  updateHud();

  if (!invaders.some((i) => i.alive)) {
    level++;
    newLevel();
  }
}

function gameOver() {
  state = "over";
  updateHud();
  showOverlay("GAME OVER", `Final score: ${score}`, "PLAY AGAIN");
}

function drawSprite(rows, x, y, color) {
  ctx.fillStyle = color;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      if (rows[r][c] === "1") ctx.fillRect(x + c * PX, y + r * PX, PX, PX);
    }
  }
}

function draw() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  if (!player) return;

  for (const i of invaders) {
    if (i.alive) drawSprite(SPRITES[i.type][frame], i.x, i.y, COLORS[i.type]);
  }

  // Shields
  ctx.fillStyle = "#39ff14";
  for (const s of shields) ctx.fillRect(s.x, s.y, s.w, s.h);

  // Player ship
  ctx.fillStyle = "#6df";
  ctx.fillRect(player.x, player.y + 8, player.w, 8);
  ctx.fillRect(player.x + 6, player.y + 4, player.w - 12, 4);
  ctx.fillRect(player.x + player.w / 2 - 2, player.y - 2, 4, 6);

  // UFO
  if (ufo) {
    ctx.fillStyle = "#ff4dff";
    ctx.fillRect(ufo.x + 8, ufo.y, 20, 4);
    ctx.fillRect(ufo.x + 2, ufo.y + 4, 32, 6);
    ctx.fillRect(ufo.x + 8, ufo.y + 10, 6, 4);
    ctx.fillRect(ufo.x + 22, ufo.y + 10, 6, 4);
  }

  ctx.fillStyle = "#fff";
  for (const b of bullets) ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = "#ffb347";
  for (const b of bombs) ctx.fillRect(b.x, b.y, b.w, b.h);

  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life * 2);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 3, 3);
  }
  ctx.globalAlpha = 1;

  // Ground line
  ctx.fillStyle = "#39ff14";
  ctx.fillRect(0, H - 14, W, 2);
}

function loop(t) {
  const dt = Math.min(0.05, (t - last) / 1000 || 0);
  last = t;
  if (state === "playing") update(dt);
  draw();
  requestAnimationFrame(loop);
}

// Input
function setKey(e, down) {
  switch (e.code) {
    case "ArrowLeft": case "KeyA": keys.left = down; break;
    case "ArrowRight": case "KeyD": keys.right = down; break;
    case "Space": keys.fire = down; break;
    default: return;
  }
  e.preventDefault();
}
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyP" && !e.repeat) {
    if (state === "playing") { state = "paused"; showOverlay("PAUSED", "Press P to resume", "RESUME"); }
    else if (state === "paused") { state = "playing"; overlay.classList.add("hidden"); }
    return;
  }
  if (e.code === "Space" && (state === "ready" || state === "over")) { e.preventDefault(); startGame(); return; }
  setKey(e, true);
});
window.addEventListener("keyup", (e) => setKey(e, false));

startBtn.addEventListener("click", () => {
  if (state === "paused") { state = "playing"; overlay.classList.add("hidden"); }
  else startGame();
});

function bindTouch(id, key) {
  const el = document.getElementById(id);
  const on = (e) => { e.preventDefault(); keys[key] = true; };
  const off = (e) => { e.preventDefault(); keys[key] = false; };
  el.addEventListener("pointerdown", on);
  el.addEventListener("pointerup", off);
  el.addEventListener("pointerleave", off);
  el.addEventListener("pointercancel", off);
}
bindTouch("t-left", "left");
bindTouch("t-right", "right");
bindTouch("t-fire", "fire");

state = "ready";
requestAnimationFrame(loop);

const lobbyEl = document.getElementById("lobby");
const gameEl = document.getElementById("game");
const statusEl = document.getElementById("status");
const codeInput = document.getElementById("code");

const ROOM_PREFIX = "lovers-";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const TICK_MS = 50; // host menghitung 20 kali per detik
const PLAYER_RADIUS = SIM.PLAYER_RADIUS;
const PLAYER_MAX_HP = SIM.PLAYER_MAX_HP;

// Palet gelap dengan warna tanah dan cahaya yang tidak terlalu mencolok
const COLORS = {
  ground: 0x252a20,
  groundDark: 0x1d221a,
  path: 0x3b3428,
  pebble: 0x4d4536,
  tomb: 0x77746b,
  tombEdge: 0x3c3a35,
  tombMoss: 0x4f5a3f,
  crypt: 0x5e5b53,
  cryptRoof: 0x3a3833,
  cryptColumn: 0x8a867b,
  treeDark: 0x18301e,
  treeMid: 0x22402a,
  trunk: 0x3a2a1d,
  houseWall: 0x4b3f37,
  houseRoof: 0x2b2b30,
  shingle: 0x3c3c44,
  window: 0xd9b25a,
  windowDim: 0x2a2620,
  door: 0x221a14,
  fence: 0x46443c,
  fencePost: 0x2b2a25,
  playerSelf: 0xe8e2d0,
  playerOther: 0x8fa37a,
  playerHead: 0x3a4a33,
  gun: 0x1c1c1c,
  eyes: 0xf2e37a,
  hpGood: 0x8fa37a,
  hpLow: 0xb5542b,
  zombie: { normal: 0x7d9a4f, miniboss: 0xc98a2b, boss: 0xa3322a },
};

// Keadaan jaringan dan game
let role = null; // "host" atau "guest"
let myId = null; // id peer sendiri
let peer = null;
let hostGame = null; // simulasi, hanya ada di host
let hostLoop = null;
let guestId = null; // id tamu, hanya di host
let guestConn = null; // host: koneksi ke tamu
let hostConn = null; // tamu: koneksi ke host
let latestState = null; // state yang ditampilkan di layar
let notice = ""; // pesan di HUD, misalnya pasangan keluar
let phaserGame = null;

document.getElementById("create").addEventListener("click", () => createRoom());
document.getElementById("join").addEventListener("click", () => {
  joinRoom(codeInput.value.trim().toUpperCase());
});

function setStatus(text) {
  statusEl.textContent = text;
}

function randomCode() {
  return Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
}

function resetNetwork() {
  if (hostLoop) clearInterval(hostLoop);
  hostLoop = null;
  if (peer) peer.destroy();
  peer = null;
  myId = null;
  hostGame = null;
  guestId = null;
  guestConn = null;
  hostConn = null;
  latestState = null;
  notice = "";
}

// ---------- Host ----------

function createRoom(attempt = 0) {
  resetNetwork();
  role = "host";
  setStatus("Membuat room...");
  const code = randomCode();
  peer = new Peer(ROOM_PREFIX + code);

  peer.on("open", (id) => {
    myId = id;
    setStatus(`Room ${code}. Kasih kode ini ke pasangan lu, lalu tunggu dia join.`);
  });

  peer.on("connection", (conn) => {
    if (guestConn) {
      conn.close(); // room cuma untuk 2 orang
      return;
    }
    guestConn = conn;
    guestId = conn.peer;
    conn.on("data", onHostData);
    conn.on("close", onGuestLeft);
    if (conn.open) startHostGame(conn);
    else conn.on("open", () => startHostGame(conn));
  });

  peer.on("error", (err) => {
    // Kode yang kebetulan sama dengan room lain, coba kode baru
    if (err.type === "unavailable-id" && attempt < 5) {
      createRoom(attempt + 1);
      return;
    }
    setStatus(`Gagal bikin room (${err.type}). Refresh halaman lalu coba lagi.`);
  });
}

function startHostGame(conn) {
  if (hostGame) return;
  hostGame = SIM.createGame([myId, guestId]);
  latestState = SIM.snapshot(hostGame);
  conn.send({ t: "start" });
  startGameUI();
  hostLoop = setInterval(hostTick, TICK_MS);
}

function hostTick() {
  const status = SIM.step(hostGame, TICK_MS / 1000);
  latestState = SIM.snapshot(hostGame);
  if (guestConn?.open) guestConn.send({ t: "state", state: latestState });
  if (status !== "playing") clearInterval(hostLoop);
}

function onHostData(msg) {
  if (!hostGame) return;
  if (msg.t === "input") SIM.setInput(hostGame, guestId, msg.input);
  else if (msg.t === "shoot") SIM.shoot(hostGame, guestId, Number(msg.angle));
}

function onGuestLeft() {
  guestConn = null;
  notice = "Pasangan keluar, game dihentikan.";
  if (hostGame && hostGame.status === "playing") SIM.endGame(hostGame, "over");
}

// ---------- Tamu ----------

function joinRoom(code) {
  if (!code) {
    setStatus("Masukin kode room dulu.");
    return;
  }
  resetNetwork();
  role = "guest";
  setStatus("Nyambung ke room...");
  peer = new Peer();

  peer.on("open", (id) => {
    myId = id;
    hostConn = peer.connect(ROOM_PREFIX + code, { reliable: true });
    hostConn.on("data", onGuestData);
    hostConn.on("close", onHostLeft);
  });

  peer.on("error", (err) => {
    setStatus(err.type === "peer-unavailable"
      ? "Room tidak ditemukan. Cek kodenya."
      : `Gagal nyambung (${err.type}).`);
  });
}

function onGuestData(msg) {
  if (msg.t === "start") startGameUI();
  else if (msg.t === "state") latestState = msg.state;
}

function onHostLeft() {
  hostConn = null;
  notice = "Host keluar, room selesai.";
}

// ---------- Mulai game di kedua sisi ----------

function startGameUI() {
  if (phaserGame) return;
  lobbyEl.style.display = "none";
  gameEl.style.display = "block";
  phaserGame = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: MAP.width,
    height: MAP.height,
    backgroundColor: "#1a1d16",
    // Ikut kepadatan piksel layar supaya gambar tetap tajam
    resolution: window.devicePixelRatio || 1,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: MainScene,
  });
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------- Gambar peta (sekali saat mulai) ----------

function drawMap(scene) {
  const g = scene.add.graphics().setDepth(0);
  const W = MAP.width;
  const H = MAP.height;

  g.fillStyle(COLORS.ground, 1).fillRect(0, 0, W, H);

  // Bercak tanah gelap dengan posisi tetap, supaya tiap main terlihat sama
  for (let i = 0; i < 90; i++) {
    g.fillStyle(COLORS.groundDark, 0.6).fillCircle((i * 137) % W, (i * 211) % H, 10 + (i % 5) * 4);
  }

  const p = MAP.path;
  g.fillStyle(COLORS.path, 1).fillRect(p.x, p.y, p.w, p.h);
  for (let i = 0; i < 160; i++) {
    g.fillStyle(COLORS.pebble, 0.9).fillCircle((i * 73) % W, p.y + ((i * 47) % p.h), 1.5 + (i % 3));
  }

  for (const o of MAP.obstacles) {
    if (o.type === "tomb") drawTomb(g, o);
    else if (o.type === "crypt") drawCrypt(g, o);
    else if (o.type === "tree") drawTree(g, o);
    else if (o.type === "house") drawHouse(g, o);
    else if (o.type === "fence") drawFence(g, o);
  }
}

function drawTomb(g, o) {
  g.fillStyle(COLORS.tombEdge, 1).fillRoundedRect(o.x - 1, o.y - 1, o.w + 2, o.h + 2,
    { tl: 12, tr: 12, bl: 3, br: 3 });
  g.fillStyle(COLORS.tomb, 1).fillRoundedRect(o.x, o.y, o.w, o.h,
    { tl: 11, tr: 11, bl: 2, br: 2 });
  g.fillStyle(COLORS.tombMoss, 0.6).fillRect(o.x + 3, o.y + o.h - 8, o.w - 6, 5);
}

function drawCrypt(g, o) {
  g.fillStyle(COLORS.crypt, 1).fillRect(o.x, o.y, o.w, o.h);
  g.lineStyle(2, 0x2a2824, 1).strokeRect(o.x, o.y, o.w, o.h);
  g.fillStyle(COLORS.cryptRoof, 1).fillRect(o.x - 6, o.y - 6, o.w + 12, 18);
  g.fillStyle(COLORS.cryptColumn, 1);
  for (let i = 0; i < 4; i++) {
    g.fillRect(o.x + 12 + i * ((o.w - 36) / 3), o.y + 22, 6, o.h - 30);
  }
}

function drawTree(g, o) {
  g.fillStyle(COLORS.trunk, 1).fillCircle(o.x, o.y, o.r * 0.45);
  g.fillStyle(COLORS.treeDark, 1).fillCircle(o.x - o.r * 0.3, o.y - o.r * 0.2, o.r * 0.7);
  g.fillStyle(COLORS.treeMid, 1).fillCircle(o.x + o.r * 0.3, o.y + o.r * 0.1, o.r * 0.65);
  g.fillStyle(COLORS.treeDark, 1).fillCircle(o.x + o.r * 0.1, o.y - o.r * 0.4, o.r * 0.55);
}

// Rumah tingkat dilihat dari atas: atap di sepertiga atas, dua baris jendela untuk dua lantai
function drawHouse(g, o) {
  const roofH = o.h * 0.45;
  g.fillStyle(COLORS.houseWall, 1).fillRect(o.x, o.y, o.w, o.h);
  g.fillStyle(COLORS.houseRoof, 1).fillRect(o.x, o.y, o.w, roofH);

  g.lineStyle(1, COLORS.shingle, 0.9);
  for (let yy = o.y + 8; yy < o.y + roofH; yy += 10) {
    g.lineBetween(o.x, yy, o.x + o.w, yy);
  }

  const winW = 22;
  const winH = 18;
  const cols = Math.floor((o.w - 40) / 40) + 1;
  const spacing = (o.w - 40 - winW) / Math.max(1, cols - 1);
  const rowsY = [o.y + roofH + 10, o.y + o.h - 42];
  rowsY.forEach((wy, row) => {
    for (let c = 0; c < cols; c++) {
      const wx = o.x + 20 + c * spacing;
      const lit = (c + row) % 2 === 0;
      g.fillStyle(0x15130f, 1).fillRect(wx - 2, wy - 2, winW + 4, winH + 4);
      g.fillStyle(lit ? COLORS.window : COLORS.windowDim, lit ? 0.85 : 1).fillRect(wx, wy, winW, winH);
    }
  });

  g.lineStyle(2, 0x2c241e, 1).lineBetween(o.x, o.y + o.h - 52, o.x + o.w, o.y + o.h - 52);
  g.fillStyle(COLORS.door, 1).fillRect(o.x + o.w / 2 - 14, o.y + o.h - 22, 28, 22);
  g.lineStyle(3, 0x2a2622, 1).strokeRect(o.x, o.y, o.w, o.h);
}

function drawFence(g, o) {
  g.fillStyle(COLORS.fence, 1).fillRect(o.x, o.y, o.w, o.h);
  g.fillStyle(COLORS.fencePost, 1);
  for (let x = o.x; x < o.x + o.w; x += 10) {
    g.fillRect(x, o.y - 6, 3, o.h + 12);
  }
}

// ---------- Sprite pemain dan zombie ----------

function drawBar(g, x, y, w, ratio) {
  g.clear();
  g.fillStyle(0x000000, 0.6).fillRect(x, y, w, 4);
  g.fillStyle(ratio > 0.4 ? COLORS.hpGood : COLORS.hpLow, 1).fillRect(x, y, w * clamp01(ratio), 4);
}

function makePlayerSprite(scene, p, isSelf) {
  const c = scene.add.container(p.x, p.y);
  const body = scene.add.graphics();
  body.fillStyle(0x000000, 0.35).fillEllipse(0, 12, 30, 10);
  body.fillStyle(isSelf ? COLORS.playerSelf : COLORS.playerOther, 1).fillCircle(0, 0, PLAYER_RADIUS);
  body.lineStyle(2, 0x0d0f0a, 0.9).strokeCircle(0, 0, PLAYER_RADIUS);
  body.fillStyle(COLORS.playerHead, 1).fillCircle(0, -1, 6);
  c.add(body);

  if (isSelf) {
    const gun = scene.add.graphics();
    gun.fillStyle(COLORS.gun, 1).fillRect(8, -3, 22, 6);
    c.add(gun);
    c.setData("gun", gun);
  }

  const bar = scene.add.graphics();
  c.add(bar);
  c.setData("bar", bar);
  return c;
}

function updatePlayerSprite(c, p) {
  drawBar(c.getData("bar"), -PLAYER_RADIUS - 2, -PLAYER_RADIUS - 10,
    PLAYER_RADIUS * 2 + 4, p.hp / PLAYER_MAX_HP);
  c.setAlpha(p.hp > 0 ? 1 : 0.35);
}

function makeZombieSprite(scene, z) {
  const c = scene.add.container(z.x, z.y);
  const r = z.radius;
  const body = scene.add.graphics();

  body.fillStyle(0x000000, 0.35).fillEllipse(0, r * 0.7, r * 2.2, r * 0.8);

  if (z.kind === "boss") {
    body.fillStyle(0x6b1f19, 1);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spread = 0.18;
      body.fillTriangle(
        Math.cos(a - spread) * r * 0.9, Math.sin(a - spread) * r * 0.9,
        Math.cos(a + spread) * r * 0.9, Math.sin(a + spread) * r * 0.9,
        Math.cos(a) * (r + 12), Math.sin(a) * (r + 12)
      );
    }
  }

  body.fillStyle(COLORS.zombie[z.kind], 1).fillCircle(0, 0, r);
  body.lineStyle(2, 0x0d0f0a, 0.85).strokeCircle(0, 0, r);

  const eye = Math.max(2, r * 0.14);
  body.fillStyle(COLORS.eyes, 1)
    .fillCircle(-r * 0.35, -r * 0.2, eye)
    .fillCircle(r * 0.35, -r * 0.2, eye);

  c.add(body);
  const bar = scene.add.graphics();
  c.add(bar);
  c.setData("bar", bar);
  c.setData("r", r);
  return c;
}

function updateZombieSprite(c, z) {
  const r = c.getData("r");
  const w = Math.max(24, r * 2);
  drawBar(c.getData("bar"), -w / 2, -r - 10, w, z.hp / z.maxHp);
}

// Buat sprite untuk item baru, geser pelan ke posisi terbaru, dan hapus yang sudah tidak ada
function syncSprites(map, items, create, update) {
  const seen = new Set();
  for (const item of items) {
    seen.add(item.id);
    let c = map.get(item.id);
    if (!c) {
      c = create(item);
      map.set(item.id, c);
    }
    // Lerp supaya gerak 20 kali per detik tetap halus di layar 60 fps
    c.x += (item.x - c.x) * 0.5;
    c.y += (item.y - c.y) * 0.5;
    c.setDepth(c.y);
    update(c, item);
  }
  for (const [id, c] of map) {
    if (!seen.has(id)) {
      c.destroy();
      map.delete(id);
    }
  }
}

// ---------- Scene utama ----------

class MainScene extends Phaser.Scene {
  constructor() {
    super("main");
    this.playerSprites = new Map();
    this.zombieSprites = new Map();
    this.aimAngle = 0;
    this.lastInputKey = "";
  }

  create() {
    drawMap(this);

    this.hud = this.add.text(20, 14, "", {
      fontFamily: "Bebas Neue, Impact, sans-serif",
      fontSize: "26px",
      color: "#e8e2d0",
      lineSpacing: 4,
    }).setDepth(10000);

    this.keys = this.input.keyboard.addKeys({ up: "W", left: "A", down: "S", right: "D" });
    this.cursors = this.input.keyboard.createCursorKeys();

    this.input.on("pointerdown", () => {
      const me = this.me();
      if (!me || me.hp <= 0) return;
      if (role === "host") {
        SIM.shoot(hostGame, myId, this.aimAngle);
      } else if (hostConn?.open) {
        hostConn.send({ t: "shoot", angle: this.aimAngle });
      }
    });
  }

  me() {
    return latestState?.players.find((p) => p.id === myId);
  }

  update() {
    const me = this.me();
    if (me) {
      const pointer = this.input.activePointer;
      this.aimAngle = Phaser.Math.Angle.Between(me.x, me.y, pointer.worldX, pointer.worldY);
    }

    // Kirim input hanya saat berubah. Host langsung masukin ke simulasi.
    const input = {
      up: this.keys.up.isDown || this.cursors.up.isDown,
      down: this.keys.down.isDown || this.cursors.down.isDown,
      left: this.keys.left.isDown || this.cursors.left.isDown,
      right: this.keys.right.isDown || this.cursors.right.isDown,
    };
    const key = JSON.stringify(input);
    if (key !== this.lastInputKey) {
      this.lastInputKey = key;
      if (role === "host" && hostGame) {
        SIM.setInput(hostGame, myId, input);
      } else if (hostConn?.open) {
        hostConn.send({ t: "input", input });
      }
    }

    if (latestState) this.render(latestState);
  }

  render(state) {
    const me = this.me();
    let text = `Ronde ${state.round}/${state.totalRounds}   Zombie ${state.zombies.length}`;
    if (me) text += `\nHP ${me.hp}`;
    if (state.status === "over") text += "\n\nGame over";
    if (state.status === "victory") text += "\n\nBoss tumbang, kalian menang";
    if (notice) text += `\n\n${notice}`;
    this.hud.setText(text);

    syncSprites(
      this.playerSprites,
      state.players,
      (p) => makePlayerSprite(this, p, p.id === myId),
      updatePlayerSprite
    );

    syncSprites(
      this.zombieSprites,
      state.zombies,
      (z) => makeZombieSprite(this, z),
      updateZombieSprite
    );

    this.playerSprites.get(myId)?.getData("gun")?.setRotation(this.aimAngle);
  }
}

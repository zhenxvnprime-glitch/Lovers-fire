// Simulasi game. Jalan di browser host. Tamu cuma kirim input dan menampilkan state.
const SIM = (function () {
  const PLAYER_RADIUS = 14;
  const PLAYER_SPEED = 200; // px per detik
  const PLAYER_MAX_HP = 100;
  const SHOT_RANGE = 500;
  const SHOT_DAMAGE = 25;
  const SHOT_COOLDOWN_MS = 300;
  const ZOMBIE_TOUCH_DPS = 15;

  // Konfigurasi ronde. Ronde terakhir hanya berisi boss.
  const ROUNDS = [
    { zombies: 5, hp: 50, speed: 60 },
    { zombies: 8, hp: 80, speed: 70, miniBoss: { hp: 250, speed: 55 } },
    { zombies: 12, hp: 100, speed: 80 },
    { zombies: 0, boss: { hp: 600, speed: 50 } },
  ];
  const RADIUS = { normal: 16, miniboss: 24, boss: 40 };

  let nextZombieId = 1;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  // Cek apakah lingkaran dengan radius r menabrak rintangan
  function blocked(x, y, r) {
    for (const o of MAP.obstacles) {
      if (o.type === "tree") {
        if (Math.hypot(x - o.x, y - o.y) <= r + o.r) return true;
      } else {
        const cx = clamp(x, o.x, o.x + o.w);
        const cy = clamp(y, o.y, o.y + o.h);
        if (Math.hypot(x - cx, y - cy) <= r) return true;
      }
    }
    return false;
  }

  // Gerak per sumbu supaya entitas bisa menyusur tembok
  function moveEntity(e, dx, dy, r) {
    const nx = clamp(e.x + dx, r, MAP.width - r);
    if (!blocked(nx, e.y, r)) e.x = nx;
    const ny = clamp(e.y + dy, r, MAP.height - r);
    if (!blocked(e.x, ny, r)) e.y = ny;
  }

  function edgeCandidate() {
    switch (Math.floor(Math.random() * 4)) {
      case 0: return { x: 0, y: Math.random() * MAP.height };
      case 1: return { x: MAP.width, y: Math.random() * MAP.height };
      case 2: return { x: Math.random() * MAP.width, y: 0 };
      default: return { x: Math.random() * MAP.width, y: MAP.height };
    }
  }

  function spawnPointForZombie(r) {
    for (let i = 0; i < 30; i++) {
      const p = edgeCandidate();
      if (!blocked(p.x, p.y, r)) return p;
    }
    return { x: 30, y: MAP.path.y + MAP.path.h / 2 };
  }

  function makeZombie(hp, speed, kind = "normal") {
    const radius = RADIUS[kind];
    return {
      id: nextZombieId++,
      ...spawnPointForZombie(radius),
      hp,
      maxHp: hp,
      speed,
      kind,
      radius,
    };
  }

  function spawnRound(game) {
    const cfg = ROUNDS[game.round - 1];
    game.zombies = [];
    for (let i = 0; i < cfg.zombies; i++) {
      game.zombies.push(makeZombie(cfg.hp, cfg.speed));
    }
    if (cfg.miniBoss) {
      game.zombies.push(makeZombie(cfg.miniBoss.hp, cfg.miniBoss.speed, "miniboss"));
    }
    if (cfg.boss) {
      game.zombies.push(makeZombie(cfg.boss.hp, cfg.boss.speed, "boss"));
    }
  }

  function alivePlayers(game) {
    return [...game.players.values()].filter((p) => p.hp > 0);
  }

  function nearestAlivePlayer(game, z) {
    let best = null;
    let bestDist = Infinity;
    for (const p of alivePlayers(game)) {
      const d = Math.hypot(p.x - z.x, p.y - z.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function updatePlayers(game, dt) {
    for (const p of game.players.values()) {
      if (p.hp <= 0) continue;
      let vx = 0;
      let vy = 0;
      if (p.input.left) vx -= 1;
      if (p.input.right) vx += 1;
      if (p.input.up) vy -= 1;
      if (p.input.down) vy += 1;
      if (vx !== 0 && vy !== 0) {
        vx *= Math.SQRT1_2;
        vy *= Math.SQRT1_2;
      }
      moveEntity(p, vx * PLAYER_SPEED * dt, vy * PLAYER_SPEED * dt, PLAYER_RADIUS);
    }
  }

  function updateZombies(game, dt) {
    for (const z of game.zombies) {
      const target = nearestAlivePlayer(game, z);
      if (!target) return; // tidak ada pemain hidup, tidak ada yang dikejar
      const dx = target.x - z.x;
      const dy = target.y - z.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist > z.radius + PLAYER_RADIUS) {
        moveEntity(z, (dx / dist) * z.speed * dt, (dy / dist) * z.speed * dt, z.radius);
      } else {
        target.hp -= ZOMBIE_TOUCH_DPS * dt;
      }
    }
  }

  // Jarak dari titik awal sampai menabrak tembok (atau maxT kalau tidak ada)
  function rayDistanceToWall(x, y, dx, dy, maxT) {
    for (let t = 0; t <= maxT; t += 4) {
      if (blocked(x + dx * t, y + dy * t, 0)) return t;
    }
    return maxT;
  }

  // Hitscan: zombie terdekat di garis tembak kena, kalau tidak terhalang tembok
  function handleShot(game, shooter, angle) {
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const wallT = rayDistanceToWall(shooter.x, shooter.y, dirX, dirY, SHOT_RANGE);

    let target = null;
    let bestT = Infinity;
    for (const z of game.zombies) {
      const relX = z.x - shooter.x;
      const relY = z.y - shooter.y;
      const t = relX * dirX + relY * dirY;
      if (t < 0 || t > wallT) continue;
      const perp = Math.abs(relX * dirY - relY * dirX);
      if (perp > z.radius) continue;
      if (t < bestT) {
        bestT = t;
        target = z;
      }
    }
    if (target) target.hp -= SHOT_DAMAGE;
  }

  // Buat game baru untuk daftar id pemain (maks 2, index 0 kiri dan 1 kanan)
  function createGame(playerIds) {
    const game = { status: "playing", round: 1, players: new Map(), zombies: [] };
    playerIds.forEach((id, i) => {
      const spawn = MAP.spawns[i % MAP.spawns.length];
      game.players.set(id, {
        x: spawn.x,
        y: spawn.y,
        hp: PLAYER_MAX_HP,
        input: { up: false, down: false, left: false, right: false },
        lastShot: 0,
      });
    });
    spawnRound(game);
    return game;
  }

  function setInput(game, id, input) {
    const p = game.players.get(id);
    if (!p || !input) return;
    p.input = {
      up: !!input.up,
      down: !!input.down,
      left: !!input.left,
      right: !!input.right,
    };
  }

  function shoot(game, id, angle) {
    const p = game.players.get(id);
    if (!p || game.status !== "playing" || p.hp <= 0) return;
    if (!Number.isFinite(angle)) return;
    const now = Date.now();
    if (now - p.lastShot < SHOT_COOLDOWN_MS) return;
    p.lastShot = now;
    handleShot(game, p, angle);
  }

  function endGame(game, status) {
    game.status = status;
  }

  // Satu langkah simulasi. Mengembalikan status game sekarang.
  function step(game, dt) {
    if (game.status !== "playing") return game.status;

    updatePlayers(game, dt);
    updateZombies(game, dt);
    game.zombies = game.zombies.filter((z) => z.hp > 0);

    if (alivePlayers(game).length === 0) {
      game.status = "over";
    } else if (game.zombies.length === 0) {
      if (game.round < ROUNDS.length) {
        game.round++;
        spawnRound(game);
      } else {
        game.status = "victory";
      }
    }
    return game.status;
  }

  // Bentuk data yang dikirim ke tamu dan dipakai untuk render
  function snapshot(game) {
    return {
      status: game.status,
      round: game.round,
      totalRounds: ROUNDS.length,
      players: [...game.players.entries()].map(([id, p]) => ({
        id,
        x: p.x,
        y: p.y,
        hp: Math.max(0, Math.round(p.hp)),
      })),
      zombies: game.zombies.map((z) => ({
        id: z.id,
        x: z.x,
        y: z.y,
        hp: z.hp,
        maxHp: z.maxHp,
        kind: z.kind,
        radius: z.radius,
      })),
    };
  }

  return {
    createGame,
    setInput,
    shoot,
    step,
    snapshot,
    endGame,
    PLAYER_RADIUS,
    PLAYER_MAX_HP,
  };
})();

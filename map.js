// Peta bersama. Dipakai server (tabrakan dan spawn) dan client (gambar).
(function (root, factory) {
  const map = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = map;
  } else {
    root.MAP = map;
  }
})(typeof self !== "undefined" ? self : this, function () {
  const width = 1280;
  const height = 720;

  // Jalur tengah yang selalu kosong, tempat pemain dan zombie bertemu
  const path = { x: 0, y: 320, w: 1280, h: 100 };
  const spawns = [
    { x: 120, y: 370 },
    { x: 1160, y: 370 },
  ];

  const obstacles = [];

  // Area yang tidak boleh ditutup rintangan
  const reserved = [path];
  for (const s of spawns) {
    reserved.push({ x: s.x - 60, y: s.y - 60, w: 120, h: 120 });
  }

  function bbox(o) {
    if (o.type === "tree") {
      return { x: o.x - o.r, y: o.y - o.r, w: o.r * 2, h: o.r * 2 };
    }
    return o;
  }

  function overlaps(a, b, pad = 0) {
    return (
      a.x - pad < b.x + b.w &&
      a.x + a.w + pad > b.x &&
      a.y - pad < b.y + b.h &&
      a.y + a.h + pad > b.y
    );
  }

  // Tambah rintangan hanya kalau tidak menabrak area lain
  function place(o) {
    const box = bbox(o);
    if (reserved.some((r) => overlaps(box, r))) return false;
    if (obstacles.some((ob) => overlaps(box, bbox(ob), 6))) return false;
    obstacles.push(o);
    return true;
  }

  // Dua rumah tingkat di sisi kanan, dekat kuburan
  place({ type: "house", x: 860, y: 110, w: 320, h: 190, floors: 2 });
  place({ type: "house", x: 900, y: 470, w: 260, h: 160, floors: 2 });
  place({ type: "fence", x: 860, y: 644, w: 300, h: 8 });

  // Mausoleum di tengah kuburan
  place({ type: "crypt", x: 500, y: 150, w: 130, h: 84 });

  // Pohon gelap di pojok dan sekitar rumah
  place({ type: "tree", x: 40, y: 40, r: 24 });
  place({ type: "tree", x: 700, y: 50, r: 22 });
  place({ type: "tree", x: 40, y: 680, r: 24 });
  place({ type: "tree", x: 700, y: 680, r: 24 });
  place({ type: "tree", x: 800, y: 250, r: 20 });
  place({ type: "tree", x: 470, y: 470, r: 22 });

  // Batu nisan: pola tetap supaya tidak terlihat seperti grid kaku
  const rows = [110, 175, 240, 460, 525, 590];
  rows.forEach((y, r) => {
    for (let x = 110, c = 0; x <= 740; x += 58, c++) {
      if ((r + c) % 3 === 0) continue;
      place({ type: "tomb", x, y: y + (c % 2) * 6, w: 22, h: 30 });
    }
  });

  return { width, height, path, spawns, obstacles };
});

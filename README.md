# lovers.io, versi web

Game co-op 2 pemain di kuburan. Versi ini nggak butuh server: satu pemain jadi host dan jalanin game di browsernya, pasangannya join pakai kode room.

## Deploy ke GitHub Pages (gratis, tanpa kartu)

1. Bikin akun GitHub kalau belum punya.
2. Bikin repository baru, misalnya `lovers-io`, dan pilih Public.
3. Extract file zip, lalu upload semua file (index.html, game.js, sim.js, map.js, README.md) ke root repository. Jangan masukin foldernya, filenya langsung di level paling atas.
4. Buka Settings, lalu Pages. Di bagian Source pilih Deploy from a branch, branch `main`, folder `/ (root)`, lalu Save.
5. Tunggu sekitar satu menit. Link-nya muncul di halaman Pages, bentuknya `https://USERNAME.github.io/lovers-io/`.

## Cara main

1. Host buka link, klik "Buat room", lalu kasih kode 5 huruf ke pasangan.
2. Tamu buka link yang sama, masukin kode, lalu klik "Gabung".
3. Game mulai di kedua layar.

Kontrol: gerak pakai WASD atau panah, tembak pakai klik kiri ke arah mouse. Tembakan terhalang batu nisan, pohon, dan rumah.

## Batasan

- Host harus tetap buka tab selama main. Kalau host keluar, room selesai.
- Host bisa lebih mudah curang karena simulasi jalan di browsernya. Buat main sama temen nggak masalah, tapi kalau mau dibuka untuk umum perlu server.
- Koneksi langsung antar browser bisa gagal di jaringan tertentu, misalnya WiFi kampus atau kantor. Kalau gagal, coba pakai hotspot HP.
- Belum ada kontrol sentuh untuk HP.
- Phaser dan PeerJS diambil dari CDN, jadi butuh internet.

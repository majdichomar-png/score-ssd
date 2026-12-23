# SCORE SSD (Smart Centralized Operational Reporting): versi GitHub Pages + Firebase

Aplikasi SCORE (Rekod Aktiviti, Keyin AOP dan Digital Spotcheck Report) yang dihoskan di GitHub Pages dengan data di Firebase.
DER dan aplikasi Spotcheck Ronda SKS yang berasingan tidak termasuk. Laporan Pegawai Ronda SKS dalam Digital Spotcheck Report kekal.

| Fail | Kegunaan |
|---|---|
| `index.html` | Halaman utama SCORE |
| `spotcheck.html` | Digital Spotcheck Report |
| `claude-firebase.js` | Penyambung Firebase (log masuk Google, pangkalan data, muat turun) |
| `firebase-config.js` | **Tetapan projek Firebase anda: perlu diisi** |
| `firestore.rules` | Peraturan keselamatan Firestore: **perlu diisi e-mel pemilik** |
| `firebase.json`, `.nojekyll` | Fail sokongan |

## Langkah 1: Cipta projek Firebase

1. Buka <https://console.firebase.google.com> dan tekan **Create a project** (Google Analytics tidak perlu).
2. **Build > Authentication > Get started > Sign-in method > Google > Enable**, kemudian simpan.
3. **Build > Firestore Database > Create database**. Pilih lokasi `asia-southeast1 (Singapore)` dan **production mode**.
4. **Project settings (ikon gear) > General > Your apps > ikon Web (`</>`)**. Daftarkan aplikasi (tak perlu Firebase Hosting) dan salin objek `firebaseConfig`.

## Langkah 2: Isi tetapan

1. Buka `firebase-config.js`, gantikan nilai `ISI_...` dengan `firebaseConfig` anda, dan isi `SCORE_OWNER` dengan e-mel Google pemilik (huruf kecil).
2. Buka `firestore.rules` dan gantikan `emel.pemilik@gmail.com` dengan e-mel yang sama.
3. Dalam Firebase console: **Firestore Database > Rules**, padam semua kandungan, tampal isi `firestore.rules`, dan tekan **Publish**.

## Langkah 3: Pasang di GitHub Pages

1. Cipta repositori baharu di GitHub, contohnya `score-ssd`.
2. **Add file > Upload files**: muat naik semua fail dalam folder ini (termasuk `.nojekyll`), kemudian **Commit changes**.
3. **Settings > Pages > Build and deployment > Source: Deploy from a branch > Branch: `main` / `(root)` > Save**.
4. Tunggu 1 hingga 2 minit. Alamat aplikasi: `https://<nama-pengguna>.github.io/score-ssd/`.
5. Kembali ke Firebase: **Authentication > Settings > Authorized domains > Add domain** dan tambah `<nama-pengguna>.github.io`. Tanpa langkah ini, log masuk Google akan gagal.

## Langkah 4: Penggunaan pertama

1. Pemilik buka alamat aplikasi dan log masuk dengan Google.
2. Tekan butang **Akses · Akaun** di penjuru kiri bawah:
   - **Admin**: e-mel yang boleh mengubah Tetapan (hanya pemilik boleh ubah senarai ini).
   - **Pengguna biasa**: satu e-mel Google setiap baris.
   - **Domain** (pilihan): benarkan semua e-mel satu domain, contohnya `syarikat.com.my` (hanya jika syarikat menggunakan Google Workspace).
3. Isi semula Tetapan aplikasi: senarai penempatan, aktiviti dan target, fail induk petugas, akses tab, logo dan latar.
4. Minta pengguna log masuk sekali supaya nama mereka boleh dipilih dalam tetapan tab dan senarai Pegawai Ronda.

## Nota penting

- **Gambar laporan** disimpan dalam bentuk kecil terus dalam Firestore (sehingga 3 gambar setiap laporan). Firebase Storage tidak digunakan.
- **Kuota percuma Firebase (pelan Spark)**: 50,000 bacaan dan 20,000 tulisan sehari. Setiap kali aplikasi dibuka, ia membaca sehingga 1,000 laporan terkini. Contohnya, 50 pengguna membuka aplikasi 1 kali sehari dengan 1,000 laporan bersamaan kira-kira 50,000 bacaan. Jika had dicapai, aplikasi berhenti menyimpan atau memuatkan data sehingga hari berikutnya. Pantau di **Firestore > Usage**, atau naik taraf ke pelan Blaze (bayar ikut guna).
- **Kod laman awam**: fail di GitHub Pages boleh dilihat oleh sesiapa, tetapi data hanya boleh dibaca oleh akaun yang dibenarkan, kerana dikawal oleh peraturan Firestore. Kandungan `firebase-config.js` memang bukan rahsia.
- **Sandaran**: Firestore tidak membuat sandaran automatik pada pelan percuma. Gunakan Eksport CSV dalam aplikasi secara berkala.
- **Kemas kini aplikasi**: gantikan `index.html` atau `spotcheck.html` dalam repositori. Data dalam Firebase tidak terjejas.

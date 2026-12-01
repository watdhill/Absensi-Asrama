# PRD — Modul Laporan

Nov 26, 2026 · @rahil

## Ringkasan

Modul Laporan menyajikan rekap kehadiran bulanan setiap penghuni: jumlah sesi Hadir, Izin, dan Tidak Hadir, beserta persentase kehadiran. Penghuni dengan kehadiran di bawah **75%** ditandai. Rekap bisa dilihat di aplikasi atau diunduh sebagai file Excel dengan detail per tanggal dan sesi.

Tanpa modul ini, fasilitator harus menghitung kehadiran secara manual dari data presensi harian untuk pelaporan ke pengelola asrama.

## Tujuan dan metrik

| Tujuan | Metrik | Target |
| --- | --- | --- |
| Rekap tanpa hitung manual | Waktu menyiapkan laporan bulanan | Dari jam menjadi kurang dari 1 menit |
| Penghuni berisiko cepat terlihat | Penghuni di bawah 75% teridentifikasi di awal bulan berikutnya | 100% |
| Laporan siap dikirim | Porsi laporan bulanan yang dikirim dalam format Excel dari sistem | Belum ditetapkan |

Target selain yang dijamin sistem perlu disepakati dengan pengelola asrama.

## Pengguna dan hak akses

| Peran | Akses laporan | Cakupan data |
| --- | --- | --- |
| Fasilitator | Lihat dan unduh Excel | Hanya penghuni di asramanya; filter gedung tidak tampil |
| Admin | Lihat dan unduh Excel | Semua gedung, atau satu gedung yang dipilih |
| Penghuni | Tidak ada | Penghuni melihat riwayatnya sendiri di modul Presensi |

## User stories dan alur

- Sebagai **fasilitator**, saya ingin melihat rekap kehadiran bulan ini untuk asrama saya, agar tahu siapa yang sering tidak hadir.
- Sebagai **fasilitator**, saya ingin menyaring hanya penghuni di bawah 75% dan mengurutkan dari kehadiran terendah, agar bisa menindaklanjutinya.
- Sebagai **fasilitator**, saya ingin mencari penghuni berdasarkan nama atau NIM.
- Sebagai **admin**, saya ingin membandingkan rekap antargedung atau melihat satu gedung saja.
- Sebagai **fasilitator atau admin**, saya ingin mengunduh rekap sebagai Excel untuk dilaporkan ke pengelola asrama.

Alur utama:

1. Buka menu Laporan. Periode default adalah bulan berjalan.
2. Pilih bulan (dan gedung, khusus admin).
3. Baca kartu ringkasan dan tabel rekap; gunakan pencarian, filter, dan urutan bila perlu.
4. Klik Unduh Excel untuk menyimpan laporan, atau cetak langsung dari peramban.

## Kebutuhan fungsional

**Perhitungan rekap**

| ID | Kebutuhan |
| --- | --- |
| F-01 | Rekap dihitung per bulan kalender, dengan dua sesi per hari: Pagi (04:00–06:00 WIB) dan Malam (18:00–20:30 WIB). |
| F-02 | Untuk bulan berjalan, data dihitung sampai hari ini. Sesi hari ini yang belum dibuka tidak dihitung. Bulan yang belum dimulai menghasilkan rekap kosong. |
| F-03 | Sesi sebelum tanggal masuk penghuni tidak dihitung. |
| F-04 | Status per sesi: Hadir atau Tidak Hadir dari data presensi; Izin jika ada izin yang disetujui; Tidak Hadir jika tidak ada data dan sesinya sudah lewat. |
| F-05 | Persentase kehadiran = Hadir ÷ (Hadir + Izin + Tidak Hadir) × 100, dibulatkan. Jika belum ada sesi, nilainya kosong (“-”). |
| F-06 | Batas kehadiran 75%. Penghuni di bawahnya ditandai merah. |

**Tampilan di aplikasi**

| ID | Kebutuhan |
| --- | --- |
| F-07 | Filter bulan (tidak bisa memilih bulan mendatang) dan filter gedung (khusus admin). |
| F-08 | Empat kartu ringkasan: total penghuni, rata-rata kehadiran, jumlah penghuni di bawah 75%, total sesi tidak hadir. |
| F-09 | Tabel per penghuni: NIM, nama, gedung, kamar, status akun, Hadir, Izin, Tidak Hadir, total sesi, persentase. Urutan default: kode gedung, kamar, nama. |
| F-10 | Pencarian nama atau NIM, centang “Hanya < 75%”, dan urutan “Kehadiran terendah”. |
| F-11 | Halaman bisa dicetak; elemen kontrol disembunyikan saat cetak. |

**Ekspor Excel**

| ID | Kebutuhan |
| --- | --- |
| F-12 | Sheet **Rekap**: judul, periode, gedung, keterangan, lalu tabel per penghuni dengan header beku, autofilter, dan baris merah untuk kehadiran di bawah 75%. |
| F-13 | Sheet **Detail Harian**: satu kolom per tanggal dan sesi (misalnya “12 P”, “12 M”), berisi kode H, I, T, atau “-” dengan warna berbeda. |
| F-14 | Nama file: `rekap-kehadiran-<YYYY-MM>[-<nama-gedung>].xlsx`. |
| F-15 | Jika tidak ada penghuni pada periode itu, unduhan ditolak dengan pesan yang jelas. |

## Sumber data dan API

Modul ini tidak punya tabel sendiri. Rekap dihitung saat diminta dari tabel `User` (penghuni, gedung, kamar, tanggal masuk), `Presensi` (catatan per sesi), dan `Izin` (yang berstatus disetujui), lewat fungsi bersama `muatStatus` yang juga dipakai dashboard dan notifikasi.

| Metode | Path | Peran | Fungsi |
| --- | --- | --- | --- |
| GET | `/api/laporan/rekap?bulan=YYYY-MM&asramaId=` | Fasilitator, admin | Rekap JSON: `data` per penghuni, `info` periode, `ringkasan` |
| GET | `/api/laporan/rekap/excel?bulan=YYYY-MM&asramaId=` | Fasilitator, admin | Unduh file .xlsx |

Jika `bulan` tidak valid, sistem memakai bulan berjalan. Untuk fasilitator, `asramaId` diabaikan dan diganti asrama miliknya.

## Kebutuhan non-fungsional

- **Konsistensi:** status per sesi memakai logika yang sama dengan dashboard dan riwayat presensi, sehingga angka di semua layar cocok.
- **Zona waktu:** semua perhitungan tanggal dan sesi memakai WIB.
- **Keamanan:** cakupan asrama ditegakkan di backend, bukan hanya disembunyikan di UI.
- **Kinerja:** satu bulan untuk satu asrama dihitung dalam satu permintaan dengan dua kueri massal (presensi dan izin), bukan kueri per penghuni.
- **Format:** file Excel bisa dibuka di Microsoft Excel dan Google Sheets.

## Di luar cakupan dan pertanyaan terbuka

**Di luar cakupan versi ini:** rentang tanggal bebas (selain per bulan), ekspor PDF, grafik tren antarbulan, laporan per penghuni yang bisa diakses penghuni, dan pengiriman laporan otomatis terjadwal.

**Pertanyaan terbuka**

- [ ] Izin saat ini menurunkan persentase (hanya Hadir yang dihitung). Apakah Izin seharusnya dikeluarkan dari penyebut?
- [ ] Batas 75% ditulis langsung di kode. Perlukah bisa diatur oleh admin?
- [ ] Penghuni berstatus tidak aktif tetap masuk rekap. Perlu disaring atau cukup ditandai?
- [ ] Apa yang terjadi jika fasilitator belum ditautkan ke asrama? Perilakunya perlu ditentukan dan diuji.
- [ ] Perlukah laporan per penghuni dengan rentang lebih dari satu bulan (misalnya per semester)?

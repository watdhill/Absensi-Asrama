const express = require('express');
const router = express.Router();
const { protect, allow } = require('../middlewares/auth');
const asrama = require('../controllers/asramaController');
const { dashboard } = require('../controllers/dashboardController');
const laporan = require('../controllers/laporanController');
const notifikasi = require('../controllers/notifikasiController');

router.use(protect);

// gedung & kamar — endpoint baca tetap aktif karena dipakai form akun,
// dashboard admin, dan data presensi
router.get('/asrama', asrama.list);
router.get('/asrama/:id', asrama.detail);
router.get('/asrama/:id/kamar', allow('admin'), asrama.kamar);

// gedung & kamar — kelola gedung & kamar (khusus admin)
router.post('/asrama', allow('admin'), asrama.create);
router.put('/asrama/:id', allow('admin'), asrama.update);
router.delete('/asrama/:id', allow('admin'), asrama.remove);
router.post('/asrama/:id/kamar', allow('admin'), asrama.tambahKamar);
router.put('/kamar/:id', allow('admin'), asrama.ubahKamar);
router.delete('/kamar/:id', allow('admin'), asrama.hapusKamar);

// laporan rekap kehadiran
router.get('/laporan/rekap', allow('fasil', 'admin'), laporan.rekap);
router.get('/laporan/rekap/excel', allow('fasil', 'admin'), laporan.excel);

router.get('/dashboard', allow('fasil', 'admin'), dashboard);
router.get('/notifikasi', notifikasi.list);

module.exports = router;

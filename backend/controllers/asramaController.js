const { Op } = require('sequelize');
const { Asrama, Kamar, User, sequelize } = require('../models');
const { KAPASITAS_DEFAULT, JK_GEDUNG, normalKamar, rekapKamar } = require('../utils/kamar');
const httpError = require('../utils/httpError');

const JENIS_VALID = Object.keys(JK_GEDUNG);
const RADIUS_DEFAULT = 200;
const RADIUS_MIN = 20;
const RADIUS_MAX = 5000;
const KAPASITAS_MIN = 1;
const KAPASITAS_MAX = 12;

// kolom hitungan tambahan untuk setiap gedung
const STATISTIK = [
  [`(SELECT COUNT(*) FROM "Users" u WHERE u."asramaId" = "Asrama"."id" AND u.role = 'penghuni' AND u.status = 'aktif')`, 'jumlahPenghuni'],
  [`(SELECT COUNT(DISTINCT u.kamar) FROM "Users" u WHERE u."asramaId" = "Asrama"."id" AND u.role = 'penghuni' AND u.status = 'aktif')`, 'kamarTerisi'],
  [`(SELECT COUNT(*) FROM "Kamar" k WHERE k."asramaId" = "Asrama"."id")`, 'jumlahKamar'],
  [`(SELECT COALESCE(SUM(k.kapasitas), 0) FROM "Kamar" k WHERE k."asramaId" = "Asrama"."id")`, 'kapasitasTotal'],
].map(([sql, nama]) => [sequelize.literal(sql), nama]);

async function cari(id) {
  const asrama = await Asrama.findByPk(id, { attributes: { include: STATISTIK } });
  if (!asrama) throw httpError(404, 'Gedung asrama tidak ditemukan');
  return asrama;
}

function parseIntRange(val, label, min, max, fallback) {
  if (val === undefined || val === null || String(val).trim() === '') {
    if (fallback !== undefined) return fallback;
    throw httpError(400, `${label} wajib diisi`);
  }
  const n = Number(val);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw httpError(400, `${label} harus bilangan bulat antara ${min} sampai ${max}`);
  }
  return n;
}

function parseKoordinat(latitude, longitude) {
  const kosong = (v) => v === undefined || v === null || String(v).trim() === '';
  if (kosong(latitude) && kosong(longitude)) return { latitude: null, longitude: null };
  if (kosong(latitude) || kosong(longitude)) {
    throw httpError(400, 'Latitude dan longitude harus diisi keduanya atau dikosongkan keduanya');
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw httpError(400, 'Latitude harus antara -90 sampai 90');
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) throw httpError(400, 'Longitude harus antara -180 sampai 180');
  return { latitude: lat, longitude: lng };
}

function validasiGedungInput(body, existing = null) {
  const namaRaw = body.nama !== undefined ? body.nama : existing?.nama;
  const nama = typeof namaRaw === 'string' ? namaRaw.trim() : '';
  if (!nama) throw httpError(400, 'Nama gedung wajib diisi');

  const kodeRaw = body.kode !== undefined ? body.kode : existing?.kode;
  const kode = typeof kodeRaw === 'string' ? kodeRaw.trim().toUpperCase() : '';
  if (!/^[A-Z]{1,3}$/.test(kode)) throw httpError(400, 'Kode gedung wajib diisi (1–3 huruf)');

  const jenis = body.jenis !== undefined ? body.jenis : existing?.jenis;
  if (!JENIS_VALID.includes(jenis)) {
    throw httpError(400, 'Jenis gedung harus putra, putri, atau internasional');
  }

  const radius =
    body.radius !== undefined
      ? parseIntRange(body.radius, 'Radius', RADIUS_MIN, RADIUS_MAX, RADIUS_DEFAULT)
      : existing
        ? existing.radius
        : RADIUS_DEFAULT;

  const koordinat =
    body.latitude !== undefined || body.longitude !== undefined
      ? parseKoordinat(
          body.latitude !== undefined ? body.latitude : existing?.latitude,
          body.longitude !== undefined ? body.longitude : existing?.longitude
        )
      : existing
        ? { latitude: existing.latitude, longitude: existing.longitude }
        : { latitude: null, longitude: null };

  return { nama, kode, jenis, radius, ...koordinat };
}

// GET /api/asrama — daftar gedung beserta statistik penghuni & kamar
exports.list = async (req, res, next) => {
  try {
    const data = await Asrama.findAll({ attributes: { include: STATISTIK }, order: [['kode', 'ASC']] });
    res.status(200).json({ success: true, data, kapasitasKamar: KAPASITAS_DEFAULT });
  } catch (err) {
    next(err);
  }
};

// GET /api/asrama/:id
exports.detail = async (req, res, next) => {
  try {
    res.status(200).json({ success: true, data: await cari(req.params.id) });
  } catch (err) {
    next(err);
  }
};

// POST /api/asrama (admin)
exports.create = async (req, res, next) => {
  try {
    const payload = validasiGedungInput(req.body);
    const created = await Asrama.create(payload);
    res.status(201).json({
      success: true,
      data: await cari(created.id),
      message: `Gedung ${created.nama} berhasil ditambahkan`,
    });
  } catch (err) {
    next(err);
  }
};

// PUT /api/asrama/:id (admin)
exports.update = async (req, res, next) => {
  try {
    const asrama = await cari(req.params.id);
    const payload = validasiGedungInput(req.body, asrama);

    if (payload.kode !== asrama.kode) {
      const [jmlKamar, jmlUser] = await Promise.all([
        Kamar.count({ where: { asramaId: asrama.id } }),
        User.count({ where: { asramaId: asrama.id } }),
      ]);
      if (jmlKamar > 0 || jmlUser > 0) {
        throw httpError(400, 'Kode gedung tidak bisa diubah karena gedung sudah memiliki kamar atau pengguna');
      }
    }

    if (payload.jenis !== asrama.jenis && payload.jenis !== 'internasional') {
      const tidakSesuai = await User.count({
        where: {
          asramaId: asrama.id,
          role: 'penghuni',
          status: 'aktif',
          jenisKelamin: { [Op.notIn]: JK_GEDUNG[payload.jenis] },
        },
      });
      if (tidakSesuai > 0) {
        throw httpError(
          400,
          `Jenis gedung tidak bisa diubah menjadi ${payload.jenis} karena masih ada ${tidakSesuai} penghuni aktif yang tidak sesuai`
        );
      }
    }

    await asrama.update(payload);
    res.status(200).json({
      success: true,
      data: await cari(asrama.id),
      message: `Gedung ${asrama.nama} berhasil diperbarui`,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/asrama/:id (admin)
exports.remove = async (req, res, next) => {
  try {
    const asrama = await cari(req.params.id);
    const jmlUser = await User.count({ where: { asramaId: asrama.id } });
    if (jmlUser > 0) {
      throw httpError(400, 'Gedung tidak bisa dihapus karena masih memiliki penghuni atau fasilitator');
    }
    await asrama.destroy();
    res.status(200).json({ success: true, message: `Gedung ${asrama.nama} berhasil dihapus` });
  } catch (err) {
    next(err);
  }
};

// GET /api/asrama/:id/kamar (admin) — semua kamar & penghuninya
exports.kamar = async (req, res, next) => {
  try {
    const asrama = await cari(req.params.id);
    res.status(200).json({ success: true, data: await rekapKamar(asrama.id), asrama });
  } catch (err) {
    next(err);
  }
};

// POST /api/asrama/:id/kamar (admin) — tambah satu kamar atau sekaligus per rentang
exports.tambahKamar = async (req, res, next) => {
  try {
    const asrama = await cari(req.params.id);
    const kapasitas = parseIntRange(req.body.kapasitas, 'Kapasitas', KAPASITAS_MIN, KAPASITAS_MAX, KAPASITAS_DEFAULT);
    const isBatch =
      req.body.mode === 'banyak' ||
      ['lantaiMulai', 'lantaiSelesai', 'nomorMulai', 'nomorSelesai'].some((k) => req.body[k] !== undefined);

    if (!isBatch) {
      const nomor = normalKamar(req.body.nomor);
      if (!nomor) throw httpError(400, 'Nomor kamar wajib diisi');
      if (!nomor.startsWith(`${asrama.kode}-`) || nomor.length <= asrama.kode.length + 1) {
        throw httpError(400, `Nomor kamar harus diawali "${asrama.kode}-" (contoh: ${asrama.kode}-101)`);
      }
      const lantai = parseIntRange(req.body.lantai, 'Lantai', 1, 100);
      const ada = await Kamar.findOne({ where: { asramaId: asrama.id, nomor } });
      if (ada) throw httpError(409, `Kamar ${nomor} sudah terdaftar di ${asrama.nama}`);

      const created = await Kamar.create({ asramaId: asrama.id, nomor, lantai, kapasitas });
      return res.status(201).json({
        success: true,
        data: created,
        message: `Kamar ${nomor} berhasil ditambahkan`,
      });
    }

    const lantaiMulai = parseIntRange(req.body.lantaiMulai, 'Lantai awal', 1, 20);
    const lantaiSelesai = parseIntRange(req.body.lantaiSelesai, 'Lantai akhir', 1, 20);
    if (lantaiMulai > lantaiSelesai) throw httpError(400, 'Lantai awal tidak boleh lebih besar dari lantai akhir');

    const nomorMulai = parseIntRange(req.body.nomorMulai, 'Nomor awal', 1, 99);
    const nomorSelesai = parseIntRange(req.body.nomorSelesai, 'Nomor akhir', 1, 99);
    if (nomorMulai > nomorSelesai) throw httpError(400, 'Nomor awal tidak boleh lebih besar dari nomor akhir');

    const kandidat = [];
    for (let l = lantaiMulai; l <= lantaiSelesai; l++) {
      for (let n = nomorMulai; n <= nomorSelesai; n++) {
        kandidat.push({
          asramaId: asrama.id,
          nomor: `${asrama.kode}-${l}${String(n).padStart(2, '0')}`,
          lantai: l,
          kapasitas,
        });
      }
    }

    const sudahAda = await Kamar.findAll({
      where: { asramaId: asrama.id, nomor: { [Op.in]: kandidat.map((k) => k.nomor) } },
      attributes: ['nomor'],
    });
    const adaSet = new Set(sudahAda.map((k) => k.nomor));
    const baru = kandidat.filter((k) => !adaSet.has(k.nomor));
    const dilewati = kandidat.filter((k) => adaSet.has(k.nomor)).map((k) => k.nomor);

    if (baru.length === 0) {
      throw httpError(409, `Semua ${kandidat.length} kamar dalam rentang tersebut sudah terdaftar`);
    }

    await Kamar.bulkCreate(baru);
    return res.status(201).json({
      success: true,
      data: { dibuat: baru.length, dilewati: dilewati.length, kamarDilewati: dilewati },
      message: dilewati.length
        ? `${baru.length} kamar ditambahkan, ${dilewati.length} kamar dilewati karena sudah ada`
        : `${baru.length} kamar berhasil ditambahkan`,
    });
  } catch (err) {
    next(err);
  }
};

// PUT /api/kamar/:id (admin) — ubah lantai atau kapasitas
exports.ubahKamar = async (req, res, next) => {
  try {
    const kamar = await Kamar.findByPk(req.params.id);
    if (!kamar) throw httpError(404, 'Kamar tidak ditemukan');

    if (req.body.nomor !== undefined && normalKamar(req.body.nomor) !== kamar.nomor) {
      throw httpError(400, 'Nomor kamar tidak bisa diubah');
    }

    const lantai = req.body.lantai !== undefined ? parseIntRange(req.body.lantai, 'Lantai', 1, 100) : kamar.lantai;
    const kapasitas =
      req.body.kapasitas !== undefined
        ? parseIntRange(req.body.kapasitas, 'Kapasitas', KAPASITAS_MIN, KAPASITAS_MAX)
        : kamar.kapasitas;

    const isi = await User.count({
      where: { role: 'penghuni', status: 'aktif', asramaId: kamar.asramaId, kamar: kamar.nomor },
    });
    if (kapasitas < isi) {
      throw httpError(400, `Kapasitas kamar ${kamar.nomor} tidak boleh kurang dari jumlah penghuni saat ini (${isi} penghuni)`);
    }

    await kamar.update({ lantai, kapasitas });
    res.status(200).json({
      success: true,
      data: kamar,
      message: `Kamar ${kamar.nomor} berhasil diperbarui`,
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/kamar/:id (admin) — hapus kamar kosong
exports.hapusKamar = async (req, res, next) => {
  try {
    const kamar = await Kamar.findByPk(req.params.id);
    if (!kamar) throw httpError(404, 'Kamar tidak ditemukan');

    const isi = await User.count({
      where: { role: 'penghuni', status: 'aktif', asramaId: kamar.asramaId, kamar: kamar.nomor },
    });
    if (isi > 0) {
      throw httpError(400, `Kamar ${kamar.nomor} tidak bisa dihapus karena masih ditempati ${isi} penghuni`);
    }

    await kamar.destroy();
    res.status(200).json({ success: true, message: `Kamar ${kamar.nomor} berhasil dihapus` });
  } catch (err) {
    next(err);
  }
};

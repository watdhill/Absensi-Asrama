const ExcelJS = require('exceljs');
const { Op } = require('sequelize');
const { User, Asrama } = require('../models');
const { SESI_KEYS, sekarang, statusSesi, rentangTanggal } = require('../utils/waktu');
const { muatStatus } = require('../utils/statusPresensi');
const httpError = require('../utils/httpError');

const BATAS_KEHADIRAN = 75;
const BULAN_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const RE_BULAN = /^\d{4}-(0[1-9]|1[0-2])$/;

function parseBulan(raw, now) {
  const bulan = RE_BULAN.test(String(raw || '')) ? String(raw) : now.tanggal.slice(0, 7);
  const [y, m] = bulan.split('-').map(Number);
  const awalBulan = `${bulan}-01`;
  const akhirBulan = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);

  if (awalBulan > now.tanggal) {
    return { bulan, awalBulan, akhirBulan, sampai: null, tanggalList: [] };
  }
  const sampai = akhirBulan > now.tanggal ? now.tanggal : akhirBulan;
  return {
    bulan,
    awalBulan,
    akhirBulan,
    sampai,
    tanggalList: rentangTanggal(awalBulan, sampai),
  };
}

function namaBulanId(bulan) {
  const [y, m] = bulan.split('-').map(Number);
  return `${BULAN_ID[m - 1]} ${y}`;
}

function tglPendekId(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${BULAN_ID[m - 1].slice(0, 3)} ${y}`;
}

function slugify(teks) {
  return String(teks || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Tentukan cakupan gedung secara ketat di backend.
// Fasil selalu dibatasi pada asrama miliknya (parameter asramaId diabaikan).
async function tentukanCakupan(user, queryAsramaId) {
  if (user.role === 'fasil') {
    if (!user.asramaId) {
      return { kosong: true, asramaId: null, asrama: null, namaGedung: 'Belum ditautkan ke gedung' };
    }
    const asrama =
      user.Asrama || (await Asrama.findByPk(user.asramaId, { attributes: ['id', 'kode', 'nama'] }));
    if (!asrama) {
      return { kosong: true, asramaId: null, asrama: null, namaGedung: 'Gedung tidak ditemukan' };
    }
    return {
      kosong: false,
      asramaId: asrama.id,
      asrama: { id: asrama.id, kode: asrama.kode, nama: asrama.nama },
      namaGedung: asrama.nama,
    };
  }

  if (queryAsramaId !== undefined && queryAsramaId !== '') {
    const id = Number(queryAsramaId);
    if (!Number.isInteger(id) || id <= 0) throw httpError(400, 'ID gedung tidak valid');
    const asrama = await Asrama.findByPk(id, { attributes: ['id', 'kode', 'nama'] });
    if (!asrama) throw httpError(404, 'Gedung asrama tidak ditemukan');
    return {
      kosong: false,
      asramaId: asrama.id,
      asrama: { id: asrama.id, kode: asrama.kode, nama: asrama.nama },
      namaGedung: asrama.nama,
    };
  }

  return { kosong: false, asramaId: null, asrama: null, namaGedung: 'Semua Gedung' };
}

function ringkasanKosong() {
  return {
    totalPenghuni: 0,
    rataRataKehadiran: null,
    diBawahBatas: 0,
    totalTidakHadir: 0,
  };
}

// Hitung rekap bulanan memakai satu pemanggilan muatStatus (2 kueri massal: presensi & izin).
async function hitungRekap(user, query, { sertakanHarian = false } = {}) {
  const now = sekarang();
  const periode = parseBulan(query.bulan, now);
  const cakupan = await tentukanCakupan(user, query.asramaId);

  const info = {
    bulan: periode.bulan,
    dari: periode.awalBulan,
    sampai: periode.sampai,
    akhirBulan: periode.akhirBulan,
    batasKehadiran: BATAS_KEHADIRAN,
    asrama: cakupan.asrama,
    namaGedung: cakupan.namaGedung,
    hariDihitung: periode.tanggalList.length,
  };

  if (cakupan.kosong || periode.tanggalList.length === 0) {
    return { info, ringkasan: ringkasanKosong(), data: [], tanggalList: periode.tanggalList };
  }

  const where = {
    role: 'penghuni',
    tanggalMasuk: { [Op.lte]: periode.sampai },
  };
  if (cakupan.asramaId) where.asramaId = cakupan.asramaId;

  const penghuniList = await User.findAll({
    where,
    attributes: ['id', 'name', 'nomorInduk', 'kamar', 'status', 'tanggalMasuk', 'asramaId'],
    include: [{ model: Asrama, attributes: ['id', 'kode', 'nama'] }],
    order: [
      [Asrama, 'kode', 'ASC'],
      ['kamar', 'ASC'],
      ['name', 'ASC'],
    ],
  });

  if (penghuniList.length === 0) {
    return { info, ringkasan: ringkasanKosong(), data: [], tanggalList: periode.tanggalList };
  }

  const lookup = await muatStatus(
    penghuniList.map((p) => p.id),
    periode.awalBulan,
    periode.sampai,
    now
  );

  // Sesi hari ini yang belum dibuka tidak ikut dihitung
  const sesiBelumDibukaHariIni = new Set(
    SESI_KEYS.filter((s) => statusSesi(s, now) === 'belum_dibuka')
  );

  const data = penghuniList.map((p) => {
    let hadir = 0;
    let izin = 0;
    let tidakHadir = 0;
    const harian = sertakanHarian ? [] : null;

    for (const tanggal of periode.tanggalList) {
      const sebelumMasuk = tanggal < p.tanggalMasuk;
      const hariIni = tanggal === now.tanggal;

      for (const sesi of SESI_KEYS) {
        if (sebelumMasuk || (hariIni && sesiBelumDibukaHariIni.has(sesi))) {
          if (harian) harian.push('-');
          continue;
        }
        const { status } = lookup(p.id, tanggal, sesi);
        if (status === 'hadir') {
          hadir += 1;
          if (harian) harian.push('H');
        } else if (status === 'izin') {
          izin += 1;
          if (harian) harian.push('I');
        } else if (status === 'tidak_hadir') {
          tidakHadir += 1;
          if (harian) harian.push('T');
        } else {
          if (harian) harian.push('-');
        }
      }
    }

    const totalSesi = hadir + izin + tidakHadir;
    const persentase = totalSesi > 0 ? Math.round((hadir / totalSesi) * 100) : null;
    const diBawahBatas = persentase !== null && persentase < BATAS_KEHADIRAN;

    const item = {
      penghuni: {
        id: p.id,
        name: p.name,
        nomorInduk: p.nomorInduk,
        kamar: p.kamar,
        status: p.status,
        tanggalMasuk: p.tanggalMasuk,
        Asrama: p.Asrama ? { id: p.Asrama.id, kode: p.Asrama.kode, nama: p.Asrama.nama } : null,
      },
      hadir,
      izin,
      tidakHadir,
      totalSesi,
      persentase,
      diBawahBatas,
    };
    if (harian) item.harian = harian;
    return item;
  });

  const denganPersen = data.filter((d) => d.persentase !== null);
  const ringkasan = {
    totalPenghuni: data.length,
    rataRataKehadiran:
      denganPersen.length > 0
        ? Math.round(denganPersen.reduce((acc, d) => acc + d.persentase, 0) / denganPersen.length)
        : null,
    diBawahBatas: data.filter((d) => d.diBawahBatas).length,
    totalTidakHadir: data.reduce((acc, d) => acc + d.tidakHadir, 0),
  };

  return { info, ringkasan, data, tanggalList: periode.tanggalList };
}

const BORDER_TIPIS = {
  top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
};

const KODE_STYLE = {
  H: { fill: 'FFDCFCE7', font: 'FF15803D', bold: true },
  I: { fill: 'FFDBEAFE', font: 'FF1D4ED8', bold: true },
  T: { fill: 'FFFEE2E2', font: 'FFB91C1C', bold: true },
  '-': { fill: 'FFF2F4F7', font: 'FF98A2B3', bold: false },
};

function bangunWorkbook({ info, ringkasan, data, tanggalList }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistem Absensi Penghuni Asrama UNAND';
  wb.created = new Date();

  const periodeTeks = `${namaBulanId(info.bulan)} (${tglPendekId(info.dari)} – ${tglPendekId(info.sampai)})`;
  const rataTeks = ringkasan.rataRataKehadiran !== null ? `${ringkasan.rataRataKehadiran}%` : '-';

  // ---- Sheet 1: Rekap ----
  const wsRekap = wb.addWorksheet('Rekap');
  wsRekap.mergeCells('A1:K1');
  wsRekap.getCell('A1').value = 'REKAP KEHADIRAN PENGHUNI ASRAMA UNAND';
  wsRekap.getCell('A1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0B6B3A' } };

  wsRekap.mergeCells('A2:K2');
  wsRekap.getCell('A2').value = `Periode: ${periodeTeks}`;
  wsRekap.getCell('A2').font = { name: 'Calibri', size: 11, bold: true };

  wsRekap.mergeCells('A3:K3');
  wsRekap.getCell('A3').value = `Gedung: ${info.namaGedung}`;
  wsRekap.getCell('A3').font = { name: 'Calibri', size: 11 };

  wsRekap.mergeCells('A4:K4');
  wsRekap.getCell('A4').value = `Keterangan: Batas kehadiran ${info.batasKehadiran}%. Baris merah menandakan kehadiran < ${info.batasKehadiran}%. Total penghuni: ${ringkasan.totalPenghuni}, Rata-rata: ${rataTeks}, Di bawah ${info.batasKehadiran}%: ${ringkasan.diBawahBatas}.`;
  wsRekap.getCell('A4').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475467' } };

  const headerRekapRow = 6;
  const headerRekap = [
    'No',
    'NIM',
    'Nama',
    'Gedung',
    'Kamar',
    'Status',
    'Hadir',
    'Izin',
    'Tidak Hadir',
    'Total Sesi',
    'Persentase',
  ];
  const rowH = wsRekap.getRow(headerRekapRow);
  rowH.values = headerRekap;
  rowH.height = 24;
  rowH.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B6B3A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = BORDER_TIPIS;
  });

  data.forEach((item, idx) => {
    const p = item.penghuni;
    const row = wsRekap.addRow([
      idx + 1,
      p.nomorInduk || '-',
      p.name,
      p.Asrama?.nama || '-',
      p.kamar || '-',
      p.status === 'aktif' ? 'Aktif' : 'Tidak Aktif',
      item.hadir,
      item.izin,
      item.tidakHadir,
      item.totalSesi,
      item.persentase !== null ? item.persentase / 100 : '-',
    ]);
    row.height = 20;

    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF172033' } };
      cell.border = BORDER_TIPIS;
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 3 || colNumber === 4 ? 'left' : 'center',
      };
      if (item.diBawahBatas) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      }
    });

    const persenCell = row.getCell(11);
    if (item.persentase !== null) {
      persenCell.numFmt = '0%';
      if (item.diBawahBatas) {
        persenCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
      } else {
        persenCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
      }
    }
  });

  wsRekap.columns = [
    { width: 6 },
    { width: 16 },
    { width: 28 },
    { width: 22 },
    { width: 10 },
    { width: 13 },
    { width: 9 },
    { width: 9 },
    { width: 13 },
    { width: 12 },
    { width: 13 },
  ];
  wsRekap.views = [{ state: 'frozen', ySplit: headerRekapRow }];
  wsRekap.autoFilter = {
    from: { row: headerRekapRow, column: 1 },
    to: { row: headerRekapRow, column: headerRekap.length },
  };

  // ---- Sheet 2: Detail Harian ----
  const wsDetail = wb.addWorksheet('Detail Harian');
  const sesiCols = [];
  for (const tgl of tanggalList) {
    const hari = Number(tgl.slice(8, 10));
    sesiCols.push(`${hari} P`, `${hari} M`);
  }

  wsDetail.mergeCells('A1:E1');
  wsDetail.getCell('A1').value = 'DETAIL HARIAN KEHADIRAN PENGHUNI ASRAMA UNAND';
  wsDetail.getCell('A1').font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0B6B3A' } };

  wsDetail.mergeCells('A2:E2');
  wsDetail.getCell('A2').value = `Periode: ${periodeTeks} | Gedung: ${info.namaGedung}`;
  wsDetail.getCell('A2').font = { name: 'Calibri', size: 11, bold: true };

  wsDetail.mergeCells('A3:E3');
  wsDetail.getCell('A3').value = 'Kode: H = Hadir, I = Izin, T = Tidak Hadir, - = Belum tercatat / sebelum tanggal masuk (P = Pagi, M = Malam)';
  wsDetail.getCell('A3').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475467' } };

  const headerDetailRow = 5;
  const headerDetail = ['No', 'NIM', 'Nama', 'Gedung', 'Kamar', ...sesiCols];
  const rowHD = wsDetail.getRow(headerDetailRow);
  rowHD.values = headerDetail;
  rowHD.height = 24;
  rowHD.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B6B3A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = BORDER_TIPIS;
  });

  data.forEach((item, idx) => {
    const p = item.penghuni;
    const row = wsDetail.addRow([
      idx + 1,
      p.nomorInduk || '-',
      p.name,
      p.Asrama?.nama || '-',
      p.kamar || '-',
      ...(item.harian || []),
    ]);
    row.height = 20;

    row.eachCell((cell, colNumber) => {
      cell.border = BORDER_TIPIS;
      if (colNumber <= 5) {
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF172033' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colNumber === 3 || colNumber === 4 ? 'left' : 'center',
        };
      } else {
        const kode = String(cell.value || '-');
        const st = KODE_STYLE[kode] || KODE_STYLE['-'];
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
        cell.font = { name: 'Calibri', size: 10, bold: st.bold, color: { argb: st.font } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  wsDetail.columns = [
    { width: 6 },
    { width: 16 },
    { width: 26 },
    { width: 20 },
    { width: 10 },
    ...sesiCols.map(() => ({ width: 6 })),
  ];
  wsDetail.views = [{ state: 'frozen', xSplit: 5, ySplit: headerDetailRow }];

  return wb;
}

// GET /api/laporan/rekap?bulan=YYYY-MM&asramaId= (fasil, admin)
exports.rekap = async (req, res, next) => {
  try {
    const { info, ringkasan, data } = await hitungRekap(req.user, req.query);
    res.status(200).json({ success: true, data, info, ringkasan });
  } catch (err) {
    next(err);
  }
};

// GET /api/laporan/rekap/excel?bulan=YYYY-MM&asramaId= (fasil, admin)
exports.excel = async (req, res, next) => {
  try {
    const hasil = await hitungRekap(req.user, req.query, { sertakanHarian: true });
    if (hasil.data.length === 0) {
      throw httpError(404, 'Tidak ada data penghuni pada periode yang dipilih untuk diunduh');
    }

    const wb = bangunWorkbook(hasil);
    const buffer = await wb.xlsx.writeBuffer();
    const slugGedung = hasil.info.asrama ? `-${slugify(hasil.info.asrama.nama)}` : '';
    const namaFile = `rekap-kehadiran-${hasil.info.bulan}${slugGedung}.xlsx`;

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${namaFile}"`);
    res.status(200).send(Buffer.from(buffer));
  } catch (err) {
    next(err);
  }
};

// Diekspor untuk keperluan pengujian unit
exports._internal = { parseBulan, slugify, bangunWorkbook, BATAS_KEHADIRAN };

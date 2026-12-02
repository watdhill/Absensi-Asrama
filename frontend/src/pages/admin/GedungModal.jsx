import { useEffect, useState } from 'react';
import { Crosshair, MapPinOff, Save } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import { Button, Field, Modal } from '../../components/ui';

const KOSONG = {
  nama: '',
  kode: '',
  jenis: 'putra',
  latitude: '',
  longitude: '',
  radius: '200',
};

function validasi(form) {
  const e = {};
  if (!form.nama.trim()) e.nama = 'Nama gedung wajib diisi';
  const kode = form.kode.trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(kode)) e.kode = 'Kode gedung wajib 1–3 huruf (contoh: A, B, INT)';
  if (!['putra', 'putri', 'internasional'].includes(form.jenis)) e.jenis = 'Pilih jenis gedung';

  const latKosong = String(form.latitude).trim() === '';
  const lngKosong = String(form.longitude).trim() === '';
  if (latKosong !== lngKosong) {
    if (latKosong) e.latitude = 'Isi latitude dan longitude keduanya, atau kosongkan keduanya';
    if (lngKosong) e.longitude = 'Isi latitude dan longitude keduanya, atau kosongkan keduanya';
  } else if (!latKosong) {
    const lat = Number(form.latitude);
    const lng = Number(form.longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) e.latitude = 'Latitude harus antara -90 sampai 90';
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) e.longitude = 'Longitude harus antara -180 sampai 180';
  }

  const radius = Number(form.radius);
  if (!String(form.radius).trim() || !Number.isInteger(radius) || radius < 20 || radius > 5000) {
    e.radius = 'Radius harus bilangan bulat 20–5000 meter';
  }
  return e;
}

export default function GedungModal({ open, onClose, initial, onSaved }) {
  const edit = Boolean(initial);
  const toast = useToast();
  const [form, setForm] = useState(KOSONG);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (initial) {
      setForm({
        nama: initial.nama || '',
        kode: initial.kode || '',
        jenis: initial.jenis || 'putra',
        latitude: initial.latitude ?? '',
        longitude: initial.longitude ?? '',
        radius: String(initial.radius ?? 200),
      });
    } else {
      setForm(KOSONG);
    }
  }, [open, initial]);

  const kodeTerkunci =
    edit && (Number(initial?.jumlahKamar || 0) > 0 || Number(initial?.jumlahPenghuni || 0) > 0);

  const set = (k) => (e) => {
    const val = k === 'kode' ? e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) : e.target.value;
    setForm((f) => ({ ...f, [k]: val }));
    if (errors[k]) setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const ambilLokasiSaya = () => {
    if (!navigator.geolocation) {
      return toast.error('Browser Anda tidak mendukung fitur GPS / geolokasi');
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setErrors((er) => ({ ...er, latitude: undefined, longitude: undefined }));
        toast.success('Titik lokasi GPS berhasil diambil');
      },
      (err) => {
        setGpsLoading(false);
        const msg =
          err.code === 1
            ? 'Izin lokasi ditolak oleh browser'
            : 'Gagal mengambil lokasi GPS perangkat';
        toast.error(msg);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const hapusLokasi = () => {
    setForm((f) => ({ ...f, latitude: '', longitude: '' }));
    setErrors((er) => ({ ...er, latitude: undefined, longitude: undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const v = validasi(form);
    setErrors(v);
    if (Object.keys(v).length) return;

    const payload = {
      nama: form.nama.trim(),
      kode: form.kode.trim().toUpperCase(),
      jenis: form.jenis,
      latitude: String(form.latitude).trim() === '' ? null : Number(form.latitude),
      longitude: String(form.longitude).trim() === '' ? null : Number(form.longitude),
      radius: Number(form.radius),
    };

    setBusy(true);
    try {
      const res = edit ? await api.put(`/asrama/${initial.id}`, payload) : await api.post('/asrama', payload);
      toast.success(res.message);
      onSaved?.(res.data);
      onClose();
    } catch (err) {
      toast.error(err.message);
      if (/nama/i.test(err.message)) setErrors((er) => ({ ...er, nama: err.message }));
      if (/kode/i.test(err.message)) setErrors((er) => ({ ...er, kode: err.message }));
      if (/jenis/i.test(err.message)) setErrors((er) => ({ ...er, jenis: err.message }));
      if (/radius/i.test(err.message)) setErrors((er) => ({ ...er, radius: err.message }));
    } finally {
      setBusy(false);
    }
  };

  const adaLokasi = String(form.latitude).trim() !== '' || String(form.longitude).trim() !== '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={edit ? `Edit ${initial.nama}` : 'Tambah Gedung Asrama'}
      subtitle="Lengkapi identitas gedung dan titik pusat geofence presensi"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" form="form-gedung" loading={busy}>
            <Save size={16} /> {edit ? 'Simpan Perubahan' : 'Simpan Gedung'}
          </Button>
        </>
      }
    >
      <form id="form-gedung" className="stack" style={{ gap: 16 }} onSubmit={submit} noValidate>
        <div className="form-grid">
          <Field label="Nama Gedung" required error={errors.nama}>
            <input
              className={`input ${errors.nama ? 'invalid' : ''}`}
              value={form.nama}
              onChange={set('nama')}
              placeholder="Contoh: Asrama Putra A"
              autoFocus
            />
          </Field>
          <Field
            label="Kode Gedung"
            required
            error={errors.kode}
            hint={
              kodeTerkunci
                ? 'Kode terkunci karena gedung sudah punya kamar atau penghuni'
                : '1–3 huruf besar; menjadi awalan nomor kamar (mis. A-101)'
            }
          >
            <input
              className={`input ${errors.kode ? 'invalid' : ''}`}
              value={form.kode}
              onChange={set('kode')}
              placeholder="Contoh: A"
              disabled={kodeTerkunci}
              maxLength={3}
            />
          </Field>
          <Field
            label="Jenis Gedung"
            required
            error={errors.jenis}
            hint="Putra khusus L, Putri khusus P, Internasional menerima L dan P"
          >
            <select className={`select ${errors.jenis ? 'invalid' : ''}`} value={form.jenis} onChange={set('jenis')}>
              <option value="putra">Putra (Laki-laki)</option>
              <option value="putri">Putri (Perempuan)</option>
              <option value="internasional">Internasional (Laki-laki & Perempuan)</option>
            </select>
          </Field>
          <Field label="Radius Geofence (meter)" required error={errors.radius} hint="Rentang 20–5000 meter (default 200 m)">
            <input
              className={`input ${errors.radius ? 'invalid' : ''}`}
              type="number"
              min={20}
              max={5000}
              value={form.radius}
              onChange={set('radius')}
            />
          </Field>
        </div>

        <div className="card" style={{ padding: 14, background: 'var(--bg)' }}>
          <div className="row between wrap" style={{ marginBottom: 12 }}>
            <div>
              <div className="strong">Titik Lokasi Geofence (Opsional)</div>
              <div className="cell-sub">Kosongkan jika presensi gedung ini tidak dibatasi jarak GPS</div>
            </div>
            <div className="row wrap">
              {adaLokasi && (
                <Button type="button" variant="secondary" size="sm" onClick={hapusLokasi}>
                  <MapPinOff size={15} /> Hapus Lokasi
                </Button>
              )}
              <Button type="button" variant="secondary" size="sm" loading={gpsLoading} onClick={ambilLokasiSaya}>
                <Crosshair size={15} /> Pakai Lokasi Saya
              </Button>
            </div>
          </div>
          <div className="form-grid">
            <Field label="Latitude" error={errors.latitude}>
              <input
                className={`input ${errors.latitude ? 'invalid' : ''}`}
                type="number"
                step="any"
                value={form.latitude}
                onChange={set('latitude')}
                placeholder="Contoh: -0.913300"
              />
            </Field>
            <Field label="Longitude" error={errors.longitude}>
              <input
                className={`input ${errors.longitude ? 'invalid' : ''}`}
                type="number"
                step="any"
                value={form.longitude}
                onChange={set('longitude')}
                placeholder="Contoh: 100.460500"
              />
            </Field>
          </div>
        </div>
      </form>
    </Modal>
  );
}


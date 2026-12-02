import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  DoorOpen,
  Layers,
  MapPin,
  Pencil,
  Plus,
  Save,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import { useFetch } from '../../lib/hooks';
import { JENIS_ASRAMA, koordinat } from '../../lib/format';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBox,
  Field,
  Loading,
  Modal,
  PageHead,
  StatCard,
  Tabs,
} from '../../components/ui';
import { JENIS_TONE } from './config';
import GedungModal from './GedungModal';

const normalNomor = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, '');

function TambahKamarModal({ open, onClose, asrama, existingSet, prefillNomor, onSaved }) {
  const toast = useToast();
  const [tab, setTab] = useState('satu');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  const [satu, setSatu] = useState({ nomor: '', lantai: '1', kapasitas: '4' });
  const [lantaiManual, setLantaiManual] = useState(false);
  const [banyak, setBanyak] = useState({
    lantaiMulai: '1',
    lantaiSelesai: '3',
    nomorMulai: '1',
    nomorSelesai: '10',
    kapasitas: '4',
  });

  useEffect(() => {
    if (!open || !asrama) return;
    setErrors({});
    setTab('satu');
    const awalNomor = prefillNomor || `${asrama.kode}-`;
    const tebakLantai = awalNomor.match(new RegExp(`^${asrama.kode}-(\\d)`))?.[1] || '1';
    setSatu({ nomor: awalNomor, lantai: tebakLantai, kapasitas: '4' });
    setLantaiManual(Boolean(prefillNomor));
    setBanyak({
      lantaiMulai: '1',
      lantaiSelesai: '3',
      nomorMulai: '1',
      nomorSelesai: '10',
      kapasitas: '4',
    });
  }, [open, asrama, prefillNomor]);

  if (!asrama) return null;

  const onNomorChange = (e) => {
    const val = normalNomor(e.target.value);
    const tebak = val.match(new RegExp(`^${asrama.kode}-(\\d)`))?.[1];
    setSatu((s) => ({
      ...s,
      nomor: val,
      lantai: !lantaiManual && tebak ? tebak : s.lantai,
    }));
    setErrors((er) => ({ ...er, nomor: undefined }));
  };

  // Pratinjau untuk tambah sekaligus (F-09)
  const l1 = Number(banyak.lantaiMulai);
  const l2 = Number(banyak.lantaiSelesai);
  const n1 = Number(banyak.nomorMulai);
  const n2 = Number(banyak.nomorSelesai);
  const rangeValid =
    Number.isInteger(l1) &&
    Number.isInteger(l2) &&
    Number.isInteger(n1) &&
    Number.isInteger(n2) &&
    l1 >= 1 &&
    l1 <= l2 &&
    l2 <= 20 &&
    n1 >= 1 &&
    n1 <= n2 &&
    n2 <= 99;

  let previewList = [];
  let previewSudahAda = 0;
  if (rangeValid) {
    for (let l = l1; l <= l2; l++) {
      for (let n = n1; n <= n2; n++) {
        const nomor = `${asrama.kode}-${l}${String(n).padStart(2, '0')}`;
        previewList.push(nomor);
        if (existingSet.has(nomor)) previewSudahAda++;
      }
    }
  }

  const submit = async (e) => {
    e.preventDefault();
    const err = {};

    if (tab === 'satu') {
      const nomor = normalNomor(satu.nomor);
      const lantai = Number(satu.lantai);
      const kapasitas = Number(satu.kapasitas);
      if (!nomor || !nomor.startsWith(`${asrama.kode}-`) || nomor.length <= asrama.kode.length + 1) {
        err.nomor = `Nomor kamar wajib diawali "${asrama.kode}-" (contoh: ${asrama.kode}-101)`;
      }
      if (!Number.isInteger(lantai) || lantai < 1) err.lantai = 'Lantai minimal 1';
      if (!Number.isInteger(kapasitas) || kapasitas < 1 || kapasitas > 12) err.kapasitas = 'Kapasitas harus 1–12 penghuni';
      setErrors(err);
      if (Object.keys(err).length) return;

      setBusy(true);
      try {
        const res = await api.post(`/asrama/${asrama.id}/kamar`, { nomor, lantai, kapasitas });
        toast.success(res.message);
        onSaved();
        onClose();
      } catch (ex) {
        toast.error(ex.message);
        setErrors({ nomor: ex.message });
      } finally {
        setBusy(false);
      }
      return;
    }

    const kapasitas = Number(banyak.kapasitas);
    if (!Number.isInteger(l1) || l1 < 1 || l1 > 20) err.lantaiMulai = 'Lantai 1–20';
    if (!Number.isInteger(l2) || l2 < 1 || l2 > 20 || l2 < l1) err.lantaiSelesai = 'Harus ≥ lantai awal (maks 20)';
    if (!Number.isInteger(n1) || n1 < 1 || n1 > 99) err.nomorMulai = 'Nomor 1–99';
    if (!Number.isInteger(n2) || n2 < 1 || n2 > 99 || n2 < n1) err.nomorSelesai = 'Harus ≥ nomor awal (maks 99)';
    if (!Number.isInteger(kapasitas) || kapasitas < 1 || kapasitas > 12) err.kapasitasBanyak = 'Kapasitas 1–12';
    setErrors(err);
    if (Object.keys(err).length) return;

    setBusy(true);
    try {
      const res = await api.post(`/asrama/${asrama.id}/kamar`, {
        mode: 'banyak',
        lantaiMulai: l1,
        lantaiSelesai: l2,
        nomorMulai: n1,
        nomorSelesai: n2,
        kapasitas,
      });
      toast.success(res.message);
      onSaved();
      onClose();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={`Tambah Kamar — ${asrama.nama}`}
      subtitle="Tambahkan satu kamar atau buat puluhan kamar sekaligus per lantai"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Batal
          </Button>
          <Button type="submit" form="form-tambah-kamar" loading={busy}>
            <Plus size={16} />{' '}
            {tab === 'satu'
              ? 'Tambah Kamar'
              : `Simpan ${Math.max(0, previewList.length - previewSudahAda)} Kamar`}
          </Button>
        </>
      }
    >
      <div style={{ margin: '-18px -22px 18px' }}>
        <Tabs
          value={tab}
          onChange={(v) => {
            setTab(v);
            setErrors({});
          }}
          tabs={[
            { value: 'satu', label: 'Tambah Satu Kamar' },
            { value: 'banyak', label: 'Sekaligus per Lantai' },
          ]}
        />
      </div>

      <form id="form-tambah-kamar" onSubmit={submit} noValidate>
        {tab === 'satu' ? (
          <div className="form-grid">
            <Field
              label="Nomor Kamar"
              required
              error={errors.nomor}
              hint={`Wajib diawali "${asrama.kode}-", otomatis huruf besar tanpa spasi`}
            >
              <input
                className={`input ${errors.nomor ? 'invalid' : ''}`}
                value={satu.nomor}
                onChange={onNomorChange}
                placeholder={`${asrama.kode}-101`}
                autoFocus
              />
            </Field>
            <Field label="Lantai" required error={errors.lantai}>
              <input
                className={`input ${errors.lantai ? 'invalid' : ''}`}
                type="number"
                min={1}
                value={satu.lantai}
                onChange={(e) => {
                  setLantaiManual(true);
                  setSatu((s) => ({ ...s, lantai: e.target.value }));
                  setErrors((er) => ({ ...er, lantai: undefined }));
                }}
              />
            </Field>
            <Field label="Kapasitas (penghuni)" required error={errors.kapasitas} hint="1–12 penghuni (default 4)">
              <input
                className={`input ${errors.kapasitas ? 'invalid' : ''}`}
                type="number"
                min={1}
                max={12}
                value={satu.kapasitas}
                onChange={(e) => {
                  setSatu((s) => ({ ...s, kapasitas: e.target.value }));
                  setErrors((er) => ({ ...er, kapasitas: undefined }));
                }}
              />
            </Field>
          </div>
        ) : (
          <div className="stack" style={{ gap: 16 }}>
            <div className="form-grid">
              <Field label="Dari Lantai" required error={errors.lantaiMulai} hint="1–20">
                <input
                  className={`input ${errors.lantaiMulai ? 'invalid' : ''}`}
                  type="number"
                  min={1}
                  max={20}
                  value={banyak.lantaiMulai}
                  onChange={(e) => setBanyak((b) => ({ ...b, lantaiMulai: e.target.value }))}
                />
              </Field>
              <Field label="Sampai Lantai" required error={errors.lantaiSelesai} hint="1–20">
                <input
                  className={`input ${errors.lantaiSelesai ? 'invalid' : ''}`}
                  type="number"
                  min={1}
                  max={20}
                  value={banyak.lantaiSelesai}
                  onChange={(e) => setBanyak((b) => ({ ...b, lantaiSelesai: e.target.value }))}
                />
              </Field>
              <Field label="Nomor Awal per Lantai" required error={errors.nomorMulai} hint="1–99">
                <input
                  className={`input ${errors.nomorMulai ? 'invalid' : ''}`}
                  type="number"
                  min={1}
                  max={99}
                  value={banyak.nomorMulai}
                  onChange={(e) => setBanyak((b) => ({ ...b, nomorMulai: e.target.value }))}
                />
              </Field>
              <Field label="Nomor Akhir per Lantai" required error={errors.nomorSelesai} hint="1–99">
                <input
                  className={`input ${errors.nomorSelesai ? 'invalid' : ''}`}
                  type="number"
                  min={1}
                  max={99}
                  value={banyak.nomorSelesai}
                  onChange={(e) => setBanyak((b) => ({ ...b, nomorSelesai: e.target.value }))}
                />
              </Field>
              <Field label="Kapasitas per Kamar" required error={errors.kapasitasBanyak} hint="1–12 penghuni (default 4)">
                <input
                  className={`input ${errors.kapasitasBanyak ? 'invalid' : ''}`}
                  type="number"
                  min={1}
                  max={12}
                  value={banyak.kapasitas}
                  onChange={(e) => setBanyak((b) => ({ ...b, kapasitas: e.target.value }))}
                />
              </Field>
            </div>

            {rangeValid && (
              <div className="card" style={{ padding: 14, background: 'var(--bg)' }}>
                <div className="strong" style={{ marginBottom: 4 }}>
                  Pratinjau: {previewList.length} kamar ({previewList.length - previewSudahAda} baru
                  {previewSudahAda > 0 ? `, ${previewSudahAda} sudah ada & akan dilewati` : ''})
                </div>
                <div className="cell-sub">
                  Contoh nomor:{' '}
                  <b>
                    {previewList.slice(0, 4).join(', ')}
                    {previewList.length > 4 ? ` ... ${previewList[previewList.length - 1]}` : ''}
                  </b>
                </div>
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

function DetailKamarModal({ kamar, onClose, onSaved, onDaftarkan }) {
  const toast = useToast();
  const [lantai, setLantai] = useState('1');
  const [kapasitas, setKapasitas] = useState('4');
  const [busy, setBusy] = useState(false);
  const [konfirmHapus, setKonfirmHapus] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!kamar) return;
    setLantai(String(kamar.lantai ?? 1));
    setKapasitas(String(kamar.kapasitas ?? 4));
    setError('');
    setKonfirmHapus(false);
  }, [kamar]);

  if (!kamar) return null;

  const simpan = async (e) => {
    e.preventDefault();
    const l = Number(lantai);
    const k = Number(kapasitas);
    if (!Number.isInteger(l) || l < 1) return setError('Lantai minimal 1');
    if (!Number.isInteger(k) || k < 1 || k > 12) return setError('Kapasitas harus 1–12 penghuni');
    if (k < kamar.terisi) return setError(`Kapasitas tidak boleh kurang dari jumlah penghuni saat ini (${kamar.terisi})`);

    setBusy(true);
    setError('');
    try {
      const res = await api.put(`/kamar/${kamar.id}`, { lantai: l, kapasitas: k });
      toast.success(res.message);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const hapus = async () => {
    try {
      const res = await api.del(`/kamar/${kamar.id}`);
      toast.success(res.message);
      setKonfirmHapus(false);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err.message);
      setKonfirmHapus(false);
    }
  };

  return (
    <>
      <Modal
        open={Boolean(kamar)}
        onClose={onClose}
        busy={busy}
        title={`Kamar ${kamar.kamar}`}
        subtitle={
          kamar.terdaftar
            ? `Lantai ${kamar.lantai} • Terisi ${kamar.terisi}/${kamar.kapasitas} penghuni`
            : 'Kamar belum terdaftar di data kamar gedung'
        }
        footer={
          kamar.terdaftar ? (
            <div className="row between" style={{ width: '100%' }}>
              <Button
                type="button"
                variant="danger-outline"
                disabled={kamar.terisi > 0 || busy}
                title={kamar.terisi > 0 ? 'Kamar berpenghuni tidak bisa dihapus' : 'Hapus kamar kosong'}
                onClick={() => setKonfirmHapus(true)}
              >
                <Trash2 size={16} /> Hapus Kamar
              </Button>
              <div className="row">
                <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
                  Tutup
                </Button>
                <Button type="submit" form="form-edit-kamar" loading={busy}>
                  <Save size={16} /> Simpan
                </Button>
              </div>
            </div>
          ) : (
            <>
              <Button type="button" variant="secondary" onClick={onClose}>
                Tutup
              </Button>
              <Button type="button" onClick={() => onDaftarkan(kamar.kamar)}>
                <Plus size={16} /> Daftarkan Kamar Ini
              </Button>
            </>
          )
        }
      >
        <div className="stack" style={{ gap: 16 }}>
          <div className="row wrap">
            {!kamar.terdaftar ? (
              <Badge status="ditolak">Belum terdaftar</Badge>
            ) : kamar.penuh ? (
              <Badge status="menunggu">Penuh ({kamar.terisi}/{kamar.kapasitas})</Badge>
            ) : kamar.terisi > 0 ? (
              <Badge status="aktif">Terisi ({kamar.terisi}/{kamar.kapasitas})</Badge>
            ) : (
              <Badge status="nonaktif">Kosong (0/{kamar.kapasitas})</Badge>
            )}
            {kamar.jenisKelamin && (
              <Badge status="izin">{kamar.jenisKelamin === 'L' ? 'Khusus Laki-laki' : 'Khusus Perempuan'}</Badge>
            )}
          </div>

          <div>
            <div className="label" style={{ marginBottom: 8 }}>
              Daftar Penghuni ({kamar.penghuni.length})
            </div>
            {kamar.penghuni.length === 0 ? (
              <div className="card" style={{ padding: 14, color: 'var(--text-2)' }}>
                Belum ada penghuni aktif di kamar ini.
              </div>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                {kamar.penghuni.map((p) => (
                  <div key={p.id} className="card row between" style={{ padding: '10px 14px' }}>
                    <div>
                      <div className="strong">{p.name}</div>
                      <div className="cell-sub">NIM: {p.nomorInduk || '-'}</div>
                    </div>
                    <span className="badge tone-muted">{p.jenisKelamin || '-'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {kamar.terdaftar && (
            <form id="form-edit-kamar" onSubmit={simpan} className="stack" style={{ gap: 12 }}>
              <div className="form-grid">
                <Field label="Lantai" required>
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={lantai}
                    onChange={(e) => {
                      setLantai(e.target.value);
                      setError('');
                    }}
                  />
                </Field>
                <Field
                  label="Kapasitas"
                  required
                  hint={`Minimal ${Math.max(1, kamar.terisi)}, maksimal 12`}
                >
                  <input
                    className="input"
                    type="number"
                    min={Math.max(1, kamar.terisi)}
                    max={12}
                    value={kapasitas}
                    onChange={(e) => {
                      setKapasitas(e.target.value);
                      setError('');
                    }}
                  />
                </Field>
              </div>
              {error && <span className="field-error">{error}</span>}
              {kamar.terisi > 0 && (
                <div className="cell-sub">
                  Kamar hanya dapat dihapus apabila sudah kosong (0 penghuni aktif).
                </div>
              )}
            </form>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={konfirmHapus}
        onClose={() => setKonfirmHapus(false)}
        onConfirm={hapus}
        tone="danger"
        icon={Trash2}
        title={`Hapus kamar ${kamar.kamar}?`}
        message="Kamar kosong ini akan dihapus permanen dari daftar kamar gedung."
        confirmLabel="Hapus Kamar"
      />
    </>
  );
}

export default function DetailAsrama() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const q = useFetch(() => api.get(`/asrama/${id}/kamar`), [id]);

  const [editGedung, setEditGedung] = useState(false);
  const [hapusGedung, setHapusGedung] = useState(false);
  const [tambahKamar, setTambahKamar] = useState(false);
  const [prefillNomor, setPrefillNomor] = useState('');
  const [kamarTerpilih, setKamarTerpilih] = useState(null);

  if (q.error) return <ErrorBox message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading />;

  const asrama = q.data.asrama;
  const semuaKamar = q.data.data || [];
  const terdaftar = semuaKamar.filter((k) => k.terdaftar);
  const belumTerdaftar = semuaKamar.filter((k) => !k.terdaftar);
  const existingSet = new Set(terdaftar.map((k) => k.kamar));

  // Kelompokkan kamar terdaftar per lantai
  const perLantai = new Map();
  for (const k of terdaftar) {
    if (!perLantai.has(k.lantai)) perLantai.set(k.lantai, []);
    perLantai.get(k.lantai).push(k);
  }
  const daftarLantai = Array.from(perLantai.entries()).sort((a, b) => a[0] - b[0]);

  const kamarPenuh = terdaftar.filter((k) => k.penuh).length;

  const konfirmasiHapusGedung = async () => {
    try {
      const res = await api.del(`/asrama/${asrama.id}`);
      toast.success(res.message);
      navigate('/asrama', { replace: true });
    } catch (err) {
      toast.error(err.message);
      setHapusGedung(false);
    }
  };

  return (
    <div className="stack">
      <div>
        <button className="back-link" onClick={() => navigate('/asrama')}>
          <ArrowLeft size={16} /> Kembali ke Gedung & Kamar
        </button>
        <PageHead
          title={`${asrama.nama} (${asrama.kode})`}
          subtitle={
            asrama.latitude != null && asrama.longitude != null
              ? `${JENIS_ASRAMA[asrama.jenis]} • Lokasi ${koordinat(asrama.latitude, asrama.longitude)} • Radius ${asrama.radius} m`
              : `${JENIS_ASRAMA[asrama.jenis]} • Tanpa batas lokasi geofence`
          }
        >
          <Button variant="secondary" onClick={() => setEditGedung(true)}>
            <Pencil size={16} /> Edit Gedung
          </Button>
          <Button variant="danger-outline" onClick={() => setHapusGedung(true)}>
            <Trash2 size={16} /> Hapus Gedung
          </Button>
          <Button
            onClick={() => {
              setPrefillNomor('');
              setTambahKamar(true);
            }}
          >
            <Plus size={18} /> Tambah Kamar
          </Button>
        </PageHead>
      </div>

      <div className="grid grid-4">
        <StatCard
          icon={Users}
          label="Penghuni Aktif"
          value={`${asrama.jumlahPenghuni} / ${asrama.kapasitasTotal}`}
          hint="terisi / kapasitas total"
        />
        <StatCard
          icon={DoorOpen}
          tone="info"
          label="Kamar Terisi"
          value={`${asrama.kamarTerisi} / ${asrama.jumlahKamar}`}
          hint="kamar berpenghuni"
        />
        <StatCard
          icon={Layers}
          tone="warning"
          label="Kamar Penuh"
          value={kamarPenuh}
          hint={`dari ${terdaftar.length} kamar terdaftar`}
        />
        <StatCard
          icon={MapPin}
          tone="success"
          label="Geofence"
          value={asrama.latitude != null ? `${asrama.radius} m` : 'Nonaktif'}
          hint={asrama.latitude != null ? 'radius presensi' : 'lokasi belum diatur'}
        />
      </div>

      <div className="card card-pad row between wrap">
        <div className="row wrap" style={{ gap: 18 }}>
          <span className="row" style={{ gap: 6 }}>
            <span className="kamar-dot kosong" /> Kosong
          </span>
          <span className="row" style={{ gap: 6 }}>
            <span className="kamar-dot sebagian" /> Terisi sebagian
          </span>
          <span className="row" style={{ gap: 6 }}>
            <span className="kamar-dot penuh" /> Penuh
          </span>
          <span className="row" style={{ gap: 6 }}>
            <span className="kamar-dot" style={{ borderStyle: 'dashed', borderColor: 'var(--danger)' }} /> Belum terdaftar
          </span>
        </div>
        <span className={`badge tone-${JENIS_TONE[asrama.jenis]}`}>Gedung {JENIS_ASRAMA[asrama.jenis]}</span>
      </div>

      {belumTerdaftar.length > 0 && (
        <section className="card" style={{ borderColor: '#fca5a5' }}>
          <div className="card-head">
            <div className="row">
              <AlertTriangle size={18} color="var(--danger)" />
              <div>
                <h2>Kamar Belum Terdaftar</h2>
                <div className="card-sub">
                  Ditempati penghuni dari data lama, belum masuk daftar kamar gedung ini
                </div>
              </div>
            </div>
            <span className="badge tone-danger">{belumTerdaftar.length} kamar</span>
          </div>
          <div className="card-pad">
            <div className="kamar-grid">
              {belumTerdaftar.map((k) => (
                <button key={k.kamar} className="kamar-tile liar" onClick={() => setKamarTerpilih(k)}>
                  <div className="row between" style={{ width: '100%' }}>
                    <span className="strong">{k.kamar}</span>
                    {k.jenisKelamin && <span className="small muted">{k.jenisKelamin}</span>}
                  </div>
                  <span className="small" style={{ color: 'var(--danger-text)' }}>
                    {k.terisi} penghuni • belum terdaftar
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {daftarLantai.length === 0 ? (
        <div className="card">
          <EmptyState icon={Building2} title="Belum ada kamar terdaftar">
            <p className="muted" style={{ marginBottom: 14 }}>
              Tambahkan kamar satu per satu atau buat sekaligus per lantai.
            </p>
            <Button
              onClick={() => {
                setPrefillNomor('');
                setTambahKamar(true);
              }}
            >
              <Plus size={16} /> Tambah Kamar
            </Button>
          </EmptyState>
        </div>
      ) : (
        daftarLantai.map(([lantai, rooms]) => {
          const terisiLantai = rooms.reduce((s, r) => s + r.terisi, 0);
          const kapLantai = rooms.reduce((s, r) => s + r.kapasitas, 0);
          return (
            <section key={lantai} className="card">
              <div className="card-head">
                <div>
                  <h2>Lantai {lantai}</h2>
                  <div className="card-sub">
                    {rooms.length} kamar • {terisiLantai}/{kapLantai} penghuni
                  </div>
                </div>
              </div>
              <div className="card-pad">
                <div className="kamar-grid">
                  {rooms.map((k) => {
                    const statusCls = k.penuh ? 'penuh' : k.terisi > 0 ? 'sebagian' : 'kosong';
                    return (
                      <button
                        key={k.id}
                        className={`kamar-tile ${statusCls}`}
                        onClick={() => setKamarTerpilih(k)}
                      >
                        <div className="row between" style={{ width: '100%' }}>
                          <span className="strong">{k.kamar}</span>
                          {k.jenisKelamin && <span className="small muted">{k.jenisKelamin}</span>}
                        </div>
                        <span className="small muted">
                          {k.terisi}/{k.kapasitas} {k.penuh ? '• Penuh' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          );
        })
      )}

      <GedungModal
        open={editGedung}
        onClose={() => setEditGedung(false)}
        initial={asrama}
        onSaved={() => q.reload()}
      />

      <TambahKamarModal
        open={tambahKamar}
        onClose={() => setTambahKamar(false)}
        asrama={asrama}
        existingSet={existingSet}
        prefillNomor={prefillNomor}
        onSaved={() => q.reload()}
      />

      <DetailKamarModal
        kamar={kamarTerpilih}
        onClose={() => setKamarTerpilih(null)}
        onSaved={() => q.reload()}
        onDaftarkan={(nomor) => {
          setKamarTerpilih(null);
          setPrefillNomor(nomor);
          setTambahKamar(true);
        }}
      />

      <ConfirmDialog
        open={hapusGedung}
        onClose={() => setHapusGedung(false)}
        onConfirm={konfirmasiHapusGedung}
        tone="danger"
        icon={Trash2}
        title={`Hapus ${asrama.nama}?`}
        message="Seluruh kamar di gedung ini ikut terhapus. Penghapusan hanya bisa dilakukan jika tidak ada penghuni atau fasilitator di gedung ini."
        confirmLabel="Hapus Gedung"
      />
    </div>
  );
}


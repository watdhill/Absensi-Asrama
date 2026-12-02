import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, DoorOpen, MapPin, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import { useFetch } from '../../lib/hooks';
import { JENIS_ASRAMA } from '../../lib/format';
import { ActionMenu, Button, ConfirmDialog, EmptyState, ErrorBox, Loading, PageHead, StatCard } from '../../components/ui';
import { JENIS_TONE } from './config';
import GedungModal from './GedungModal';

export default function Asrama() {
  const navigate = useNavigate();
  const toast = useToast();
  const q = useFetch(() => api.get('/asrama'), []);

  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [hapusItem, setHapusItem] = useState(null);

  if (q.error) return <ErrorBox message={q.error} onRetry={q.reload} />;
  if (!q.data) return <Loading />;

  const list = q.data.data || [];
  const totalGedung = list.length;
  const totalKamar = list.reduce((s, a) => s + Number(a.jumlahKamar || 0), 0);
  const totalTerisi = list.reduce((s, a) => s + Number(a.kamarTerisi || 0), 0);
  const totalPenghuni = list.reduce((s, a) => s + Number(a.jumlahPenghuni || 0), 0);
  const totalKapasitas = list.reduce((s, a) => s + Number(a.kapasitasTotal || 0), 0);

  const bukaTambah = () => {
    setEditItem(null);
    setModalOpen(true);
  };

  const bukaEdit = (a) => {
    setEditItem(a);
    setModalOpen(true);
  };

  const konfirmasiHapus = async () => {
    try {
      const res = await api.del(`/asrama/${hapusItem.id}`);
      toast.success(res.message);
      setHapusItem(null);
      q.reload();
    } catch (err) {
      toast.error(err.message);
      setHapusItem(null);
    }
  };

  return (
    <div className="stack">
      <PageHead title="Gedung & Kamar" subtitle="Kelola gedung asrama, kapasitas kamar, dan titik lokasi presensi">
        <Button onClick={bukaTambah}>
          <Plus size={18} /> Tambah Gedung
        </Button>
      </PageHead>

      <div className="grid grid-4">
        <StatCard icon={Building2} label="Total Gedung" value={totalGedung} hint="gedung terdaftar" />
        <StatCard icon={DoorOpen} tone="info" label="Total Kamar" value={totalKamar} hint={`${totalTerisi} kamar berpenghuni`} />
        <StatCard icon={Users} tone="success" label="Penghuni Aktif" value={totalPenghuni} hint={`dari ${totalKapasitas} kapasitas`} />
        <StatCard
          icon={Building2}
          tone="warning"
          label="Okupansi"
          value={totalKapasitas ? `${Math.round((totalPenghuni / totalKapasitas) * 100)}%` : '0%'}
          hint="tingkat hunian asrama"
        />
      </div>

      {list.length === 0 ? (
        <div className="card">
          <EmptyState icon={Building2} title="Belum ada gedung asrama">
            <p className="muted" style={{ marginBottom: 14 }}>
              Tambahkan gedung asrama pertama untuk mulai mendaftarkan kamar dan menempatkan penghuni.
            </p>
            <Button onClick={bukaTambah}>
              <Plus size={16} /> Tambah Gedung
            </Button>
          </EmptyState>
        </div>
      ) : (
        <div className="grid grid-3">
          {list.map((a) => {
            const penghuni = Number(a.jumlahPenghuni || 0);
            const kapasitas = Number(a.kapasitasTotal || 0);
            const kamarTerisi = Number(a.kamarTerisi || 0);
            const jumlahKamar = Number(a.jumlahKamar || 0);

            return (
              <div
                key={a.id}
                role="button"
                tabIndex={0}
                className="card gedung-card"
                onClick={() => navigate(`/asrama/${a.id}`)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && navigate(`/asrama/${a.id}`)}
              >
                <div className="row between" style={{ width: '100%', alignItems: 'flex-start' }}>
                  <div className="row" style={{ minWidth: 0 }}>
                    <span className="avatar" style={{ width: 42, height: 42, fontSize: 14 }}>
                      {a.kode}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="strong" style={{ fontSize: 16 }}>
                        {a.nama}
                      </div>
                      <span className={`badge tone-${JENIS_TONE[a.jenis]}`} style={{ marginTop: 4 }}>
                        {JENIS_ASRAMA[a.jenis]}
                      </span>
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <ActionMenu
                      items={[
                        { label: 'Kelola Kamar', icon: DoorOpen, onClick: () => navigate(`/asrama/${a.id}`) },
                        { label: 'Edit Gedung', icon: Pencil, onClick: () => bukaEdit(a) },
                        { label: 'Hapus Gedung', icon: Trash2, danger: true, onClick: () => setHapusItem(a) },
                      ]}
                    />
                  </div>
                </div>

                <div className="gedung-stat">
                  <span>
                    <Users size={15} /> {penghuni} / {kapasitas} penghuni
                  </span>
                  <span>
                    <DoorOpen size={15} /> {kamarTerisi} / {jumlahKamar} kamar terisi
                  </span>
                  <span>
                    <MapPin size={15} />{' '}
                    {a.latitude != null && a.longitude != null ? `Geofence ${a.radius} m` : 'Tanpa geofence'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <GedungModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initial={editItem}
        onSaved={() => q.reload()}
      />

      <ConfirmDialog
        open={Boolean(hapusItem)}
        onClose={() => setHapusItem(null)}
        onConfirm={konfirmasiHapus}
        tone="danger"
        icon={Trash2}
        title={`Hapus ${hapusItem?.nama}?`}
        message="Seluruh kamar di gedung ini ikut terhapus. Penghapusan hanya bisa dilakukan jika tidak ada penghuni atau fasilitator di gedung ini."
        confirmLabel="Hapus Gedung"
      />
    </div>
  );
}


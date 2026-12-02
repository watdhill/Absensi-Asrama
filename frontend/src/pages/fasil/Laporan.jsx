import { useMemo, useState } from 'react';
import {
  CircleX,
  ClipboardList,
  FileSpreadsheet,
  Percent,
  Printer,
  SearchX,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useFetch } from '../../lib/hooks';
import { hariIniWIB, namaBulan, tglPendek } from '../../lib/format';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBox,
  Loading,
  PageHead,
  SearchInput,
  StatCard,
} from '../../components/ui';

const bulanIni = () => hariIniWIB().slice(0, 7);

function slugGedung(nama) {
  return String(nama || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default function Laporan() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user.role === 'admin';

  const [bulan, setBulan] = useState(bulanIni);
  const [asramaId, setAsramaId] = useState('');
  const [cari, setCari] = useState('');
  const [hanyaKurang, setHanyaKurang] = useState(false);
  const [urutan, setUrutan] = useState('default');
  const [mengunduh, setMengunduh] = useState(false);

  const query = useMemo(
    () => ({ bulan, ...(isAdmin && asramaId ? { asramaId } : {}) }),
    [bulan, isAdmin, asramaId]
  );

  const q = useFetch(() => api.get('/laporan/rekap', query), [query]);
  const asrama = useFetch(() => (isAdmin ? api.get('/asrama') : Promise.resolve(null)), [isAdmin]);

  const semuaBaris = useMemo(() => q.data?.data || [], [q.data]);
  const info = q.data?.info;
  const ringkasan = q.data?.ringkasan;
  const batas = info?.batasKehadiran ?? 75;

  const namaGedung =
    info?.namaGedung || (isAdmin ? 'Semua Gedung' : user.Asrama?.nama || 'Asrama UNAND');

  const rows = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    let list = semuaBaris;

    if (kata) {
      list = list.filter((r) => {
        const nama = (r.penghuni.name || '').toLowerCase();
        const nim = (r.penghuni.nomorInduk || '').toLowerCase();
        return nama.includes(kata) || nim.includes(kata);
      });
    }

    if (hanyaKurang) {
      list = list.filter((r) => r.diBawahBatas);
    }

    if (urutan === 'terendah') {
      list = [...list].sort((a, b) => {
        if (a.persentase === null && b.persentase === null) return 0;
        if (a.persentase === null) return 1;
        if (b.persentase === null) return -1;
        return a.persentase - b.persentase;
      });
    }

    return list;
  }, [semuaBaris, cari, hanyaKurang, urutan]);

  const unduhExcel = async () => {
    setMengunduh(true);
    try {
      const slug = info?.asrama ? `-${slugGedung(info.asrama.nama)}` : '';
      const namaFile = `rekap-kehadiran-${info?.bulan || bulan}${slug}.xlsx`;
      await api.unduh('/laporan/rekap/excel', query, namaFile);
      toast.success('File Excel rekap kehadiran berhasil diunduh');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setMengunduh(false);
    }
  };

  const rentangInfo =
    info?.dari && info?.sampai
      ? `${tglPendek(info.dari)} – ${tglPendek(info.sampai)}`
      : 'Periode belum dimulai';

  return (
    <>
      <PageHead
        title="Laporan Kehadiran"
        subtitle={`${namaGedung} • ${namaBulan(bulan)} (${rentangInfo})`}
      >
        <Button
          variant="secondary"
          onClick={() => window.print()}
          disabled={q.loading && !q.data}
        >
          <Printer size={16} /> Cetak / PDF
        </Button>
        <Button onClick={unduhExcel} loading={mengunduh} disabled={q.loading && !q.data}>
          <FileSpreadsheet size={16} /> Unduh Excel
        </Button>
      </PageHead>

      {/* Header khusus saat halaman dicetak */}
      <div className="print-only laporan-kop">
        <h1>Laporan Rekap Kehadiran Penghuni — Asrama UNAND</h1>
        <p className="small muted">
          Periode: {namaBulan(bulan)} ({rentangInfo}) • Gedung: {namaGedung} • Batas kehadiran
          minimal {batas}%
        </p>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <StatCard
          icon={Users}
          tone="primary"
          label="Total Penghuni"
          value={ringkasan ? ringkasan.totalPenghuni : '-'}
          hint={namaGedung}
        />
        <StatCard
          icon={Percent}
          tone={
            ringkasan?.rataRataKehadiran != null && ringkasan.rataRataKehadiran < batas
              ? 'danger'
              : 'success'
          }
          label="Rata-rata Kehadiran"
          value={
            ringkasan
              ? ringkasan.rataRataKehadiran !== null
                ? `${ringkasan.rataRataKehadiran}%`
                : '-'
              : '-'
          }
          hint={`batas minimal ${batas}%`}
        />
        <StatCard
          icon={TriangleAlert}
          tone="danger"
          label={`Di Bawah ${batas}%`}
          value={ringkasan ? ringkasan.diBawahBatas : '-'}
          hint="penghuni perlu tindak lanjut"
        />
        <StatCard
          icon={CircleX}
          tone="warning"
          label="Total Tidak Hadir"
          value={ringkasan ? ringkasan.totalTidakHadir : '-'}
          hint="sesi tidak hadir"
        />
      </div>

      <section className="card">
        <div className="toolbar no-print">
          <SearchInput
            value={cari}
            onChange={setCari}
            placeholder="Cari nama atau NIM penghuni..."
          />
          <input
            type="month"
            className="input"
            value={bulan}
            max={bulanIni()}
            onChange={(e) => {
              if (e.target.value) setBulan(e.target.value);
            }}
            aria-label="Bulan"
          />
          {isAdmin && (
            <select
              className="select"
              value={asramaId}
              onChange={(e) => setAsramaId(e.target.value)}
              aria-label="Gedung"
            >
              <option value="">Semua Gedung</option>
              {asrama.data?.data?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nama}
                </option>
              ))}
            </select>
          )}
          <select
            className="select"
            value={urutan}
            onChange={(e) => setUrutan(e.target.value)}
            aria-label="Urutkan"
          >
            <option value="default">Urutan Default</option>
            <option value="terendah">Kehadiran Terendah</option>
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={hanyaKurang}
              onChange={(e) => setHanyaKurang(e.target.checked)}
            />
            Hanya &lt; {batas}%
          </label>
        </div>

        {q.error ? (
          <div className="card-pad">
            <ErrorBox message={q.error} onRetry={q.reload} />
          </div>
        ) : q.loading && !q.data ? (
          <Loading />
        ) : semuaBaris.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title="Belum ada data rekap pada periode ini">
            Tidak ada penghuni tercatat pada {namaBulan(bulan)} untuk {namaGedung}.
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState icon={SearchX} title="Tidak ada penghuni yang cocok">
            Coba ubah kata kunci pencarian atau nonaktifkan filter &ldquo;Hanya &lt; {batas}%&rdquo;.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>NIM</th>
                  <th>Nama</th>
                  <th>Gedung</th>
                  <th>Kamar</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Hadir</th>
                  <th style={{ textAlign: 'right' }}>Izin</th>
                  <th style={{ textAlign: 'right' }}>Tidak Hadir</th>
                  <th style={{ textAlign: 'right' }}>Total Sesi</th>
                  <th style={{ textAlign: 'right' }}>Persentase</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const p = row.penghuni;
                  return (
                    <tr key={p.id} className={row.diBawahBatas ? 'baris-kurang' : undefined}>
                      <td className="num">{p.nomorInduk || '-'}</td>
                      <td className="cell-main">{p.name}</td>
                      <td>{p.Asrama?.nama || '-'}</td>
                      <td>{p.kamar || '-'}</td>
                      <td>
                        <Badge status={p.status} />
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {row.hadir}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {row.izin}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {row.tidakHadir}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {row.totalSesi}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {row.persentase === null ? (
                          <span className="muted">-</span>
                        ) : (
                          <span
                            className={`badge ${row.diBawahBatas ? 'tone-danger' : 'tone-success'}`}
                          >
                            {row.persentase}%
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {semuaBaris.length > 0 && (
          <div className="pagination no-print">
            <span className="row">
              <ClipboardList size={16} />
              {rows.length === semuaBaris.length
                ? `${rows.length} penghuni`
                : `Menampilkan ${rows.length} dari ${semuaBaris.length} penghuni`}
            </span>
            <span className="small muted">
              Baris merah menandakan kehadiran di bawah {batas}%
            </span>
          </div>
        )}
      </section>
    </>
  );
}

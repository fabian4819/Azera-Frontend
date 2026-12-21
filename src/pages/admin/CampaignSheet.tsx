import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWaConfirm, useGroupLinkPrompt } from '../../lib/waConfirm';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, ExternalLink, EyeOff, MessageCircle, RefreshCw, Send, Trash2, UserPlus, X } from 'lucide-react';
import api from '../../lib/api';
import SheetGrid, { type Cell, type CellKind } from '../../components/SheetGrid';
import ReviewStatusCell from '../../components/ReviewStatusCell';
import StatusSelect from '../../components/StatusSelect';
import { AccessIcon, AddColumnMenu, ColumnLayout, ColumnMenu, type Access, type ProgressColumn } from './ColumnManager';
import { SHEET_TABS, type SheetKind } from './sheetTabs';
import ClientSheetApprove from './ClientSheetApprove';
import BulkApplicantsModal from './BulkApplicantsModal';
import { FreeTableTabs, FreeTableView } from './FreeTables';
import { useCampaignTables } from '../../hooks/useCampaignTables';

const f = 'var(--font-display)';
const GRID = '#e2e3e3';

interface ColumnMeta { key: string; progressId?: string; kind?: CellKind; access: Access; clientHidden?: boolean; submission?: { type: 'draft' | 'post'; review?: boolean } }
interface SheetView {
  campaign: { _id: string; name: string; brandName: string | null; approvalFlow?: 'two_step' | 'client_only' | 'azera_only'; waGroupLink?: string; clientHiddenColumns?: string[]; applicantColumns?: { id: string; label: string }[] };
  headers: string[];
  rows: Cell[][];
  totals?: Cell[];
  formulas?: Record<string, string>;
  columns?: ColumnMeta[];
  rowIds?: string[];
  rowStatus?: string[];
  rowSend?: ('' | 'ready' | 'sent')[];
  rowLinks?: string[];
  rowNotes?: { draft?: string; post?: string }[];
  progressColumns?: ProgressColumn[];
  columnLabels?: Record<string, string>;
  byPic?: { headers: string[]; rows: Cell[][]; rowIds?: string[]; totals?: Cell[]; columns?: ColumnMeta[] };
  sheetUrl: string | null;
}

const STATUS_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  pending: { bg: '#fff4d6', color: '#8a5a00', label: 'Pending' },
  accepted: { bg: '#d7f5e3', color: '#146c2e', label: 'Approved' },
  rejected: { bg: '#ffdad6', color: '#93000a', label: 'Rejected' },
};

const MAX_DRAFT_MB = 80; // = batas uploadDraft di server & client_max_body_size nginx

/** Tampilan Master / Report / Recap Payment / Pendaftar satu campaign ala Google Sheets, di dalam admin. */
export default function CampaignSheet() {
  const { id } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const tab = SHEET_TABS.find((t) => t.kind === params.get('tab')) ?? SHEET_TABS[0];
  const kind = tab.kind;
  // Tab tabel bebas (?table=<id>) menggantikan isi tab bawaan
  const activeTable = params.get('table');
  const { tables, setTables } = useCampaignTables(id);
  const freeTable = tables.find((t) => t._id === activeTable);

  // Cache per tab supaya pindah tab instan; tombol refresh mengosongkan cache.
  const [cache, setCache] = useState<Partial<Record<SheetKind, SheetView>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [deciding, setDeciding] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  // 'all' = kirim ke semua PIC, id PIC = kirim ke satu PIC; null = tidak sedang mengirim
  const [requestingBankInfo, setRequestingBankInfo] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState('');
  const [togglingPaidId, setTogglingPaidId] = useState<string | null>(null);
  const [recapSubTab, setRecapSubTab] = useState<'creator' | 'pic'>('creator');
  // Pendaftar: urutan baris dikunci selama halaman terbuka (urut pertama kali dimuat), jadi approve /
  // muat ulang realtime tidak membuat baris lompat; pendaftar baru masuk di bawah
  const rowOrder = useRef(new Map<string, number>());
  const rawView = cache[kind];
  const view = useMemo(() => {
    const ids = rawView?.rowIds;
    if (kind !== 'applicants' || !rawView || !ids) return rawView;
    const ord = rowOrder.current;
    ids.forEach((x) => { if (!ord.has(x)) ord.set(x, ord.size); });
    const idx = ids.map((_, k) => k).sort((a, b) => ord.get(ids[a])! - ord.get(ids[b])!);
    const pick = <T,>(arr?: T[]) => arr && idx.map((k) => arr[k]);
    return { ...rawView, rows: idx.map((k) => rawView.rows[k]), rowIds: pick(ids), rowStatus: pick(rawView.rowStatus), rowSend: pick(rawView.rowSend), rowLinks: pick(rawView.rowLinks), rowNotes: pick(rawView.rowNotes) };
  }, [kind, rawView]);
  // Kolom yang disembunyikan dari client (dashboard & sheet client), dipakai bareng Master & Pendaftar
  const toggleClientHidden = (key: string, hide: boolean) => {
    const cur = new Set(view?.campaign.clientHiddenColumns ?? []);
    if (hide) cur.add(key); else cur.delete(key);
    void saveCampaign({ clientHiddenColumns: [...cur] });
  };
  const clientHiddenToggle = (key: string, hidden: boolean) => (
    <div style={{ padding: '4px 12px 8px' }}>
      <span style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#464652', marginBottom: '4px' }}>Client (dashboard & sheet client)</span>
      <div role="radiogroup" style={{ display: 'flex', gap: '6px' }}>
        {([[false, 'Tampil'], [true, 'Disembunyikan']] as const).map(([hide, label]) => (
          <button key={label} type="button" role="radio" aria-checked={hidden === hide} onClick={() => toggleClientHidden(key, hide)}
            style={{ padding: '4px 10px', borderRadius: '999px', border: '1px solid #c9b6f7', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700,
              background: hidden === hide ? '#6728e4' : 'white', color: hidden === hide ? 'white' : '#6728e4' }}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );

  const load = useCallback(async (k: SheetKind) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/admin/campaigns/${id}/sheet/${k}`);
      setCache((c) => ({ ...c, [k]: res.data }));
    } catch {
      setError('Data sheet gagal dimuat. Coba muat ulang.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (cache[kind] || error) return;
    const t = window.setTimeout(() => { void load(kind); }, 0);
    return () => window.clearTimeout(t);
  }, [kind, cache, error, load]);

  // Realtime tab Pendaftar: server mengirim sinyal (SSE) tiap ada pendaftar baru / approve / approve client,
  // tabel dimuat ulang diam-diam. fetch (bukan EventSource) supaya header Authorization ikut. Putus =
  // sambung lagi 3 dtk; cadangan muat ulang tiap 60 dtk kalau stream bermasalah di jaringan tertentu.
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (kind !== 'applicants') return;
    const ctrl = new AbortController();
    let debounce: number | undefined;
    let retry: number | undefined;
    const reloadQuiet = () => {
      api.get(`/admin/campaigns/${id}/sheet/applicants`, { params: { auto: 1 } })
        .then((res) => setCache((c) => ({ ...c, applicants: res.data })))
        .catch(() => { /* diam, sinyal berikutnya / cadangan 60 dtk akan mencoba lagi */ });
    };
    const connect = async () => {
      try {
        const res = await fetch(`/api/admin/campaigns/${id}/events`, {
          headers: { Authorization: `Bearer ${localStorage.getItem('azera_token') ?? ''}` },
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error(`SSE ${res.status}`);
        setLive(true);
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value.includes('data: change')) {
            window.clearTimeout(debounce);
            debounce = window.setTimeout(reloadQuiet, 400); // perubahan beruntun = sekali muat ulang
          }
        }
      } catch {
        if (ctrl.signal.aborted) return;
      }
      setLive(false);
      if (!ctrl.signal.aborted) retry = window.setTimeout(() => void connect(), 3000);
    };
    void connect();
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') reloadQuiet(); }, 60000);
    return () => {
      ctrl.abort();
      window.clearTimeout(debounce);
      window.clearTimeout(retry);
      window.clearInterval(poll);
      setLive(false);
    };
  }, [kind, id]);

  const switchTab = (k: SheetKind) => {
    setParams({ tab: k }, { replace: true });
    setError('');
    setActionError('');
  };

  const refresh = () => {
    setCache({});
    setError('');
  };

  // Data tab lain ikut basi setelah edit/approve, buang cache-nya, muat ulang tab yang sedang dibuka.
  const reloadCurrent = async () => {
    setCache((c) => ({ [kind]: c[kind] }));
    await load(kind);
  };

  const editCell = async (row: number, col: number, value: string) => {
    const meta = view?.columns?.[col];
    if (kind === 'applicants') {
      try {
        await api.patch(`/admin/campaigns/${id}/sheet/applicant-cell`, { applicationId: view?.rowIds?.[row], columnKey: meta?.key, value });
      } catch (err) {
        setActionError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal menyimpan sel. Coba lagi.');
      }
      await reloadCurrent();
      return;
    }
    if (kind === 'recap') {
      await api.patch(`/admin/campaigns/${id}/sheet/recap-cell`, { applicationId: view?.rowIds?.[row], columnKey: meta?.key, value });
      await reloadCurrent();
      return;
    }
    const columnId = meta?.submission?.type === 'post' ? 'base:post' : meta?.progressId;
    await api.patch(`/admin/campaigns/${id}/sheet/cell`, { applicationId: view?.rowIds?.[row], columnId, value });
    await reloadCurrent();
  };

  const uploadCell = async (row: number, col: number, files: File[]) => {
    const meta = view?.columns?.[col];
    const isDraft = meta?.submission?.type === 'draft';
    if (isDraft && files.some((file) => file.size > MAX_DRAFT_MB * 1024 * 1024)) {
      throw { response: { data: { message: `Ukuran file maksimal ${MAX_DRAFT_MB}MB per file` } } };
    }
    const fd = new FormData();
    fd.append('applicationId', view?.rowIds?.[row] ?? '');
    fd.append('columnId', meta?.submission?.type === 'post' ? 'base:insight' : meta?.progressId ?? '');
    files.forEach((file) => fd.append('files', file));
    await api.post(`/admin/campaigns/${id}/sheet/${isDraft ? 'draft' : 'cell'}/upload`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    await reloadCurrent();
  };

  // Approve / minta revisi draft atau hasil posting, dari sel Status Draft / Status Posting
  const review = async (row: number, type: 'draft' | 'post', status: 'approved' | 'revision_requested', notes?: string) => {
    setActionError('');
    try {
      await api.patch(`/admin/campaigns/${id}/sheet/review`, { applicationId: view?.rowIds?.[row], type, status, notes });
      await reloadCurrent();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setActionError(msg || `Gagal mengubah status ${type === 'draft' ? 'draft' : 'posting'}. Coba lagi.`);
      throw err;
    }
  };

  const reviewCell = (row: number, col: number, v: Cell) => {
    const sub = view?.columns?.[col]?.submission;
    if (!sub?.review) return undefined;
    return (
      <ReviewStatusCell type={sub.type} status={String(v)} notes={view?.rowNotes?.[row]?.[sub.type]}
        onReview={(status, notes) => review(row, sub.type, status, notes)} />
    );
  };

  // Kelola kolom langsung dari header tabel, tiap perubahan langsung disimpan ke campaign
  const progressCols = view?.progressColumns ?? [];
  const saveColumns = async (progressColumns: ProgressColumn[], columnAccess?: Record<string, Access>) =>
    saveCampaign({ progressColumns, ...(columnAccess ? { columnAccess } : {}) });
  const saveCampaign = async (patch: Record<string, unknown>) => {
    setActionError('');
    try {
      await api.patch(`/admin/campaigns/${id}`, patch);
      await reloadCurrent();
    } catch {
      setActionError('Gagal menyimpan pengaturan kolom. Coba lagi.');
    }
  };
  // Tab Pendaftar: kolom catatan bebas admin, baru dibuat = disembunyikan dari client (bisa ditampilkan lewat menu header)
  const addApplicantColumn = (label: string) => saveCampaign({
    applicantColumns: [...(view?.campaign.applicantColumns ?? []), { id: crypto.randomUUID(), label }],
    clientHiddenColumns: [...new Set([...(view?.campaign.clientHiddenColumns ?? []), label])],
  });
  // Ganti nama kolom catatan; daftar kolom tersembunyi client pakai label, jadi ikut diganti
  const renameApplicantColumn = (colId: string, label: string) => {
    const old = view?.campaign.applicantColumns?.find((c) => c.id === colId)?.label;
    if (!label || !old || label === old) return;
    void saveCampaign({
      applicantColumns: (view?.campaign.applicantColumns ?? []).map((c) => (c.id === colId ? { ...c, label } : c)),
      clientHiddenColumns: (view?.campaign.clientHiddenColumns ?? []).map((h) => (h === old ? label : h)),
    });
  };
  const removeApplicantColumn = (colId: string) => saveCampaign({ applicantColumns: (view?.campaign.applicantColumns ?? []).filter((c) => c.id !== colId) });
  // Urutan & nama kolom per campaign: berlaku juga di dashboard client/PIC/creator dan Google Sheet
  const moveColumn = (from: number, to: number) => {
    const keys = (view?.columns ?? []).map((c) => c.key);
    if (from === to || !keys[from] || to < 0 || to >= keys.length) return;
    const [k] = keys.splice(from, 1);
    keys.splice(to, 0, k);
    void saveCampaign({ columnOrder: keys });
  };

  // Sisipkan kolom isian baru tepat di posisi tampil `pos` (berlaku untuk kolom apa pun, juga kolom bawaan),
  // lewat urutan kolom campaign supaya ikut ke dashboard & Google Sheet
  const insertColumnAt = (pos: number) => {
    const col: ProgressColumn = { id: crypto.randomUUID(), label: 'Kolom baru', type: 'text', creatorAccess: 'edit' };
    const keys = (view?.columns ?? []).map((c) => c.key);
    keys.splice(Math.max(0, Math.min(pos, keys.length)), 0, `progress:${col.id}`);
    void saveCampaign({ progressColumns: [...progressCols, col], columnOrder: keys });
  };

  const columnMenu = (col: number, close: () => void) => {
    const meta = view?.columns?.[col];
    if (!meta) return null;
    const pIdx = progressCols.findIndex((c) => c.id === meta.progressId);
    const progress = pIdx === -1 ? undefined : progressCols[pIdx];
    const withCol = (fn: (list: ProgressColumn[]) => void) => { const list = [...progressCols]; fn(list); return list; };
    return (
      <>
        <div style={{ display: 'flex', gap: '6px', padding: '4px 12px 8px' }}>
          {([['Sisipkan kolom di kiri', col], ['Sisipkan kolom di kanan', col + 1]] as const).map(([label, pos]) => (
            <button key={label} type="button" onClick={() => { close(); insertColumnAt(pos); }}
              style={{ flex: 1, padding: '6px 8px', borderRadius: '8px', border: '1px solid #c9b6f7', background: 'white', color: '#6728e4', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
              {label}
            </button>
          ))}
        </div>
        <ColumnLayout
          key={col}
          headers={view?.headers ?? []}
          col={col}
          canRename={!progress}
          onRename={(label) => void saveCampaign({ columnLabels: { ...view?.columnLabels, [meta.key]: label } })}
          onMove={(to) => { close(); moveColumn(col, to); }}
          onReset={() => { close(); void saveCampaign({ columnLabels: {}, columnOrder: [] }); }}
        />
        <ColumnMenu
          progress={progress}
          access={meta.access}
          creatorEditable={Boolean(meta.submission && !meta.submission.review)}
          onAccess={(a) => {
            const access = Object.fromEntries((view?.columns ?? []).filter((c) => !c.progressId).map((c) => [c.key, c.access])) as Record<string, Access>;
            void saveColumns(progressCols, { ...access, [meta.key]: a });
          }}
          onChange={(next) => void saveColumns(withCol((l) => { l[pIdx] = next; }))}
          onDelete={() => { close(); void saveColumns(progressCols.filter((c) => c.id !== meta.progressId)); }}
        />
        {clientHiddenToggle(meta.key, Boolean(meta.clientHidden))}
      </>
    );
  };

  const confirmWa = useWaConfirm();
  const promptGroupLink = useGroupLinkPrompt();
  // Approve di sini cuma kurasi (tidak kirim apa-apa ke creator), jadi link grup baru ditanya saat Kirim kabar lolos.
  // Kabar lolos (email, CC PIC & Handle by) TIDAK otomatis saat client approve: admin kirim per baris atau semua sekaligus.
  // Link grup WA campaign wajib ada (isi pesan); belum ada = tampil field isi link dulu, batal = tidak terkirim.
  const [sending, setSending] = useState<string | null>(null);
  const readyToSend = view?.rowSend?.filter((x) => x === 'ready').length ?? 0;
  const sendAccepted = async (appId?: string, name?: string) => {
    if (!id || !(await promptGroupLink(id, view?.campaign.waGroupLink))) return;
    const waSender = await confirmWa({
      title: appId ? `Kirim kabar lolos ke ${name ?? 'creator'}` : `Kirim kabar lolos ke ${readyToSend} pendaftar`,
      description: `Creator dikirimi email "lolos" berisi link portal & link grup campaign, CC ke PIC & Handle by-nya.${appId ? '' : ' Yang sudah pernah dikirimi tidak dikirim ulang.'} Akun buzzer milik orang yang sama digabung satu email.`,
      trigger: 'creator_accepted', campaignId: id, confirmLabel: 'Kirim', emailOnly: true,
    });
    if (waSender === null) return;
    setSending(appId ?? 'all'); setActionError(''); setActionNotice('');
    try {
      const res = await api.post(`/admin/campaigns/${id}/applications/send-accepted`, { ...(appId ? { applicationIds: [appId] } : {}), waSender });
      setActionNotice(`Kabar lolos terkirim ke ${res.data.sent} creator.`);
      await reloadCurrent();
    } catch (err) {
      setActionError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Gagal mengirim. Coba lagi.');
    } finally {
      setSending(null);
    }
  };

  const decide = async (row: number, status: 'accepted' | 'rejected') => {
    const appId = view?.rowIds?.[row];
    if (!appId) return;
    setDeciding(appId);
    setActionError('');
    try {
      await api.patch(`/admin/applications/${appId}`, { status });
      await reloadCurrent();
    } catch {
      setActionError('Gagal mengubah status pendaftar. Coba lagi.');
    } finally {
      setDeciding(null);
    }
  };

  const copyPortal = async (row: number) => {
    const link = view?.rowLinks?.[row];
    if (!link) return;
    try {
      // Pakai origin halaman ini (bukan CLIENT_ORIGIN server), jadi link ikut port/domain tempat admin membuka
      await navigator.clipboard.writeText(`${window.location.origin}${new URL(String(link), window.location.origin).pathname}`);
      setCopied(view?.rowIds?.[row] ?? null);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setActionError('Gagal menyalin link portal. Coba lagi.');
    }
  };

  // AD-adjustment-6: admin minta info bank/e-wallet via WA ke PIC / creator campaign ini, semua atau satu orang.
  // Pesan = template "Minta Info Bank/E-Wallet (PIC)" / "(Creator)" di menu Template Pesan.
  const requestBankInfo = async (target: 'pic' | 'creator', targetId?: string, name?: string) => {
    const waSender = await confirmWa({
      title: 'Minta info rekening via WA',
      description: `Bot mengirim template permintaan info bank/e-wallet ke ${name ?? (target === 'pic' ? 'semua PIC di Rekap per PIC' : 'semua creator di Recap Payment')}.`,
      trigger: target === 'pic' ? 'pic_bank_info_request' : 'creator_bank_info_request', campaignId: id,
    });
    if (waSender === null) return;
    setRequestingBankInfo(targetId ?? 'all');
    setActionError(''); setActionNotice('');
    try {
      const res = target === 'pic'
        ? await api.post(`/admin/campaigns/${id}/recap/request-bank-info`, { ...(targetId ? { picUserId: targetId } : {}), waSender })
        : await api.post(`/admin/campaigns/${id}/recap/request-creator-bank-info`, { ...(targetId ? { applicationId: targetId } : {}), waSender });
      setActionNotice(name ? `Pesan WA permintaan info bank/e-wallet terkirim ke ${name}.` : `Pesan WA terkirim ke ${res.data.count} ${target === 'pic' ? 'PIC' : 'creator'}.`);
      await reloadCurrent();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setActionError(msg || 'Gagal mengirim pesan WA.');
    } finally {
      setRequestingBankInfo(null);
    }
  };

  const editPicCell = async (row: number, col: number, value: string) => {
    const meta = view?.byPic?.columns?.[col];
    await api.patch(`/admin/campaigns/${id}/sheet/recap-pic-cell`, { picUserId: view?.byPic?.rowIds?.[row], columnKey: meta?.key, value });
    await reloadCurrent();
  };

  const togglePicPaid = async (picId: string, paid: boolean) => {
    const waSender = paid ? await confirmWa({
      title: 'Tandai PIC Lunas',
      description: 'Creator di bawah PIC ini ikut ditandai Lunas, dan yang baru Lunas dikirimi email "Pembayaran Creator Selesai" (CC PIC & Handle by).',
      trigger: 'payment_completed', campaignId: id, confirmLabel: 'Tandai Lunas & kirim',
    }) : '';
    if (waSender === null) return;
    setTogglingPaidId(picId);
    try {
      const res = await api.patch(`/admin/campaigns/${id}/sheet/recap-pic-paid`, { picUserId: picId, paid, waSender });
      setActionNotice(res.data.creatorsMarkedPaid ? `PIC ditandai Lunas, ${res.data.creatorsMarkedPaid} creator di bawahnya ikut ditandai Lunas.` : '');
      await reloadCurrent();
    } catch {
      setActionError('Gagal mengubah status pembayaran. Coba lagi.');
    } finally {
      setTogglingPaidId(null);
    }
  };

  // Status bayar per creator (Recap Payment tab Creator); Lunas → WA "Pembayaran Creator Selesai" ke creator
  const toggleCreatorPaid = async (applicationId: string, paid: boolean) => {
    const waSender = paid ? await confirmWa({
      title: 'Tandai creator Lunas',
      description: 'Creator ini dikirimi email "Pembayaran Creator Selesai" (CC PIC & Handle by).',
      trigger: 'payment_completed', campaignId: id, confirmLabel: 'Tandai Lunas & kirim', emailOnly: true,
    }) : '';
    if (waSender === null) return;
    setTogglingPaidId(applicationId);
    try {
      await api.patch(`/admin/applications/${applicationId}/payment`, { creatorPaymentStatus: paid ? 'paid' : 'unpaid', waSender });
      await reloadCurrent();
    } catch {
      setActionError('Gagal mengubah status pembayaran. Coba lagi.');
    } finally {
      setTogglingPaidId(null);
    }
  };

  // ---- Aksi massal (centang nomor baris): approve/reject pendaftar, tandai lunas creator ----
  const [bulkBusy, setBulkBusy] = useState(false);
  const runBulk = async (label: string, ids: string[], fn: (appId: string) => Promise<unknown>, clear: () => void) => {
    setBulkBusy(true); setActionError(''); setActionNotice('');
    let ok = 0;
    for (const appId of ids) { try { await fn(appId); ok++; } catch { /* dihitung gagal */ } }
    await reloadCurrent();
    setBulkBusy(false);
    clear();
    if (ok < ids.length) setActionError(`${label}: ${ok} berhasil, ${ids.length - ok} gagal. Coba lagi untuk yang gagal.`);
    else setActionNotice(`${label}: ${ok} baris berhasil.`);
  };
  const bulkDecide = async (rows: number[], status: 'accepted' | 'rejected', clear: () => void) => {
    const ids = rows.map((r) => view?.rowIds?.[r]).filter((x): x is string => Boolean(x));
    await runBulk(status === 'accepted' ? 'Approve' : 'Reject', ids, (appId) => api.patch(`/admin/applications/${appId}`, { status }), clear);
  };
  const bulkPaid = async (rows: number[], paid: boolean, clear: () => void) => {
    const ids = rows.map((r) => view?.rowIds?.[r]).filter((x): x is string => Boolean(x));
    const waSender = paid ? await confirmWa({
      title: `Tandai ${ids.length} creator Lunas`,
      description: 'Creator yang baru ditandai Lunas dikirimi email "Pembayaran Creator Selesai" (CC PIC & Handle by).',
      trigger: 'payment_completed', campaignId: id, confirmLabel: 'Tandai Lunas & kirim', emailOnly: true,
    }) : '';
    if (waSender === null) return;
    await runBulk(paid ? 'Tandai Lunas' : 'Tandai Belum Lunas', ids, (appId) => api.patch(`/admin/applications/${appId}/payment`, { creatorPaymentStatus: paid ? 'paid' : 'unpaid', waSender }), clear);
  };
  const bulkBtn = (label: string, onClick: () => void, tone: 'ok' | 'bad' | 'plain' = 'plain') => (
    <button type="button" disabled={bulkBusy} onClick={onClick}
      style={{ padding: '6px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontFamily: f, fontSize: '0.78rem', fontWeight: 700, opacity: bulkBusy ? 0.6 : 1,
        background: tone === 'ok' ? '#188038' : tone === 'bad' ? '#ba1a1a' : '#6728e4', color: 'white' }}>
      {bulkBusy ? 'Memproses…' : label}
    </button>
  );

  /** Tombol Minta Info + Tandai Lunas, dipakai tab Creator & Rekap per PIC */
  const paymentActions = (opts: { id: string; name: string; paid: boolean; onRequest: () => void; onToggle: () => void }) => {
    const busy = togglingPaidId === opts.id;
    return (
      <span style={{ display: 'inline-flex', gap: '6px' }}>
        <button type="button" disabled={!!requestingBankInfo} onClick={opts.onRequest}
          title={`Kirim WA minta info bank/e-wallet ke ${opts.name}`}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '6px', border: 'none', whiteSpace: 'nowrap',
            background: '#dcf8e5', color: '#128c3e', fontSize: '0.72rem', fontWeight: 700, cursor: requestingBankInfo ? 'wait' : 'pointer', opacity: requestingBankInfo && requestingBankInfo !== opts.id ? 0.6 : 1,
          }}>
          <MessageCircle size={12} /> {requestingBankInfo === opts.id ? 'Mengirim...' : 'Minta Info'}
        </button>
        <button type="button" disabled={busy} onClick={opts.onToggle}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '6px', border: 'none', whiteSpace: 'nowrap',
            background: opts.paid ? '#d7f5e3' : '#f0eeff', color: opts.paid ? '#146c2e' : '#6728e4',
            fontSize: '0.72rem', fontWeight: 700, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1,
          }}>
          {opts.paid ? '✓ Lunas' : 'Tandai Lunas'}
        </button>
      </span>
    );
  };

  const creatorRecapAction = (row: number) => {
    const appId = view?.rowIds?.[row];
    if (!appId || !view) return null;
    const statusCol = view.headers.indexOf('Status Pembayaran');
    const paid = statusCol >= 0 && view.rows[row]?.[statusCol] === 'Lunas';
    const name = String(view.rows[row]?.[0] ?? 'creator');
    return paymentActions({ id: appId, name, paid, onRequest: () => void requestBankInfo('creator', appId, name), onToggle: () => void toggleCreatorPaid(appId, !paid) });
  };

  const applicantAction = (row: number) => {
    const status = view?.rowStatus?.[row] ?? 'pending';
    const appId = view?.rowIds?.[row];
    const busy = deciding === appId;
    const s = STATUS_STYLE[status] ?? STATUS_STYLE.pending;
    const btn = (bg: string, color: string): React.CSSProperties => ({
      display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 10px', borderRadius: '6px', border: 'none',
      background: bg, color, fontSize: '0.72rem', fontWeight: 700, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1,
    });
    const send = view?.rowSend?.[row];
    const sendBtn = send && appId ? (
      <button type="button" disabled={!!sending} onClick={() => void sendAccepted(appId, String(view?.rows[row]?.[0] ?? 'creator'))}
        title={send === 'sent' ? 'Sudah dikirimi kabar lolos. Klik untuk kirim ulang.' : 'Kirim kabar lolos (email, CC PIC & Handle by) ke creator ini'}
        style={btn(send === 'sent' ? '#146c2e' : '#dcf8e5', send === 'sent' ? 'white' : '#128c3e')}>
        {send === 'sent' ? <Check size={12} /> : <Send size={12} />} {sending === appId ? 'Mengirim…' : send === 'sent' ? 'Sent' : 'Kirim'}
      </button>
    ) : null;
    // Skema "langsung ke client": status = keputusan client, admin tidak approve/reject
    if (view?.campaign.approvalFlow === 'client_only') {
      return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ background: s.bg, color: s.color, borderRadius: '999px', padding: '2px 9px', fontSize: '0.7rem', fontWeight: 700 }}>{s.label}</span>
          <span style={{ fontSize: '0.7rem', color: '#8a8a99' }}>diputuskan client</span>
          {status === 'accepted' && (
            <button type="button" onClick={() => copyPortal(row)} title="Salin magic link portal creator ini" style={btn('#f0eeff', '#6728e4')}>
              <Copy size={12} /> {copied === appId ? 'Tersalin' : 'Link'}
            </button>
          )}
          {sendBtn}
        </span>
      );
    }
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
        <StatusSelect status={status} busy={busy} onChange={(next) => void decide(row, next)} />
        {status === 'accepted' && (
          <button type="button" onClick={() => copyPortal(row)} title="Salin magic link portal creator ini" style={btn('#f0eeff', '#6728e4')}>
            <Copy size={12} /> {copied === appId ? 'Tersalin' : 'Link'}
          </button>
        )}
        {sendBtn}
      </span>
    );
  };

  const campaign = view?.campaign ?? Object.values(cache)[0]?.campaign;
  const [bulkOpen, setBulkOpen] = useState(false);
  const isMaster = kind === 'master';
  const isRecap = kind === 'recap';

  return (
    <div>
      <Link to="/admin/campaigns" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#777683', fontSize: '0.8rem', textDecoration: 'none', fontFamily: f, marginBottom: '12px' }}>
        <ArrowLeft size={14} /> Semua Campaign
      </Link>

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap', marginBottom: '18px' }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ fontFamily: f, fontWeight: 800, fontSize: '1.35rem', color: '#191c20' }}>
            {campaign ? <Link to={`/admin/campaigns/${campaign._id}`} title="Buka detail campaign" style={{ color: 'inherit', textDecoration: 'none' }}>{campaign.name}</Link> : 'Memuat…'}
          </h2>
          {campaign && <p style={{ marginTop: '4px', color: '#777683', fontSize: '0.82rem' }}>{campaign.brandName || 'Tanpa brand'}</p>}
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {kind === 'applicants' && (
            <span title={live ? 'Realtime: pendaftar baru & perubahan status langsung muncul' : 'Menyambung ulang ke server…'} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 10px', height: '38px', fontFamily: f, fontSize: '0.75rem', fontWeight: 700, color: live ? '#188038' : '#9a99a6' }}>
              <span className={live ? 'live-dot' : undefined} aria-hidden style={live ? undefined : { width: 8, height: 8, borderRadius: '50%', background: '#c7c8cf' }} /> {live ? 'Live' : 'Menyambung…'}
            </span>
          )}
          {kind === 'applicants' && readyToSend > 0 && (
            <button type="button" disabled={!!sending} onClick={() => void sendAccepted()} title="Kirim kabar lolos ke semua yang sudah di-approve client & belum dikirimi"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 14px', height: '38px', borderRadius: '10px', border: 'none', background: '#128c3e', color: '#fff', fontFamily: f, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', opacity: sending ? 0.6 : 1 }}>
              <Send size={14} /> {sending === 'all' ? 'Mengirim…' : `Kirim ke semua yang approved (${readyToSend})`}
            </button>
          )}
          {kind === 'applicants' && (
            <button type="button" onClick={() => setBulkOpen(true)} title="Tambah banyak pendaftar sekaligus dengan paste dari Google Sheet / Excel"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 14px', height: '38px', borderRadius: '10px', border: '1.5px solid #6728e4', background: '#fff', color: '#6728e4', fontFamily: f, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer' }}>
              <UserPlus size={14} /> Tambah pendaftar (paste)
            </button>
          )}
          <button type="button" onClick={refresh} disabled={loading} aria-label="Muat ulang data" title="Muat ulang data"
            style={{ width: '38px', height: '38px', borderRadius: '10px', border: '1.5px solid #c7c8cf', background: '#fff', color: '#6728e4', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: loading ? 0.5 : 1 }}>
            <RefreshCw size={16} />
          </button>
          {view?.sheetUrl && (
            <a href={view.sheetUrl} target="_blank" rel="noopener noreferrer"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 14px', height: '38px', borderRadius: '10px', border: '1.5px solid #c7c8cf', background: '#fff', color: '#188038', fontFamily: f, fontSize: '0.78rem', fontWeight: 700, textDecoration: 'none' }}>
              <ExternalLink size={14} /> Buka di Google Sheets
            </a>
          )}
          {isRecap && (
            <button type="button" onClick={() => void requestBankInfo(recapSubTab)} disabled={!!requestingBankInfo}
              title={`Kirim WA ke semua ${recapSubTab === 'pic' ? 'PIC' : 'creator'} campaign ini. Per orang: tombol Minta Info di tiap baris. Isi pesan diatur di menu Template Pesan.`}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '0 14px', height: '38px', borderRadius: '10px', border: 'none', background: '#25d366', color: 'white', fontFamily: f, fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', opacity: requestingBankInfo ? 0.6 : 1 }}>
              <MessageCircle size={14} /> {requestingBankInfo === 'all' ? 'Mengirim...' : `Minta Info ke Semua ${recapSubTab === 'pic' ? 'PIC' : 'Creator'}`}
            </button>
          )}
        </div>
      </div>

      <div role="tablist" style={{ display: 'flex', gap: '4px', borderBottom: '1px solid #e1e0ff', marginBottom: '14px', overflowX: 'auto' }}>
        {SHEET_TABS.map((t) => {
          const active = !freeTable && t.kind === kind;
          const Icon = t.icon;
          const count = cache[t.kind]?.rows.length;
          return (
            <button key={t.kind} role="tab" aria-selected={active} onClick={() => switchTab(t.kind)}
              style={{
                display: 'flex', alignItems: 'center', gap: '7px', padding: '10px 16px', background: 'none', border: 'none', cursor: 'pointer',
                borderBottom: `2.5px solid ${active ? '#6728e4' : 'transparent'}`, marginBottom: '-1px',
                color: active ? '#6728e4' : '#5f6368', fontFamily: f, fontSize: '0.85rem', fontWeight: 700, whiteSpace: 'nowrap',
              }}>
              <Icon size={15} /> {t.label}
              {count !== undefined && (
                <span style={{ background: active ? '#e1e0ff' : '#eef0f2', color: active ? '#6728e4' : '#5f6368', borderRadius: '999px', padding: '1px 8px', fontSize: '0.7rem' }}>{count}</span>
              )}
            </button>
          );
        })}
        {id && (
          <FreeTableTabs campaignId={id} tables={tables} activeId={freeTable?._id ?? null}
            onSelect={(tableId) => setParams({ table: tableId }, { replace: true })}
            onCreated={(t) => { setTables((list) => [...list, t]); setParams({ table: t._id }, { replace: true }); }} />
        )}
      </div>

      {actionNotice && (
        <div role="status" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '10px 14px', marginBottom: '10px', borderRadius: '10px', background: '#d7f5e3', color: '#146c2e', fontSize: '0.8rem' }}>
          {actionNotice}
          <button type="button" onClick={() => setActionNotice('')} aria-label="Tutup pesan" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#146c2e', display: 'flex' }}><X size={14} /></button>
        </div>
      )}
      {actionError && (
        <div role="alert" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '10px 14px', marginBottom: '10px', borderRadius: '10px', background: '#ffdad6', color: '#93000a', fontSize: '0.8rem' }}>
          {actionError}
          <button type="button" onClick={() => setActionError('')} aria-label="Tutup pesan" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#93000a', display: 'flex' }}><X size={14} /></button>
        </div>
      )}

      {bulkOpen && id && <BulkApplicantsModal campaignId={id} onClose={() => setBulkOpen(false)} onDone={() => void reloadCurrent()} />}
      {kind === 'applicants' && id && <ClientSheetApprove campaignId={id} />}

      {isRecap && view?.byPic && (
        <div role="tablist" style={{ display: 'flex', gap: '4px', marginBottom: '14px' }}>
          {([['creator', 'Creator'], ['pic', 'Rekap per PIC']] as const).map(([key, label]) => (
            <button key={key} role="tab" aria-selected={recapSubTab === key} onClick={() => setRecapSubTab(key)}
              style={{
                padding: '8px 16px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                background: recapSubTab === key ? '#6728e4' : '#f0eeff', color: recapSubTab === key ? '#fff' : '#6728e4',
                fontFamily: f, fontSize: '0.82rem', fontWeight: 700,
              }}>
              {label}
            </button>
          ))}
        </div>
      )}

      {freeTable && id ? (
        <FreeTableView campaignId={id} table={freeTable}
          onChange={(t) => setTables((list) => list.map((x) => (x._id === t._id ? t : x)))}
          onDeleted={() => { setTables((list) => list.filter((x) => x._id !== freeTable._id)); setParams({ tab: 'master' }, { replace: true }); }} />
      ) : error ? (
        <div style={{ textAlign: 'center', padding: '48px', color: '#ba1a1a', background: '#fff', borderRadius: '12px', border: '1px solid #ffdad6' }}>{error}</div>
      ) : !view ? (
        <div style={{ textAlign: 'center', padding: '70px', color: '#777683', background: '#fff', borderRadius: '12px', border: `1px solid ${GRID}` }}>Memuat sheet…</div>
      ) : isRecap && recapSubTab === 'pic' && view.byPic ? (
        <SheetGrid
          key={`${kind}-byPic`}
          storageKey="sheet:recap-pic"
          configKey={id ? `campaign:${id}:recap-pic` : undefined}
          headers={view.byPic.headers}
          rows={view.byPic.rows}
          totals={view.byPic.totals}
          emptyText="Belum ada PIC yang pegang creator di campaign ini."
          canEdit={(_row, col) => view.byPic?.columns?.[col]?.access === 'edit'}
          onEdit={editPicCell}
          actionHeader="Aksi"
          rowAction={(row) => {
            const picId = view.byPic?.rowIds?.[row];
            const statusCol = view.byPic?.headers.indexOf('Status Pembayaran') ?? -1;
            const paid = statusCol >= 0 && view.byPic?.rows[row]?.[statusCol] === 'Lunas';
            if (!picId) return null;
            const picName = String(view.byPic?.rows[row]?.[0] ?? 'PIC');
            return paymentActions({ id: picId, name: picName, paid, onRequest: () => void requestBankInfo('pic', picId, picName), onToggle: () => void togglePicPaid(picId, !paid) });
          }}
        />
      ) : (
        <SheetGrid
          key={kind}
          storageKey={`sheet:${kind}`}
          configKey={id ? `campaign:${id}:${kind}` : undefined}
          activity={id && (isMaster || isRecap) ? {
            key: `campaign:${id}:${kind}`,
            rowIdOf: (row) => view.rowIds?.[row],
            // Recap: identitas kolom = key server (sama dengan yang dicatat saat edit), Master: judul kolom
            columnOf: isRecap ? (col) => view.columns?.[col]?.key ?? view.headers[col] : undefined,
          } : undefined}
          headers={view.headers}
          rows={view.rows}
          rowKey={(row) => view.rowIds?.[row]}
          totals={view.totals}
          hint={kind === 'applicants' && view?.campaign.approvalFlow === 'client_only'
            ? 'Skema langsung ke client: semua pendaftar otomatis masuk Listing client. Status di sini ikut keputusan client.'
            : tab.hint}
          emptyText={tab.empty}
          canEdit={isMaster ? (_row, col) => Boolean(view.columns?.[col]?.progressId || (view.columns?.[col]?.submission && !view.columns[col].submission?.review))
            : isRecap || kind === 'applicants' ? (_row, col) => view.columns?.[col]?.access === 'edit'
              : undefined}
          customCell={isMaster ? reviewCell : undefined}
          kindOf={(col) => view.columns?.[col]?.kind}
          onEdit={editCell}
          formulaAt={isMaster ? (row, col) => view.formulas?.[`${row}:${col}`] : undefined}
          onUpload={uploadCell}
          actionHeader={isRecap ? 'Aksi' : 'Status'}
          rowAction={kind === 'applicants' ? applicantAction : isRecap ? creatorRecapAction : undefined}
          actionFilter={kind === 'applicants' ? { options: Object.entries(STATUS_STYLE).map(([value, { label }]) => ({ value, label })), values: view.rowStatus ?? [] } : undefined}
          bulkActions={kind === 'applicants' ? (rows, clear) => (<>{bulkBtn('Approve', () => void bulkDecide(rows, 'accepted', clear), 'ok')}{bulkBtn('Reject', () => void bulkDecide(rows, 'rejected', clear), 'bad')}</>)
            : isRecap ? (rows, clear) => (<>{bulkBtn('Tandai Lunas', () => void bulkPaid(rows, true, clear), 'ok')}{bulkBtn('Tandai Belum Lunas', () => void bulkPaid(rows, false, clear))}</>)
              : undefined}
          columnMenu={isMaster ? columnMenu : kind === 'applicants' ? (col, close) => (<>
            {clientHiddenToggle(view.headers[col], Boolean(view.campaign.clientHiddenColumns?.includes(view.headers[col])))}
            {view.columns?.[col]?.key.startsWith('note:') && (
              <RenameInput initial={view.headers[col]} onRename={(label) => renameApplicantColumn(view.columns![col].key.slice(5), label)} />
            )}
            {view.columns?.[col]?.key.startsWith('note:') && (
              <button type="button" onClick={() => { close(); void removeApplicantColumn(view.columns![col].key.slice(5)); }}
                style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '8px 12px', border: 'none', background: 'none', cursor: 'pointer', color: '#ba1a1a', fontSize: '0.8rem', fontFamily: f }}>
                <Trash2 size={14} /> Hapus kolom
              </button>
            )}
          </>) : undefined}
          searchHighlight
          onMoveColumn={isMaster ? moveColumn : undefined}
          headerIcon={isMaster ? (col) => (view.columns?.[col] ? (
            <span style={{ display: 'flex', gap: '3px' }}>
              <AccessIcon access={view.columns[col].access} />
              {view.columns[col].clientHidden && <span title="Disembunyikan dari client" style={{ display: 'flex' }}><EyeOff size={12} color="#c2410c" /></span>}
            </span>
          ) : null) : kind === 'applicants' ? (col) => (view.campaign.clientHiddenColumns?.includes(view.headers[col])
            ? <span title="Disembunyikan dari client" style={{ display: 'flex' }}><EyeOff size={12} color="#c2410c" /></span> : null) : undefined}
          addColumnMenu={isMaster ? (close) => <AddColumnMenu onAdd={(cols) => { close(); void saveColumns([...progressCols, ...cols]); }} />
            : kind === 'applicants' ? (close) => <AddApplicantColumn onAdd={(label) => { close(); void addApplicantColumn(label); }} /> : undefined}
          footer=" · Data langsung dari database, sama dengan yang disinkron ke Google Sheets."
        />
      )}

    </div>
  );
}

function AddApplicantColumn({ onAdd }: { onAdd: (label: string) => void }) {
  const [label, setLabel] = useState('');
  const submit = () => { if (label.trim()) onAdd(label.trim()); };
  return (
    <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '220px' }}>
      <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#464652' }}>Kolom catatan baru</span>
      <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        placeholder="Nama kolom, mis. Catatan" maxLength={60}
        style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #c9b6f7', fontSize: '0.8rem' }} />
      <button type="button" onClick={submit} disabled={!label.trim()}
        style={{ padding: '6px 10px', borderRadius: '8px', border: 'none', background: '#6728e4', color: 'white', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer', opacity: label.trim() ? 1 : 0.5 }}>
        Tambah kolom
      </button>
    </div>
  );
}

/** Ganti nama kolom catatan di tab Pendaftar (Enter / klik di luar = simpan) */
function RenameInput({ initial, onRename }: { initial: string; onRename: (label: string) => void }) {
  const [label, setLabel] = useState(initial);
  const commit = () => onRename(label.trim());
  return (
    <div style={{ padding: '6px 12px' }}>
      <span style={{ display: 'block', fontSize: '0.7rem', fontWeight: 700, color: '#5f6368', marginBottom: '4px' }}>Ganti nama kolom</span>
      <input value={label} onChange={(e) => setLabel(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} maxLength={80}
        aria-label="Ganti nama kolom" style={{ width: '100%', padding: '6px 8px', border: '1.5px solid #c7c8cf', borderRadius: '6px', fontSize: '0.8rem' }} />
    </div>
  );
}

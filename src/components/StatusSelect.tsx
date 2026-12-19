const STYLE: Record<string, { bg: string; color: string }> = {
  pending: { bg: '#fff4d6', color: '#8a5a00' },
  accepted: { bg: '#d7f5e3', color: '#146c2e' },
  rejected: { bg: '#ffdad6', color: '#93000a' },
};

/** Status pendaftar sebagai dropdown (ala sheet): yang tampil cuma status sekarang, ganti lewat pilihan ke bawah. */
export default function StatusSelect({ status, busy, onChange }: { status: string; busy?: boolean; onChange: (s: 'accepted' | 'rejected') => void }) {
  const s = STYLE[status] ?? STYLE.pending;
  return (
    <select value={status} disabled={busy} aria-label="Status"
      onChange={(e) => onChange(e.target.value as 'accepted' | 'rejected')}
      style={{ background: s.bg, color: s.color, border: 'none', borderRadius: '999px', padding: '3px 8px', fontSize: '0.72rem', fontWeight: 700, cursor: busy ? 'wait' : 'pointer', opacity: busy ? 0.6 : 1 }}>
      {status === 'pending' && <option value="pending" disabled>Pending</option>}
      <option value="accepted">Approved</option>
      <option value="rejected">Rejected</option>
    </select>
  );
}

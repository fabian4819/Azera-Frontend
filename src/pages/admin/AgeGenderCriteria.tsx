/** Usia & gender di kriteria campaign: usia = isian angka di form Apply, gender yang dicentang jadi pilihan.
 * Tidak aktif / kosong = field tidak ditanya, sama seperti domisili. */
const GENDER_OPTIONS = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }];

const pill = (on: boolean): React.CSSProperties => ({
  padding: '7px 14px', borderRadius: '999px', border: 'none', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600,
  fontFamily: 'var(--font-display)', background: on ? '#6728e4' : '#e1e0ff', color: on ? 'white' : '#6728e4',
});
const label: React.CSSProperties = { display: 'block', fontWeight: 600, fontSize: '0.8rem', color: '#191c20', marginBottom: '6px', fontFamily: 'var(--font-display)' };

export default function AgeGenderCriteria({ askAge, genders, onChange }: {
  askAge: boolean; genders: string[]; onChange: (v: { askAge: boolean; genders: string[] }) => void;
}) {
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }} className="form-2col">
      <div>
        <span style={label}>Usia <span style={{ fontWeight: 400, color: '#777683' }}>(opsional, talent isi angka)</span></span>
        <button type="button" onClick={() => onChange({ askAge: !askAge, genders })} style={pill(askAge)}>{askAge ? 'Ditanyakan' : 'Tanyakan usia'}</button>
      </div>
      <div>
        <span style={label}>Gender <span style={{ fontWeight: 400, color: '#777683' }}>(opsional, jadi pilihan di form)</span></span>
        <div style={{ display: 'flex', gap: '6px' }}>
          {GENDER_OPTIONS.map((g) => (
            <button key={g.value} type="button" onClick={() => onChange({ askAge, genders: toggle(genders, g.value) })} style={pill(genders.includes(g.value))}>{g.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

import { Picker } from './ui'

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const daysIn = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const pad = (n: number) => String(n).padStart(2, '0')

/** Birthday as "MM-DD" (no year). Two custom pickers side by side: day and month. */
export function BirthdayField({ value, onChange, id }: { value: string | null; onChange: (v: string | null) => void; id?: string }) {
  const month = value?.slice(0, 2) ?? ''
  const day = value?.slice(3) ?? ''
  const max = month ? daysIn[Number(month) - 1] : 31
  const set = (m: string, d: string) => {
    if (!m || !d) {
      // Keep the half that was chosen until the other one arrives.
      onChange(m || d ? `${m || '00'}-${d || '00'}` : null)
      return
    }
    onChange(`${m}-${pad(Math.min(Number(d), daysIn[Number(m) - 1]))}`)
  }
  return (
    <div className="grid grid-cols-[0.8fr_1.2fr] gap-2">
      <Picker
        id={id}
        label="Día de cumpleaños"
        placeholder="Día"
        value={day && day !== '00' ? day : null}
        onChange={d => set(month === '00' ? '' : month, d)}
        columns={7}
        options={Array.from({ length: max }, (_, i) => ({ value: pad(i + 1), label: String(i + 1) }))}
      />
      <Picker
        label="Mes de cumpleaños"
        placeholder="Mes"
        value={month && month !== '00' ? month : null}
        onChange={m => set(m, day === '00' ? '' : day)}
        columns={3}
        options={months.map((m, i) => ({ value: pad(i + 1), label: m }))}
      />
    </div>
  )
}

/** "03-15" → valid birthday, "00-15" / "03-00" → incomplete. */
export const completeBirthday = (v: string | null) => (v && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) ? v : null)

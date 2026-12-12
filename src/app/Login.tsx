import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '@/lib/api'
import { keys } from '@/lib/queries'
import { Button, Field, TextInput } from '@/components/ui'

/** Login, or the one-time owner setup the very first time. */
export function Login({ setupNeeded }: { setupNeeded: boolean }) {
  const qc = useQueryClient()
  const [name, setName] = useState('Tatiana Arias')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await api(setupNeeded ? 'auth/setup' : 'auth/login', { body: setupNeeded ? { name, email, password } : { email, password } })
      await qc.invalidateQueries({ queryKey: keys.auth })
    } catch (err) {
      setError(errorMessage(err))
      setLoading(false)
    }
  }

  return (
    <main className="min-h-dvh md:grid md:grid-cols-2">
      {/* Photo: a soft arch on the phone, the full left half on desktop */}
      <div className="relative px-6 pt-[max(1.5rem,env(safe-area-inset-top))] md:p-0">
        <img
          src="/images/tatiana-640.webp"
          srcSet="/images/tatiana-640.webp 640w, /images/tatiana-1080.webp 1080w"
          sizes="(min-width: 768px) 50vw, 90vw"
          width={640}
          height={800}
          fetchPriority="high"
          alt=""
          className="mx-auto h-[34dvh] w-full max-w-xs rounded-t-full rounded-b-[2rem] object-cover object-[50%_25%] md:sticky md:top-0 md:h-dvh md:max-w-none md:rounded-none"
        />
        <div aria-hidden className="absolute inset-0 hidden bg-gradient-to-t from-wine/45 via-transparent to-transparent md:block" />
        <p aria-hidden className="absolute bottom-10 left-10 hidden font-display text-4xl leading-tight font-medium text-white italic md:block">
          Manos y pies
          <br />
          con amor y detalle
        </p>
      </div>
      <div className="mx-auto flex w-full max-w-sm flex-col justify-center px-6 pt-8 pb-12 md:py-12">
        <p className="text-sm tracking-[0.2em] text-muted uppercase">{setupNeeded ? 'Bienvenida' : 'Tu agenda'}</p>
        <h1 className="mt-2 mb-8 font-display text-5xl leading-[1.05] font-semibold">
          Tatiana Arias <span className="block font-medium text-wine italic">Estudio</span>
        </h1>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {setupNeeded && (
            <>
              <p className="rounded-2xl bg-blush px-4 py-3 text-sm">Primera vez: crea tu cuenta. Solo tú podrás entrar a la agenda.</p>
              <Field label="Tu nombre" htmlFor="name">
                <TextInput id="name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" required />
              </Field>
            </>
          )}
          <Field label="Correo" htmlFor="email">
            <TextInput id="email" type="email" inputMode="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required />
          </Field>
          <Field label="Contraseña" htmlFor="password" hint={setupNeeded ? 'Mínimo 8 caracteres. Guárdala bien.' : undefined}>
            <TextInput id="password" type="password" autoComplete={setupNeeded ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} required />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" block loading={loading} className="mt-2">
            {setupNeeded ? 'Crear mi cuenta' : 'Entrar'}
          </Button>
        </form>
      </div>
    </main>
  )
}

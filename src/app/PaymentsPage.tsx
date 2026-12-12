import { Copy, Pencil, Plus, QrCode, Share2, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { photoUrl } from '@shared/media'
import { accountTitle, accountTypeLabel, paymentText } from '@shared/payments'
import type { PaymentAccount, PaymentAccountType } from '@shared/types'
import { errorMessage } from '@/lib/api'
import { useBootstrap, useSaveSetting } from '@/lib/queries'
import { shareImage } from '@/lib/share'
import { uploadPhoto } from '@/lib/upload'
import { useToast } from '@/components/toast'
import { Button, Card, EmptyState, Field, IconButton, Picker, Sheet, SkeletonList, Spinner, TextInput } from '@/components/ui'
import { SubPage } from './More'

const typeOptions = (Object.keys(accountTypeLabel) as PaymentAccountType[]).map(t => ({ value: t, label: accountTypeLabel[t] }))

export function PaymentsPage() {
  const { data, isPending } = useBootstrap()
  const save = useSaveSetting('payments')
  const toast = useToast()
  const [editing, setEditing] = useState<PaymentAccount | 'new' | null>(null)
  const [sharing, setSharing] = useState<string | null>(null)
  const accounts = data?.settings.payments.accounts ?? []
  const preview = data ? paymentText(accounts, data.settings.deposits.paymentInstructions, location.origin) : null

  const persist = (list: PaymentAccount[]) => save.mutateAsync({ accounts: list })

  return (
    <SubPage title="Cuentas de pago" intro="Tus cuentas y códigos QR. Salen en los mensajes de pago y abono, y en la página /pagar para tus clientas.">
      {isPending ? (
        <SkeletonList rows={3} />
      ) : (
        <>
          {accounts.length ? (
            <ul className="flex flex-col gap-3">
              {accounts.map(a => (
                <li key={a.id}>
                  <Card className="flex items-center gap-3">
                    {a.qrKey ? (
                      <img src={photoUrl(a.qrKey, 'thumb')} alt={`QR de ${accountTitle(a)}`} className="size-16 shrink-0 rounded-xl bg-white object-contain ring-1 ring-nude" />
                    ) : (
                      <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-blush text-wine" aria-hidden>
                        <QrCode className="size-6" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{accountTitle(a)}</span>
                      <span className="block truncate text-[15px] tabular-nums">{a.number}</span>
                      {a.holder && <span className="block truncate text-sm text-muted">{a.holder}</span>}
                    </span>
                    <span className="flex flex-col gap-1">
                      <IconButton label={`Editar ${accountTitle(a)}`} onClick={() => setEditing(a)}>
                        <Pencil className="size-4" />
                      </IconButton>
                      {a.qrKey && (
                        <IconButton
                          label="Compartir QR"
                          disabled={sharing === a.id}
                          onClick={async () => {
                            setSharing(a.id)
                            await shareImage(a.qrKey!, `${accountTitle(a)}: ${a.number}`)
                            setSharing(null)
                          }}
                        >
                          {sharing === a.id ? <Spinner /> : <Share2 className="size-4" />}
                        </IconButton>
                      )}
                    </span>
                  </Card>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Aún no tienes cuentas">Agrega tu Nequi, Daviplata, Bancolombia o tu llave, con su QR si lo tienes.</EmptyState>
          )}
          <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
            Agregar cuenta
          </Button>
          {preview && (
            <div>
              <p className="mb-1 text-sm font-semibold text-muted">Así salen en tus mensajes</p>
              <div className="rounded-2xl rounded-tl-sm bg-[#dcf8c6] px-4 py-3 text-[15px] whitespace-pre-line shadow-sm">{preview}</div>
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Copy className="size-4" />}
                  onClick={() =>
                    navigator.clipboard
                      .writeText(preview)
                      .then(() => toast('Datos copiados'))
                      .catch(() => toast('No se pudo copiar', 'error'))
                  }
                >
                  Copiar
                </Button>
                <a href="/pagar" target="_blank" rel="noopener" className="inline-flex h-9 items-center rounded-full px-3 text-sm font-semibold text-wine underline">
                  Ver página /pagar
                </a>
              </div>
            </div>
          )}
        </>
      )}
      {editing && (
        <AccountSheet
          account={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async acc => {
            const list = editing === 'new' ? [...accounts, acc] : accounts.map(a => (a.id === acc.id ? acc : a))
            await persist(list)
            setEditing(null)
          }}
          onDelete={
            editing === 'new'
              ? undefined
              : async () => {
                  await persist(accounts.filter(a => a.id !== (editing as PaymentAccount).id))
                  setEditing(null)
                }
          }
        />
      )}
    </SubPage>
  )
}

function AccountSheet({ account, onClose, onSave, onDelete }: { account: PaymentAccount | null; onClose: () => void; onSave: (a: PaymentAccount) => Promise<void>; onDelete?: () => Promise<void> }) {
  const toast = useToast()
  const [type, setType] = useState<PaymentAccountType>(account?.type ?? 'nequi')
  const [label, setLabel] = useState(account?.label ?? '')
  const [number, setNumber] = useState(account?.number ?? '')
  const [holder, setHolder] = useState(account?.holder ?? 'Tatiana Arias')
  const [qrKey, setQrKey] = useState<string | null>(account?.qrKey ?? null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const numberHint: Record<PaymentAccountType, string> = {
    nequi: 'El número de celular de tu Nequi',
    daviplata: 'El número de celular de tu Daviplata',
    bancolombia: 'Ej.: Ahorros 123-456789-00',
    llave: 'Tu llave: celular, correo, cédula o @alias',
    bank: 'Tipo y número de cuenta',
    other: 'Número o dato para pagar',
  }

  async function pickQr(files: FileList | null) {
    const f = files?.[0]
    if (!f) return
    setUploading(true)
    try {
      const r = await uploadPhoto<{ key: string }>('admin/media', f)
      setQrKey(r.key)
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setUploading(false)
      if (input.current) input.current.value = ''
    }
  }

  async function run(fn: () => Promise<void>, set: (v: boolean) => void) {
    set(true)
    try {
      await fn()
    } catch {
      // The save mutation already shows the error message.
    } finally {
      set(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={account ? 'Editar cuenta' : 'Nueva cuenta'}
      footer={
        <Button
          block
          size="lg"
          disabled={!number.trim() || uploading}
          loading={saving}
          onClick={() => run(() => onSave({ id: account?.id ?? crypto.randomUUID(), type, label: label.trim() || null, number: number.trim(), holder: holder.trim() || null, qrKey }), setSaving)}
        >
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Tipo" htmlFor="pa-type">
          <Picker id="pa-type" label="Tipo de cuenta" value={type} onChange={setType} options={typeOptions} />
        </Field>
        {(type === 'bank' || type === 'other') && (
          <Field label="Nombre del banco o app" htmlFor="pa-label">
            <TextInput id="pa-label" value={label} onChange={e => setLabel(e.target.value)} placeholder="Ej.: Davivienda" />
          </Field>
        )}
        <Field label="Número o llave" htmlFor="pa-number" hint={numberHint[type]}>
          <TextInput id="pa-number" value={number} onChange={e => setNumber(e.target.value)} inputMode={type === 'nequi' || type === 'daviplata' ? 'tel' : 'text'} />
        </Field>
        <Field label="A nombre de" htmlFor="pa-holder">
          <TextInput id="pa-holder" value={holder} onChange={e => setHolder(e.target.value)} />
        </Field>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Código QR (opcional)</p>
          <p className="text-sm text-muted">Toma una captura del QR desde tu app de Nequi, Daviplata o Bancolombia y súbela aquí.</p>
          {qrKey && <img src={photoUrl(qrKey, 'full')} alt="Código QR" className="mx-auto w-48 rounded-2xl bg-white object-contain ring-1 ring-nude" />}
          <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={e => pickQr(e.target.files)} />
          <div className="flex gap-2">
            <Button variant="secondary" icon={<QrCode className="size-4" />} loading={uploading} onClick={() => input.current?.click()}>
              {qrKey ? 'Cambiar QR' : 'Subir QR'}
            </Button>
            {qrKey && (
              <Button variant="ghost" onClick={() => setQrKey(null)}>
                Quitar QR
              </Button>
            )}
          </div>
        </div>
        {onDelete && (
          <Button variant="danger" icon={<Trash2 className="size-4" />} loading={deleting} onClick={() => run(onDelete, setDeleting)}>
            Eliminar cuenta
          </Button>
        )}
      </div>
    </Sheet>
  )
}

/** Used by the checkout and appointment screens: shares the first QR, if any. */
export function ShareQrButton({ text }: { text: string }) {
  const { data } = useBootstrap()
  const [busy, setBusy] = useState(false)
  const qr = data?.settings.payments.accounts.find(a => a.qrKey)
  if (!qr) return null
  return (
    <Button
      variant="secondary"
      icon={<QrCode className="size-4" />}
      loading={busy}
      onClick={async () => {
        setBusy(true)
        await shareImage(qr.qrKey!, text)
        setBusy(false)
      }}
    >
      Enviar QR
    </Button>
  )
}


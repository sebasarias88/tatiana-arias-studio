import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ImagePlus } from 'lucide-react'
import { useRef, useState } from 'react'
import { errorMessage } from '@/lib/api'
import { uploadPhoto } from '@/lib/upload'
import { useToast } from './toast'
import { Button, cx, Spinner } from './ui'

/**
 * Button that opens the photo library / camera (iPhone offers both), optimizes each photo
 * and uploads them one by one, showing how many are left.
 */
export function PhotoUploadButton({ path, invalidate, label = 'Subir fotos', multiple = true, variant = 'soft', onDone }: { path: string; invalidate: QueryKey[]; label?: string; multiple?: boolean; variant?: 'soft' | 'primary' | 'secondary'; onDone?: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const qc = useQueryClient()
  const toast = useToast()

  async function handle(files: FileList | null) {
    if (!files?.length) return
    const list = [...files].slice(0, 20)
    setProgress({ done: 0, total: list.length })
    let ok = 0
    for (const [i, f] of list.entries()) {
      try {
        await uploadPhoto(path, f)
        ok++
      } catch (e) {
        toast(errorMessage(e), 'error')
      }
      setProgress({ done: i + 1, total: list.length })
    }
    await Promise.all(invalidate.map(k => qc.invalidateQueries({ queryKey: k })))
    setProgress(null)
    if (input.current) input.current.value = ''
    if (ok) toast(ok === 1 ? 'Foto subida' : `${ok} fotos subidas`)
    onDone?.()
  }

  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple={multiple} className="sr-only" tabIndex={-1} aria-hidden onChange={e => handle(e.target.files)} />
      <Button variant={variant} icon={<ImagePlus className="size-4" />} loading={!!progress} onClick={() => input.current?.click()}>
        {label}
      </Button>
      {progress && progress.total > 1 && (
        <p role="status" className="text-sm text-muted">
          Subiendo {Math.min(progress.done + 1, progress.total)} de {progress.total}…
        </p>
      )}
    </>
  )
}

/** Square-ish thumbnail with an optional busy overlay. */
export function Thumb({ src, alt, busy, className, dim }: { src: string; alt: string; busy?: boolean; className?: string; dim?: boolean }) {
  return (
    <span className={cx('relative block overflow-hidden rounded-2xl bg-nude/40', className)}>
      <img src={src} alt={alt} loading="lazy" className={cx('aspect-[4/5] w-full object-cover', dim && 'opacity-40')} />
      {busy && (
        <span className="absolute inset-0 grid place-items-center bg-cream/60 text-wine">
          <Spinner className="size-5" />
        </span>
      )}
    </span>
  )
}

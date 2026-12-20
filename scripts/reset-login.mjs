/**
 * Recover access to the app when the login was forgotten (only the owner of the Cloudflare
 * account can run this, because it needs `wrangler login`).
 *   pnpm reset:login            → shows the login email and asks for a NEW password
 *   pnpm reset:login --local    → same, against the local dev database
 * The password is never stored in plain text: it is hashed here (PBKDF2, same format as the
 * Worker) and only the hash goes to the database. Every open session is closed.
 */
import { spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline'

const target = process.argv.includes('--local') ? '--local' : '--remote'

function d1(sql) {
  const r = spawnSync('pnpm', ['-s', 'wrangler', 'd1', 'execute', 'DB', target, '--json', '--command', sql], { encoding: 'utf8' })
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout)
    console.error('\nNo se pudo hablar con la base de datos. ¿Hiciste `pnpm wrangler login` con la cuenta de Cloudflare de Tatiana?')
    process.exit(1)
  }
  return JSON.parse(r.stdout)[0]?.results ?? []
}

/** One prompt for the whole run; what is typed for the password is not shown. */
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY })
let muted = false
rl._writeToOutput = s => {
  if (!muted || s.includes('\n')) rl.output.write(muted ? '\n' : s)
}
const lines = rl[Symbol.asyncIterator]()
async function askHidden(question) {
  process.stdout.write(question)
  muted = true
  const { value } = await lines.next()
  muted = false
  return value ?? ''
}

const hex = buf => Buffer.from(buf).toString('hex')
async function hashSecret(secret, iterations = 100_000) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  return `${iterations}$${hex(salt)}$${hex(bits)}`
}

const [owner] = d1('SELECT id, name, email FROM owner LIMIT 1')
if (!owner) {
  console.log('Todavía no hay cuenta creada: abre /app y créala desde ahí.')
  process.exit(0)
}
console.log(`\nCuenta: ${owner.name}\nCorreo para entrar: ${owner.email}\n`)

const password = await askHidden('Nueva contraseña (mínimo 8 caracteres, no se ve al escribir): ')
if (password.length < 8) {
  rl.close()
  console.error('Muy corta: usa 8 caracteres o más. No se cambió nada.')
  process.exit(1)
}
const again = await askHidden('Repítela: ')
if (again !== password) {
  rl.close()
  console.error('No coinciden. No se cambió nada.')
  process.exit(1)
}

rl.close()
const hash = await hashSecret(password)
// Only hex, digits and "$" go into the SQL, so there is nothing to escape.
d1(`UPDATE owner SET password_hash = '${hash}' WHERE id = '${owner.id.replace(/[^\w-]/g, '')}'; DELETE FROM sessions; DELETE FROM login_attempts;`)
console.log(`\nListo. Entra con ${owner.email} y la contraseña nueva. Se cerró la sesión en todos los celulares.`)

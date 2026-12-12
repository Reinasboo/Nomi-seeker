import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { NomiError } from '@nomi/shared'

/**
 * SSRF guard for merchant-supplied webhook URLs: https only, no credentials, and every resolved address must be
 * public. Checked when the URL is saved and again immediately before each delivery (DNS can change).
 * Deliveries also use redirect: 'manual' so a public host cannot bounce the request to an internal one.
 */
export async function assertPublicHttpsUrl(raw: string, resolve: (host: string) => Promise<string[]> = defaultResolve): Promise<URL> {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new NomiError('VALIDATION', 'Invalid webhook URL')
  }
  if (u.protocol !== 'https:') throw new NomiError('VALIDATION', 'Webhook URL must use https')
  if (u.username || u.password) throw new NomiError('VALIDATION', 'Webhook URL must not contain credentials')
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (!host || /^localhost$/i.test(host) || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new NomiError('VALIDATION', 'Webhook host must be a public internet host')
  }
  const addrs = isIP(host) ? [host] : await resolve(host).catch(() => [])
  if (addrs.length === 0) throw new NomiError('VALIDATION', 'Webhook host does not resolve')
  for (const a of addrs) if (!isPublicAddress(a)) throw new NomiError('VALIDATION', 'Webhook host resolves to a private or reserved address')
  return u
}

async function defaultResolve(host: string): Promise<string[]> {
  return (await lookup(host, { all: true, verbatim: true })).map((r) => r.address)
}

export function isPublicAddress(addr: string): boolean {
  const v = isIP(addr)
  if (v === 4) return isPublicV4(addr)
  if (v === 6) {
    const a = addr.toLowerCase()
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a)
    if (mapped) return isPublicV4(mapped[1]!)
    if (a === '::' || a === '::1') return false
    if (/^f[cd]/.test(a)) return false // unique local fc00::/7
    if (/^fe[89ab]/.test(a)) return false // link-local fe80::/10
    if (/^ff/.test(a)) return false // multicast
    if (a.startsWith('64:ff9b:')) return false // NAT64 (may map to internal v4)
    if (a.startsWith('2001:db8') || a.startsWith('2001:0db8')) return false // documentation
    return true
  }
  return false
}

function isPublicV4(a: string): boolean {
  const p = a.split('.').map(Number)
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return false
  const [x, y] = p as [number, number, number, number]
  if (x === 0 || x === 10 || x === 127) return false
  if (x === 169 && y === 254) return false
  if (x === 172 && y >= 16 && y <= 31) return false
  if (x === 192 && y === 168) return false
  if (x === 100 && y >= 64 && y <= 127) return false // CGNAT
  if (x === 192 && y === 0) return false
  if (x === 198 && (y === 18 || y === 19)) return false // benchmarking
  if (x >= 224) return false // multicast + reserved + broadcast
  return true
}

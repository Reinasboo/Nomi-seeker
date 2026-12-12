/** Random identifiers using the platform CSPRNG (Node, Hermes w/ quick-crypto, browsers). */
export function randomId(prefix: string, bytes = 12): string {
  const b = new Uint8Array(bytes)
  globalThis.crypto.getRandomValues(b)
  let s = ''
  for (const x of b) s += x.toString(16).padStart(2, '0')
  return `${prefix}_${s}`
}

/** Short human-friendly invoice reference, e.g. NOMI-7K3Q-9XWD (no ambiguous chars). */
export function invoiceReference(): string {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
  const b = new Uint8Array(8)
  globalThis.crypto.getRandomValues(b)
  const c = [...b].map((x) => alphabet[x % alphabet.length]).join('')
  return `NOMI-${c.slice(0, 4)}-${c.slice(4)}`
}

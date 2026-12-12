const REF_RE = /(NOMI-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4})/

/**
 * Extract ONLY an invoice reference from a scanned payload (nomi://pay/REF or https://…/pay/REF).
 * Destination, amount and mint are always loaded from the Nomi server record; anything else in the QR is ignored,
 * so a malicious QR cannot substitute a payment destination.
 */
export function parseInvoiceQr(data: string): string | null {
  const t = data.trim()
  if (!/^(nomi:\/\/pay\/|https:\/\/[^\s/]+\/pay\/)/i.test(t)) return null
  const m = REF_RE.exec(t)
  return m ? m[1]! : null
}

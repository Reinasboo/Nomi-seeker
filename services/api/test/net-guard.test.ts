import { describe, expect, it } from 'vitest'
import { assertPublicHttpsUrl, isPublicAddress } from '../src/net-guard'

describe('net guard', () => {
  it('classifies addresses', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1']) expect(isPublicAddress(a), a).toBe(false)
    for (const a of ['93.184.216.34', '1.1.1.1', '172.32.0.1', '2606:4700::1111']) expect(isPublicAddress(a), a).toBe(true)
  })
  it('rejects hostnames that resolve to private addresses (DNS-based SSRF)', async () => {
    await expect(assertPublicHttpsUrl('https://evil.example/x', async () => ['93.184.216.34', '10.0.0.1'])).rejects.toMatchObject({ code: 'VALIDATION' })
    await expect(assertPublicHttpsUrl('https://good.example/x', async () => ['93.184.216.34'])).resolves.toBeTruthy()
    await expect(assertPublicHttpsUrl('https://nx.example/x', async () => [])).rejects.toMatchObject({ code: 'VALIDATION' })
  })
})

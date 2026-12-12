/**
 * TECHNICAL PROOF (vision §17) — read-only mainnet simulation.
 *
 * Proves, against live mainnet state, live CoinGecko/GeckoTerminal data and live Jupiter V2 /build routes, that:
 *   1. a two-input basket (SOL + JUP → USDC) can be composed into ONE v0 transaction within size limits,
 *   2. the transaction passes Nomi's allow-list validator,
 *   3. simulation succeeds and the merchant receives exactly the invoice amount,
 *   4. customer spend stays within the approved plan.
 *
 * It does NOT sign or submit anything (no private key is involved). Wallet authorization via MWA and
 * on-chain submission require a real wallet and funds and are reported as NOT PROVEN here.
 *
 * Usage: npx tsx scripts/technical-proof.ts [walletAddress]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { CoinGeckoClient, CoinGeckoMarketIntelligence } from '@nomi/coingecko'
import { JupiterClient, JupiterQuoteProvider } from '@nomi/jupiter'
import { buildPaymentTransaction, createRpc, readWallet } from '@nomi/solana'
import { defaultMerchantPolicy, defaultSpendingProfile, planPayment } from '@nomi/spend-engine'
import { fromBaseUnits, NATIVE_SOL_MINT, TOKEN_PROGRAM_ID, usdcMint, type PaymentPlan } from '@nomi/shared'

const WALLET = process.argv[2] ?? process.env.PROOF_WALLET ?? 'GDQNsucLLCg37SyTnbVGxDzG1yDkaKP7bExcfHtZf9Kb'
// Arbitrary merchant destination for simulation (its USDC ATA is created idempotently inside the transaction).
const MERCHANT = process.env.PROOF_MERCHANT ?? 'BACKsEEY2z3fMk33h7jtEDnVdE3gsqAnP8U1QQsYoTki'
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const USDC = usdcMint('mainnet-beta')
const RPC_URL = process.env.SOLANA_RPC_URL_MAINNET ?? 'https://api.mainnet-beta.solana.com'

const log: string[] = []
const say = (s: string) => {
  console.log(s)
  log.push(s)
}

async function runCase(name: string, invoiceUsdc: bigint, rules: ReturnType<typeof defaultSpendingProfile>['rules'], mode: 'AUTO' | 'CUSTOM', selected?: string[]) {
  say(`\n## ${name}`)
  const rpc = createRpc(RPC_URL)
  const { snapshot, ignored } = await readWallet(rpc, WALLET, 'mainnet-beta')
  say(`Wallet ${WALLET} @ slot ${snapshot.slot}: ` + snapshot.holdings.filter((h) => [NATIVE_SOL_MINT, JUP, USDC].includes(h.mint)).map((h) => `${h.mint.slice(0, 4)}=${fromBaseUnits(BigInt(h.amount), h.decimals)}`).join(', ') + ` (+${snapshot.holdings.length - 1} token accounts, ${ignored.length} ignored)`)
  const holdings = snapshot.holdings.filter((h) => [NATIVE_SOL_MINT, JUP, USDC].includes(h.mint))
  const wallet = { ...snapshot, holdings }

  const cg = new CoinGeckoMarketIntelligence(new CoinGeckoClient({ plan: (process.env.COINGECKO_API_PLAN as any) || 'public', apiKey: process.env.COINGECKO_API_KEY }))
  const market = await cg.observe(holdings.map((h) => h.mint).concat(USDC))
  say('CoinGecko/GeckoTerminal: ' + market.map((m) => `${m.symbol} $${m.priceUsd} liq $${m.liquidityUsd} (${m.dataQuality})`).join('; '))

  const jupiter = new JupiterQuoteProvider(new JupiterClient({ apiKey: process.env.JUPITER_API_KEY }), 60_000)
  const profile = { ...defaultSpendingProfile('proof'), strategy: 'LOWEST_COST' as const, rules }
  const merchantPolicy = defaultMerchantPolicy(USDC)
  const invoice = { id: 'proof', settlementMint: USDC, settlementAmount: invoiceUsdc, settlementDecimals: 6, expiresAt: new Date(Date.now() + 600_000).toISOString() }
  const t0 = Date.now()
  const result = await planPayment({ invoice, wallet, profile, merchantPolicy, market, mode, selectedMints: selected, tuning: { quoteTtlMs: 120_000 } }, jupiter)
  say(`Plan generation: ${Date.now() - t0} ms (Jupiter requests so far: ${jupiter.client.usage.requests})`)
  if (!result.ok) {
    say(`PLAN FAILED: ${result.failure.code} — ${result.failure.message}`)
    for (const d of result.failure.decisions) say(`  - ${d.symbol}: ${d.status} ${d.reasons.join(',')}`)
    return { ok: false as const }
  }
  const plan: PaymentPlan = result.plan
  for (const c of plan.contributions) say(`  contribution: ${fromBaseUnits(BigInt(c.inputAmount), c.decimals)} ${c.symbol} → min ${fromBaseUnits(BigInt(c.minimumOutput), 6)} USDC (${c.route}, impact ${c.priceImpactBps} bps)`)
  say(`  guaranteed settlement output ${fromBaseUnits(BigInt(plan.guaranteedSettlementOutput), 6)} USDC ≥ required ${fromBaseUnits(invoiceUsdc, 6)}`)

  const t1 = Date.now()
  try {
    const built = await buildPaymentTransaction(rpc, jupiter, {
      plan,
      merchantOwner: MERCHANT,
      settlementTokenProgram: TOKEN_PROGRAM_ID,
      settlementDecimals: 6,
      memo: 'nomi:PROOF-0001',
      slippageBps: Math.min(profile.maxSlippageBps, merchantPolicy.maxSlippageBps),
      inputTokenPrograms: Object.fromEntries(holdings.map((h) => [h.mint, h.tokenProgram])),
    })
    say(`Built + validated + simulated in ${Date.now() - t1} ms`)
    say(`  size ${built.sizeBytes} bytes, ${built.validation.summary.instructionCount} instructions, programs: ${built.validation.summary.programs.length}`)
    say(`  swaps in one transaction: ${built.validation.summary.swaps.length}; validator issues: ${built.validation.issues.length}`)
    say(`  simulation: ok=${built.simulation.ok}, compute units ${built.simulation.unitsConsumed}`)
    say(`  simulated merchant USDC delta: ${fromBaseUnits(BigInt(built.simulatedMerchantDelta), 6)} (expected ${fromBaseUnits(invoiceUsdc, 6)})`)
    if (name.includes('basket')) {
      mkdirSync('packages/transaction-validator/test/fixtures', { recursive: true })
      const ser = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? `${x}n` : x), 2)
      writeFileSync('packages/transaction-validator/test/fixtures/basket-tx.json', ser({ capturedAt: new Date().toISOString(), note: 'Real composed (unsigned) mainnet transaction from scripts/technical-proof.ts', wireBase64: built.wireBase64, expected: built.expected }))
    }
    return { ok: true as const, swaps: built.validation.summary.swaps.length }
  } catch (e: any) {
    say(`BUILD/SIMULATION FAILED: ${e.code ?? ''} ${e.message}`)
    if (e.details) say('  details: ' + JSON.stringify(e.details).slice(0, 1500))
    return { ok: false as const }
  }
}

async function main() {
  say(`# Nomi technical proof — ${new Date().toISOString()}`)
  say('Mode: read-only mainnet simulation (no signing, no submission, no funds moved).')
  const single = await runCase('Case 1: single-asset SOL → USDC payment ($0.50)', 500_000n, [], 'CUSTOM', [NATIVE_SOL_MINT])
  // Cap SOL at 8 bps of the holding so the basket must combine SOL and JUP.
  const basket = await runCase('Case 2: two-input basket SOL + JUP → USDC ($1.00)', 1_000_000n, [{ id: 'cap', type: 'MAX_PERCENT_OF_HOLDING', mint: NATIVE_SOL_MINT, bps: 8, enabled: true }], 'CUSTOM', [NATIVE_SOL_MINT, JUP])
  say('\n## Verdict')
  say(`- Single-asset composition + validation + simulation: ${single.ok ? 'PROVEN (simulation)' : 'NOT PROVEN'}`)
  say(`- Two-input atomic basket in one transaction: ${basket.ok && basket.swaps === 2 ? 'PROVEN (simulation)' : 'NOT PROVEN'}`)
  say('- One MWA wallet authorization on Seeker: NOT PROVEN here (requires device + wallet).')
  say('- On-chain submission and settlement verification: NOT PROVEN here (requires a funded wallet the operator controls).')
  mkdirSync('docs', { recursive: true })
  writeFileSync('docs/TECHNICAL_PROOF.md', log.join('\n') + '\n')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

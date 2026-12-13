import type { Cluster, TokenHolding, WalletSnapshot } from '@nomi/shared'
import { NATIVE_SOL_MINT, NomiError, SOL_DECIMALS, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@nomi/shared'
import { address } from '@solana/kit'
import { findAssociatedTokenPda } from '@solana-program/token'
import type { SolanaRpc } from './rpc'

export interface WalletReadResult {
  snapshot: WalletSnapshot
  /** Token accounts not counted as spendable (non-canonical accounts, wSOL accounts). */
  ignored: Array<{ account: string; mint: string; amount: string; reason: string }>
}

/**
 * Authoritative balances from Solana RPC (never from market data).
 * Spendable positions: native SOL + canonical associated token accounts (Token and Token-2022).
 */
export async function readWallet(rpc: SolanaRpc, owner: string, cluster: Cluster): Promise<WalletReadResult> {
  const o = address(owner)
  try {
    const [bal, legacy, t22] = await Promise.all([
      rpc.getBalance(o, { commitment: 'confirmed' }).send(),
      rpc.getTokenAccountsByOwner(o, { programId: address(TOKEN_PROGRAM_ID) }, { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
      rpc.getTokenAccountsByOwner(o, { programId: address(TOKEN_2022_PROGRAM_ID) }, { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    ])
    const holdings: TokenHolding[] = [
      { mint: NATIVE_SOL_MINT, account: owner, tokenProgram: TOKEN_PROGRAM_ID, decimals: SOL_DECIMALS, amount: bal.value.toString(), isNative: true, frozen: false },
    ]
    const ignored: WalletReadResult['ignored'] = []
    const entries = [
      ...legacy.value.map((v) => ({ v, program: TOKEN_PROGRAM_ID })),
      ...t22.value.map((v) => ({ v, program: TOKEN_2022_PROGRAM_ID })),
    ]
    for (const { v, program } of entries) {
      const info = (v.account.data as any)?.parsed?.info
      if (!info?.mint || !info?.tokenAmount) continue
      const mint: string = info.mint
      const amount: string = info.tokenAmount.amount
      const decimals: number = info.tokenAmount.decimals
      const pubkey = String(v.pubkey)
      if (mint === NATIVE_SOL_MINT) {
        if (amount !== '0') ignored.push({ account: pubkey, mint, amount, reason: 'Wrapped SOL token account (unwrap to spend)' })
        continue
      }
      const [expected] = await findAssociatedTokenPda({ owner: o, mint: address(mint), tokenProgram: address(program) })
      if (String(expected) !== pubkey) {
        if (amount !== '0') ignored.push({ account: pubkey, mint, amount, reason: 'Not the canonical associated token account' })
        continue
      }
      if (!/^\d+$/.test(amount) || amount === '0' || !Number.isInteger(decimals)) continue
      holdings.push({ mint, account: pubkey, tokenProgram: program, decimals, amount, isNative: false, frozen: info.state === 'frozen' })
    }
    return {
      snapshot: { owner, cluster, slot: bal.context.slot.toString(), fetchedAt: new Date().toISOString(), holdings },
      ignored,
    }
  } catch (e) {
    throw new NomiError('RPC_ERROR', `Could not read wallet balances: ${(e as Error).message}`)
  }
}

/** Whether a token account exists (used to decide ATA creation and fee estimates). */
export async function accountExists(rpc: SolanaRpc, account: string): Promise<boolean> {
  const r = await rpc.getAccountInfo(address(account), { encoding: 'base64', commitment: 'confirmed' }).send()
  return r.value !== null
}

export async function associatedTokenAddress(owner: string, mint: string, tokenProgram: string): Promise<string> {
  const [ata] = await findAssociatedTokenPda({ owner: address(owner), mint: address(mint), tokenProgram: address(tokenProgram) })
  return String(ata)
}

/** Read a mint's decimals and owning token program from chain. */
export async function readMint(rpc: SolanaRpc, mint: string): Promise<{ decimals: number; tokenProgram: string }> {
  const r = await rpc.getAccountInfo(address(mint), { encoding: 'jsonParsed', commitment: 'confirmed' }).send()
  const v = r.value as any
  if (!v) throw new NomiError('NOT_FOUND', `Mint ${mint} not found on chain`)
  const owner = String(v.owner)
  if (owner !== TOKEN_PROGRAM_ID && owner !== TOKEN_2022_PROGRAM_ID) throw new NomiError('VALIDATION', `${mint} is not an SPL token mint`)
  const decimals = v.data?.parsed?.info?.decimals
  if (!Number.isInteger(decimals)) throw new NomiError('VALIDATION', `Could not read decimals of ${mint}`)
  return { decimals, tokenProgram: owner }
}

# Nomi technical proof — 2026-12-12T15:50:05.349Z
Mode: read-only mainnet simulation (no signing, no submission, no funds moved).

## Case 1: single-asset SOL → USDC payment ($0.50)
Wallet GDQNsucLLCg37SyTnbVGxDzG1yDkaKP7bExcfHtZf9Kb @ slot 480661728: So11=13.194875728, JUPy=2.908396, EPjF=203.226349 (+3202 token accounts, 1 ignored)
CoinGecko/GeckoTerminal: SOL $57.9679910445 liq $15664640899.68 (OK); JUP $0.1938670152 liq $3102494.57 (OK); USDC $0.9982556857 liq $297125051.22 (OK)
Plan generation: 2255 ms (Jupiter requests so far: 2)
  contribution: 0.008683192 SOL → min 0.500982 USDC (swap, impact 0 bps)
  guaranteed settlement output 0.500982 USDC ≥ required 0.5
Built + validated + simulated in 2936 ms
  size 813 bytes, 11 instructions, programs: 6
  swaps in one transaction: 1; validator issues: 0
  simulation: ok=true, compute units 62700
  simulated merchant USDC delta: 0.5 (expected 0.5)

## Case 2: two-input basket SOL + JUP → USDC ($1.00)
Wallet GDQNsucLLCg37SyTnbVGxDzG1yDkaKP7bExcfHtZf9Kb @ slot 480661777: So11=13.19434379, JUPy=2.908396, EPjF=203.229159 (+3202 token accounts, 1 ignored)
CoinGecko/GeckoTerminal: SOL $57.9679910445 liq $15664640899.68 (OK); JUP $0.1938670152 liq $3102494.57 (OK); USDC $0.9982556857 liq $297125051.22 (OK)
Plan generation: 6711 ms (Jupiter requests so far: 4)
  contribution: 0.010555475 SOL → min 0.608882 USDC (swap, impact 2 bps)
  contribution: 2.032463 JUP → min 0.391809 USDC (swap, impact 1 bps)
  guaranteed settlement output 1.000691 USDC ≥ required 1
Built + validated + simulated in 2112 ms
  size 1114 bytes, 12 instructions, programs: 6
  swaps in one transaction: 2; validator issues: 0
  simulation: ok=true, compute units 180822
  simulated merchant USDC delta: 1 (expected 1)

## Verdict
- Single-asset composition + validation + simulation: PROVEN (simulation)
- Two-input atomic basket in one transaction: PROVEN (simulation)
- One MWA wallet authorization on Seeker: NOT PROVEN here (requires device + wallet).
- On-chain submission and settlement verification: NOT PROVEN here (requires a funded wallet the operator controls).

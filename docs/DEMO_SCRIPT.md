# Three-minute demo script

Record on a real device. Only show what actually works on that build; if a step is not yet verified on hardware, cut it rather than simulate it. For swaps, use mainnet with small amounts (Jupiter has no devnet liquidity) or show a devnet direct-USDC payment and the mainnet simulation proof separately and say so.

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Wallet holding SOL, JUP, some USDC | "Owning several tokens isn't the same as being able to pay. Today you'd pick what to sell, swap, then pay." |
| 0:20–0:45 | Merchant mode → New invoice → $X USD → QR | "The merchant creates a real invoice. Nomi fixes the USDC settlement amount and signs the record." |
| 0:45–1:05 | Customer mode → Scan → invoice screen (verified wallet, signature valid, expiry) | "The QR only carries a reference. Destination and amount come from Nomi's signed record." |
| 1:05–1:35 | Plan: contributions, "Why these assets" with an asset excluded (e.g. low liquidity or never-spend rule), CoinGecko attribution | "My USDC reserve is protected. This token was excluded because its GeckoTerminal liquidity is below my threshold. That decision came from CoinGecko data." |
| 1:35–2:05 | Approval screen: assets leaving, merchant destination, fee, slippage, "Checked on this device" → wallet prompt → approve | "Before my wallet opens, the phone re-checks the transaction: only known programs, only my signature, exactly this amount to this merchant." |
| 2:05–2:35 | Confirming → receipt with signature → explorer → merchant dashboard updates | "Nomi submitted it and verified the merchant received USDC on-chain before showing a receipt." |
| 2:35–3:00 | Spending rules screen; mention hybrid invoice signature scope | "These are my rules. Nomi won't silently override them. The invoice signature is post-quantum hybrid — it protects Nomi's records, not Solana itself." |

Backup evidence to have on screen if live swaps are not possible: `docs/TECHNICAL_PROOF.md` (two-input basket simulated on mainnet, 1,114 bytes, merchant delta exact).

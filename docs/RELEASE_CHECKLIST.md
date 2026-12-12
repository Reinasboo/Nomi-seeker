# Release checklist

## Android build
- [x] Application id `app.nomi.seeker`, version 0.1.0 / versionCode 1 (`apps/mobile/app.json`)
- [x] Permissions: CAMERA only; RECORD_AUDIO, storage and overlay explicitly blocked
- [x] Deep link scheme `nomi://`; native project generates (`expo prebuild -p android`)
- [x] JS bundle builds for Android (Hermes)
- [x] No secrets in the bundle (scan: 0 hits)
- [x] `eas.json` profiles: development / preview (APK) / production (APK, mainnet)
- [ ] Release signing keystore — must be created by the team (`eas credentials` or `keytool`); never committed
- [ ] `eas build -p android --profile production` (or local `./gradlew assembleRelease`) — BLOCKED here: no toolchain / disk
- [ ] Install APK, test startup, wallet, payment (DEVICE_VALIDATION.md)
- [x] Replace template icons/splash with Nomi brand assets (`npm run brand`)

### Local release build (on a machine with the toolchain)
```bash
cd apps/mobile
npx expo prebuild -p android
# android/gradle.properties or env: NOMI_UPLOAD_STORE_FILE, NOMI_UPLOAD_KEY_ALIAS, passwords (never commit)
cd android && ./gradlew assembleRelease   # → app/build/outputs/apk/release/app-release.apk
```

## Backend deployment
- [ ] Supabase project; apply `supabase/migrations`
- [ ] Host `services/api` (Node 22+, `npm run api:start`) behind HTTPS; set `DATABASE_URL`, `SUPABASE_JWT_SECRET`, `PUBLIC_APP_URL`, `SOLANA_CLUSTER`, `SOLANA_RPC_URL`, `COINGECKO_*`, `JUPITER_API_KEY`, `INVOICE_SIGNING_KEY`
- [ ] Generate signing key with `scripts/generate-signing-key.ts`, store in secret manager, publish `GET /keys/invoice-signing`
- [ ] Run `scripts/api-smoke.ts <url>` against the deployment

## Solana dApp Store
- [ ] Signed release APK
- [x] App icon (512×512), feature graphic 1024×500, 6 store images (design mockups) — `docs/media`
- [ ] Real device screenshots (`scripts/capture-screenshots.sh`) if the store or judges require captures
- [ ] Description, release notes, version info
- [x] Draft privacy policy (`docs/PRIVACY_POLICY.md`) — must be reviewed and hosted
- [ ] Permission disclosure (camera: QR only) and network disclosure (devnet build vs mainnet build)
- [ ] Support contact
- [ ] Publisher wallet + dApp Store CLI submission

## Hackathon submission
- [x] Public GitHub repository (Apache-2.0)
- [ ] Release APK attached to a GitHub release
- [x] README, `.env.example`, CoinGecko and Solana Mobile integration explanations
- [x] Test results, known limitations documented
- [ ] Screenshots, 3-minute demo video (script: DEMO_SCRIPT.md)
- [ ] Select the correct hackathon track

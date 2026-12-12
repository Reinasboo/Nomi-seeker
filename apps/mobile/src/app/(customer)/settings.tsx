import { hasSeekerGenesisToken } from '@solana-mobile/skr-genesis-token'
import { createSolanaRpc, address as toAddress } from '@solana/kit'
import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { Linking } from 'react-native'
import { API_URL, EXPECTED_CLUSTER } from '@/lib/config'
import { shortAddr } from '@/lib/format'
import { useSession } from '@/lib/session'
import { Button, Card, ClusterBadge, Header, Row, Screen, Section, Text } from '@/ui/components'
import { color } from '@/ui/theme'

// Seeker Genesis Tokens live on mainnet regardless of the payment cluster. Optional, informational only.
const mainnetRpc = createSolanaRpc('https://api.mainnet-beta.solana.com')

export default function Settings() {
  const s = useSession()
  const genesis = useQuery({
    queryKey: ['genesis', s.wallet],
    queryFn: () => hasSeekerGenesisToken(mainnetRpc, toAddress(s.wallet!)),
    enabled: !!s.wallet,
    staleTime: 60 * 60_000,
    retry: false,
  })
  return (
    <Screen>
      <Header title="Settings" />
      <Section title="Wallet">
        <Card>
          <Row label="Connected wallet" value={s.wallet ? shortAddr(s.wallet, 6) : '—'} mono />
          <Row label="Seeker Genesis Token" value={genesis.isLoading ? 'checking…' : genesis.data === true ? 'Held' : genesis.data === false ? 'Not held' : 'Unavailable'} sub="Optional. Not required for any Nomi feature." />
          <Button label="Disconnect wallet" variant="secondary" onPress={() => void s.signOut().then(() => router.replace('/onboarding'))} />
        </Card>
      </Section>
      <Section title="Network">
        <Card>
          <Row label="Cluster" value={<ClusterBadge cluster={s.config?.cluster ?? EXPECTED_CLUSTER} />} />
          <Row label="Nomi server" value={API_URL.replace(/^https?:\/\//, '')} />
          <Row label="Swaps" value={s.config?.swapsAvailable ? 'Available (Jupiter)' : 'Unavailable on this network'} />
        </Card>
      </Section>
      <Section title="Spending">
        <Card>
          <Button label="Spending rules" variant="secondary" icon="options-outline" onPress={() => router.push('/rules')} />
        </Card>
      </Section>
      <Section title="Mode">
        <Card>
          <Text v="small" c={color.muted}>Switch to the merchant view to accept payments and create invoices.</Text>
          <Button label="Switch to merchant mode" variant="secondary" icon="storefront-outline" onPress={() => (s.setRole('merchant'), router.replace(s.merchant ? '/(merchant)/overview' : '/merchant-setup'))} />
        </Card>
      </Section>
      <Section title="Security & privacy">
        <Card tone="sunken">
          <Text v="small" c={color.inkSoft}>Nomi is non-custodial. It never requests or stores seed phrases or private keys. Every payment is authorized in your wallet after Nomi checks the transaction on this device.</Text>
          <Text v="small" c={color.inkSoft}>Invoice records can carry hybrid Ed25519 + ML-DSA-65 signatures. These protect Nomi’s invoice records only; Solana transactions themselves are not post-quantum secure.</Text>
          <Button label="CoinGecko API terms" variant="ghost" onPress={() => void Linking.openURL('https://www.coingecko.com/en/api_terms')} />
        </Card>
      </Section>
    </Screen>
  )
}

import { Redirect } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { useSession } from '@/lib/session'
import { prefs } from '@/lib/storage'
import { NomiMark } from '@/ui/brand'
import { Loading } from '@/ui/components'
import { color } from '@/ui/theme'

export default function Index() {
  const s = useSession()
  const [now] = useState(() => Date.now())
  if (!s.ready) {
    return (
      <View style={{ flex: 1, backgroundColor: color.bg, justifyContent: 'center', alignItems: 'center' }}>
        <NomiMark size={72} />
        <Loading label="Starting Nomi" />
      </View>
    )
  }
  if (!prefs.onboarded() || !s.signedIn) return <Redirect href="/onboarding" />
  const pending = prefs.pendingPayment()
  if (pending && now - pending.at < 30 * 60_000) return <Redirect href={{ pathname: '/pay/[reference]', params: { reference: pending.reference, resume: pending.intentId } }} />
  if (s.role === 'merchant') return <Redirect href={s.merchant ? '/(merchant)/overview' : '/merchant-setup'} />
  return <Redirect href="/(customer)/home" />
}

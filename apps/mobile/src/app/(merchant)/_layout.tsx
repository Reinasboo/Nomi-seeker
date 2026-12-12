import Ionicons from '@expo/vector-icons/Ionicons'
import { Redirect, Tabs } from 'expo-router'
import { useSession } from '@/lib/session'
import { color } from '@/ui/theme'

const icons: Record<string, [string, string]> = {
  overview: ['stats-chart', 'stats-chart-outline'],
  invoices: ['document-text', 'document-text-outline'],
  transactions: ['swap-vertical', 'swap-vertical-outline'],
  acceptance: ['options', 'options-outline'],
  business: ['storefront', 'storefront-outline'],
}

export default function MerchantTabs() {
  const s = useSession()
  if (s.ready && !s.signedIn) return <Redirect href="/onboarding" />
  if (s.ready && !s.merchant) return <Redirect href="/merchant-setup" />
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.faint,
        tabBarStyle: { backgroundColor: color.surface, borderTopColor: color.line, height: 64, paddingTop: 6, paddingBottom: 8 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '500' },
        tabBarIcon: ({ focused, color: c }) => {
          const [on, off] = icons[route.name] ?? ['ellipse', 'ellipse-outline']
          return <Ionicons name={(focused ? on : off) as any} size={22} color={c as string} />
        },
      })}
    >
      <Tabs.Screen name="overview" options={{ title: 'Overview' }} />
      <Tabs.Screen name="invoices" options={{ title: 'Invoices' }} />
      <Tabs.Screen name="transactions" options={{ title: 'Payments' }} />
      <Tabs.Screen name="acceptance" options={{ title: 'Rules' }} />
      <Tabs.Screen name="business" options={{ title: 'Business' }} />
    </Tabs>
  )
}

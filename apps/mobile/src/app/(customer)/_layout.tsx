import Ionicons from '@expo/vector-icons/Ionicons'
import { Redirect, Tabs } from 'expo-router'
import { useSession } from '@/lib/session'
import { color } from '@/ui/theme'

const icons: Record<string, [string, string]> = {
  home: ['home', 'home-outline'],
  wallet: ['wallet', 'wallet-outline'],
  spend: ['scan', 'scan-outline'],
  activity: ['time', 'time-outline'],
  settings: ['settings', 'settings-outline'],
}

export default function CustomerTabs() {
  const s = useSession()
  if (s.ready && !s.signedIn) return <Redirect href="/onboarding" />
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
      <Tabs.Screen name="home" options={{ title: 'Home' }} />
      <Tabs.Screen name="wallet" options={{ title: 'Wallet' }} />
      <Tabs.Screen name="spend" options={{ title: 'Spend' }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  )
}

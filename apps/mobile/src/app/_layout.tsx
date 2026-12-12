import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { APP_IDENTITY, EXPECTED_CLUSTER, rpcUrl } from '@/lib/config'
import { SessionProvider } from '@/lib/session'
import { color } from '@/ui/theme'

const queryClient = new QueryClient({
  defaultOptions: {
    // Controlled fetching: no aggressive polling or refetch storms across screens.
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
  },
})

const cluster = {
  id: EXPECTED_CLUSTER === 'mainnet-beta' ? ('solana:mainnet' as const) : ('solana:devnet' as const),
  url: rpcUrl(EXPECTED_CLUSTER),
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <MobileWalletProvider cluster={cluster} identity={APP_IDENTITY}>
            <SessionProvider>
              <StatusBar style="dark" />
              <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg }, animation: 'slide_from_right' }}>
                <Stack.Screen name="pay/[reference]" options={{ gestureEnabled: false }} />
                <Stack.Screen name="scan" options={{ animation: 'slide_from_bottom' }} />
              </Stack>
            </SessionProvider>
          </MobileWalletProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

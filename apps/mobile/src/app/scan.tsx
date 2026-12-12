import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera'
import { router } from 'expo-router'
import { useRef, useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { parseInvoiceQr } from '@/lib/qr'
import { Banner, Button, IconButton, Screen, Text } from '@/ui/components'
import { color, radius, space } from '@/ui/theme'

export default function Scan() {
  const [perm, request] = useCameraPermissions()
  const [rejected, setRejected] = useState<string | null>(null)
  const handled = useRef(false)

  const onScan = (r: BarcodeScanningResult) => {
    if (handled.current) return
    const ref = parseInvoiceQr(r.data)
    if (!ref) {
      setRejected('This QR code is not a Nomi invoice. Nomi only opens invoices issued by the Nomi server.')
      return
    }
    handled.current = true
    router.replace({ pathname: '/pay/[reference]', params: { reference: ref } })
  }

  if (!perm) return <Screen><Text v="body">Checking camera permission…</Text></Screen>
  if (!perm.granted) {
    return (
      <Screen footer={perm.canAskAgain ? <Button label="Allow camera" onPress={() => void request()} /> : <Button label="Open settings" onPress={() => void Linking.openSettings()} />}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <IconButton icon="close" label="Close" onPress={() => router.back()} />
        </View>
        <Text v="title">Camera access</Text>
        <Text v="body" c={color.muted}>Nomi uses the camera only to scan merchant invoice QR codes. Nothing is recorded or uploaded.</Text>
        {!perm.canAskAgain ? <Banner tone="warning" title="Permission denied" body="Enable camera access in Android settings, or enter the invoice reference manually from the Spend tab." /> : null}
      </Screen>
    )
  }
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScan} />
      <SafeAreaView style={{ flex: 1, justifyContent: 'space-between', padding: space.xl }}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: color.surface, borderRadius: radius.pill }}>
            <IconButton icon="close" label="Close scanner" onPress={() => router.back()} />
          </View>
        </View>
        <View style={{ alignSelf: 'center', width: 260, height: 260, borderRadius: radius.xl, borderWidth: 3, borderColor: '#FFFFFF' }} accessibilityLabel="QR scanning area" />
        <View style={{ gap: space.sm }}>
          {rejected ? <Banner tone="warning" title="Not a Nomi invoice" body={rejected} /> : null}
          <Text v="body" c="#FFFFFF" style={{ textAlign: 'center' }}>Point at the merchant’s Nomi QR code</Text>
        </View>
      </SafeAreaView>
    </View>
  )
}

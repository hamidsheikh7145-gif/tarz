import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.tarz.notes',
  appName: 'Tarz',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowMixedContent: true,
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#F2F5F9',
  },
}

export default config

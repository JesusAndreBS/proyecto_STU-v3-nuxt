export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  runtimeConfig: {
    public: {
      wacomLicenseKey: process.env.NUXT_PUBLIC_WACOM_LICENSE_KEY || '',
      wacomLicenseSecret: process.env.NUXT_PUBLIC_WACOM_LICENSE_SECRET || '',
      wacomCryptPass: process.env.NUXT_PUBLIC_WACOM_CRYPT_PASS || 'WacomSTU430_ClaveMaestra_2026!'
    }
  },
  vite: {
    optimizeDeps: {
      exclude: ['@wacom/signature-sdk']
    }
  }
})
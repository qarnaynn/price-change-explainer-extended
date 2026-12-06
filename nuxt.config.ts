export default defineNuxtConfig({
  compatibilityDate: "2026-11-01",
  ssr: false,
  devtools: { enabled: false },
  telemetry: false,
  css: ["~/assets/main.css"],
  app: {
    head: {
      htmlAttrs: { lang: "en" },
      title: "Supplier Price Submission",
      meta: [
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "description", content: "Supplier price submission, approval and re-costing" },
      ],
    },
  },
  nitro: {
    preset: "node-server",
    serverAssets: [{ baseName: "prompts", dir: "./prompts" }],
    externals: { inline: [] },
  },
  typescript: { strict: true, tsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } }, nodeTsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } }, sharedTsConfig: { compilerOptions: { noUncheckedIndexedAccess: false } } },
  experimental: { appManifest: false },
});

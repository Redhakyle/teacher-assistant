import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// `base: './'` keeps every asset path relative, so the same build works at
// https://<user>.github.io/<repo-name>/ , at a custom domain, and inside an APK wrapper.
export default defineConfig({
  base: './',
  plugins: [
    svelte(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,ttf,webmanifest}'],
        // Only precache the Latin + Arabic font subsets (others still load on demand if ever needed).
        globIgnores: ['**/*cyrillic*', '**/*greek*', '**/*vietnamese*'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024
      },
      manifest: {
        id: './',
        name: 'Teacher Assistant',
        short_name: 'Teacher',
        description: 'Classes, assessment and private lessons, offline first.',
        lang: 'en',
        dir: 'auto',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F6F3EC',
        theme_color: '#2F7D5B',
        categories: ['education', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      devOptions: { enabled: false }
    })
  ],
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.1.0') },
  // cssTarget: browsers that support logical CSS properties natively (2021+). With the default
  // (= target es2020) Lightning CSS rewrites margin/padding/inset-inline-* into left/right chosen by
  // :lang(ar), which ignores `direction` and breaks the "Flip list layout" switch (.flip-list).
  build: { target: 'es2020', cssTarget: ['chrome89', 'edge89', 'firefox89', 'safari15'], chunkSizeWarningLimit: 600 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] }
} as any);

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
    base: './',
    plugins: [
        react(),
        VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['icon.svg', 'apple-touch-icon.png'],
            manifest: {
                name: 'Bench Coach',
                short_name: 'Bench Coach',
                description: 'Game-day subs and playing time for youth basketball',
                theme_color: '#0b0f14',
                background_color: '#0b0f14',
                display: 'standalone',
                orientation: 'portrait',
                start_url: './',
                scope: './',
                icons: [
                    { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                    { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
                    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                ],
            },
            workbox: {
                globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
                navigateFallback: 'index.html',
                navigateFallbackDenylist: [/^\/api\//],
            },
        }),
    ],
    test: {
        environment: 'node',
        include: ['src/**/*.test.ts'],
    },
});

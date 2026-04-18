import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
	server: { port: 3000 },
	preview: { port: 3000 },
	plugins: [
		tailwindcss(),
		sveltekit(),
		VitePWA({
			registerType: 'autoUpdate',
			includeAssets: ['app-icons/favicon.ico', 'app-icons/*.png'],
			manifest: {
				name: 'Chinese Cards',
				short_name: 'Chinese Cards',
				description: 'Print Chinese flashcards',
				theme_color: '#5d4037',
				background_color: '#f5f2e8',
				display: 'standalone',
				start_url: '/',
				icons: [
					{ src: 'app-icons/icon-192.png', sizes: '192x192', type: 'image/png' },
					{ src: 'app-icons/icon-192-maskable.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
					{ src: 'app-icons/icon-512.png', sizes: '512x512', type: 'image/png' },
					{ src: 'app-icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
				]
			},
			workbox: {
				maximumFileSizeToCacheInBytes: 20 * 1024 * 1024, // 20MB for dictionary bundle
				globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
				runtimeCaching: [
					{
						urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
						handler: 'CacheFirst',
						options: { cacheName: 'google-fonts-cache', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 } }
					},
					{
						urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
						handler: 'CacheFirst',
						options: { cacheName: 'gstatic-fonts-cache', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 } }
					}
				]
			}
		})
	]
})

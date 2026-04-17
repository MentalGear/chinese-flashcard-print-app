import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
	webServer: {
		command: 'npm run preview',
		port: 4173,
		reuseExistingServer: !process.env.CI
	},
	testDir: './tests',
	snapshotDir: './tests/screenshots/goldens',
	use: {
		baseURL: 'http://localhost:4173'
	},
	projects: [
		{
			name: 'Desktop Chrome',
			use: { ...devices['Desktop Chrome'] }
		},
		{
			name: 'Mobile Chrome',
			use: { ...devices['Pixel 5'] }
		}
	]
})

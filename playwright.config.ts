import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
	webServer: {
		command: 'bun run preview',
		port: 3000,
		reuseExistingServer: !process.env.CI
	},
	testDir: './tests',
	snapshotDir: './tests/screenshots/goldens',
	use: {
		baseURL: 'http://localhost:3000'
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

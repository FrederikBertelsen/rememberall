import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against a dev backend (with a throwaway database) and the
 * Vite dev server. The app blocks desktop clients (MobileOnlyGuard), so all
 * tests use iPhone emulation.
 */
export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	timeout: 60_000,
	expect: { timeout: 15_000 },
	reporter: [['list']],
	use: {
		baseURL: 'http://localhost:5173',
		...devices['iPhone 13'],
		trace: 'retain-on-failure'
	},
	projects: [
		{
			name: 'mobile-chromium',
			use: { ...devices['iPhone 13'] }
		}
	],
	webServer: [
		{
			command:
				'dotnet run --project ../RememberAllBackend --no-launch-profile --urls http://localhost:5000',
			url: 'http://localhost:5000/api/health',
			reuseExistingServer: true,
			timeout: 180_000,
			env: {
				ASPNETCORE_ENVIRONMENT: 'Development',
				ConnectionStrings__Default: 'Data Source=/tmp/rememberall-e2e.db',
				// Short presence timeout so the "editor disappeared" case is testable
				Presence__TimeoutSeconds: '8'
			}
		},
		{
			command: 'npm run dev -- --port 5173 --strictPort',
			url: 'http://localhost:5173',
			reuseExistingServer: true,
			timeout: 60_000,
			env: {
				// Keep heartbeats below the short presence timeout used in tests
				PUBLIC_PRESENCE_HEARTBEAT_MS: '3000'
			}
		}
	]
});

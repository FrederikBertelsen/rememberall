import { devices, test, expect, type Browser } from '@playwright/test';
import { gotoApp, register, uniqueEmail } from './helpers';

const iPhone = devices['iPhone 13'];

test('theme follows the system by default', async ({ browser }) => {
	const darkContext = await browser.newContext({ ...iPhone, colorScheme: 'dark' });
	const darkPage = await darkContext.newPage();
	await gotoApp(darkPage, '/login');
	await expect(darkPage.locator('html')).toHaveAttribute('data-theme', 'dark');
	await darkContext.close();

	const lightContext = await browser.newContext({ ...iPhone, colorScheme: 'light' });
	const lightPage = await lightContext.newPage();
	await gotoApp(lightPage, '/login');
	await expect(lightPage.locator('html')).toHaveAttribute('data-theme', 'light');
	await lightContext.close();
});

test('manual override persists across reloads', async ({ browser }: { browser: Browser }) => {
	const context = await browser.newContext({ ...iPhone, colorScheme: 'dark' });
	const page = await context.newPage();

	const reloadHydrated = async () => {
		await page.reload();
		await page.waitForFunction(() => document.documentElement.hasAttribute('data-hydrated'));
	};

	await register(page, 'Theme User', uniqueEmail('theme'));
	await gotoApp(page, '/settings');

	await page.getByRole('button', { name: 'Light', exact: true }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

	// Overrides survive a reload (no flash of the system theme)
	await reloadHydrated();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

	await page.getByRole('button', { name: 'Dark', exact: true }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

	await reloadHydrated();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

	await context.close();
});

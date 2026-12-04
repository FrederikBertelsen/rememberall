import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'SecurePass123!@#';

export function uniqueEmail(prefix: string): string {
	const stamp = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
	return `${prefix}-${stamp}@e2e.test`;
}

/**
 * Navigate and wait until the Svelte app has hydrated.
 * Without this, WebKit can click buttons before their handlers are attached.
 */
export async function gotoApp(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await page.waitForFunction(() => document.documentElement.hasAttribute('data-hydrated'));
}

export async function register(page: Page, name: string, email: string): Promise<void> {
	await gotoApp(page, '/register');
	await page.getByLabel('Full Name').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.locator('#password').fill(PASSWORD);
	await page.locator('#passwordConfirm').fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign up' }).click();
	await expect(page.getByRole('heading', { name: 'Your Lists' })).toBeVisible();
}

export async function login(page: Page, email: string): Promise<void> {
	await gotoApp(page, '/login');
	await page.getByLabel('Email').fill(email);
	await page.locator('#password').fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('heading', { name: 'Your Lists' })).toBeVisible();
}

export async function logout(page: Page): Promise<void> {
	await gotoApp(page, '/settings');
	await page.getByRole('button', { name: 'Logout' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Logout' }).click();
	await expect(page.getByText('Sign in to your account')).toBeVisible();
}

export async function createList(page: Page, name: string): Promise<void> {
	await page.getByRole('button', { name: 'Create New List' }).click();
	await page.getByPlaceholder('List name').fill(name);
	await page.getByRole('button', { name: 'Create', exact: true }).click();
	await expect(page.getByRole('link', { name })).toBeVisible();
}

export async function openList(page: Page, name: string): Promise<void> {
	await page.getByRole('link', { name }).click();
	await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

export async function openSettingsModal(page: Page): Promise<void> {
	await page.getByRole('button', { name: 'List Settings' }).click();
	await expect(page.getByRole('dialog').getByText('List Settings')).toBeVisible();
}

/** Shares a list owned by `page` with the given email. Expects the settings modal to be open. */
export async function inviteToCurrentList(page: Page, email: string): Promise<void> {
	await page.getByLabel('Email Address').fill(email);
	await page.getByRole('button', { name: 'Send Invite' }).click();
}

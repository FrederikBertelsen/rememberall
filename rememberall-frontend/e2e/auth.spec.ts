import { test, expect } from '@playwright/test';
import { PASSWORD, gotoApp, login, logout, register, uniqueEmail } from './helpers';

test('register lands logged in; logout and login again', async ({ page }) => {
	const email = uniqueEmail('auth');
	await register(page, 'Auth User', email);

	// The register session must be usable without logging in again
	await gotoApp(page, '/settings');
	await expect(page.getByText(email)).toBeVisible();

	await logout(page);
	await login(page, email);
});

test('duplicate email shows the specific backend error', async ({ page }) => {
	const email = uniqueEmail('dup');
	await register(page, 'Dup One', email);
	await logout(page);

	await gotoApp(page, '/register');
	await page.getByLabel('Full Name').fill('Dup Two');
	await page.getByLabel('Email').fill(email);
	await page.locator('#password').fill(PASSWORD);
	await page.locator('#passwordConfirm').fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign up' }).click();

	await expect(page.getByText(/already exists/i)).toBeVisible();
});

test('malformed email shows the backend validation message', async ({ page }) => {
	await gotoApp(page, '/register');
	await page.getByLabel('Full Name').fill('Bad Email');
	await page.getByLabel('Email').fill('bad@nodot');
	await page.locator('#password').fill(PASSWORD);
	await page.locator('#passwordConfirm').fill(PASSWORD);
	await page.getByRole('button', { name: 'Sign up' }).click();

	await expect(page.getByText(/valid email address/i)).toBeVisible();
});

test('wrong password shows a readable error', async ({ page }) => {
	const email = uniqueEmail('wrongpw');
	await register(page, 'Wrong Pw', email);
	await logout(page);

	await gotoApp(page, '/login');
	await page.getByLabel('Email').fill(email);
	await page.locator('#password').fill('DefinitelyWrong123!');
	await page.getByRole('button', { name: 'Sign in' }).click();

	await expect(page.getByText(/authentication failed/i)).toBeVisible();
});

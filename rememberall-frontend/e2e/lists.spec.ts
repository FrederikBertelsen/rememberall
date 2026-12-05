import { test, expect } from '@playwright/test';
import { createList, openList, openSettingsModal, register, uniqueEmail } from './helpers';

test('create, rename and delete a list', async ({ page }) => {
	await register(page, 'List User', uniqueEmail('lists'));
	await createList(page, 'Groceries');

	await openList(page, 'Groceries');

	// Rename through the settings modal
	await openSettingsModal(page);
	await page.getByLabel('Rename list').fill('Groceries 2');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Groceries 2', level: 1 })).toBeVisible();
	await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

	// Delete through the settings modal
	await openSettingsModal(page);
	await page.getByRole('button', { name: 'Delete list' }).click();
	await page.getByRole('button', { name: 'Delete', exact: true }).click();

	await expect(page.getByRole('heading', { name: 'Your Lists' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Groceries 2' })).toHaveCount(0);
});

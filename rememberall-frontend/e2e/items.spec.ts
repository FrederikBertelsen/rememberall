import { test, expect } from '@playwright/test';
import { createList, openList, register, uniqueEmail } from './helpers';

test('add a 100-character item in edit mode and save it', async ({ page }) => {
	await register(page, 'Item User', uniqueEmail('items'));
	await createList(page, 'Tasks');
	await openList(page, 'Tasks');

	await page.getByRole('button', { name: 'Edit' }).click();

	// The add-item form enforces the 100 character limit
	const longText = 'x'.repeat(100);
	await page.getByRole('button', { name: 'Add Item' }).click();
	const itemInput = page.getByPlaceholder('Add a new item...');
	await expect(itemInput).toHaveAttribute('maxlength', '100');
	await itemInput.fill(longText);
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Done' }).click();

	// Pending item is shown, then committed with Save
	await expect(page.getByText(longText)).toBeVisible();
	await page.getByRole('button', { name: /^Save \(/ }).click();

	// Saved item is still visible in view mode (not in edit mode)
	await expect(page.getByText(longText)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
});

test('long press edits item text, tap toggles completion, save commits', async ({ page }) => {
	await register(page, 'Batch User', uniqueEmail('batch'));
	await createList(page, 'Batch');
	await openList(page, 'Batch');

	// Add an item first (in edit mode)
	await page.getByRole('button', { name: 'Edit' }).click();
	await page.getByRole('button', { name: 'Add Item' }).click();
	await page.getByPlaceholder('Add a new item...').fill('walk dog');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Done' }).click();
	await page.getByRole('button', { name: /^Save \(/ }).click();
	await expect(page.getByText('walk dog')).toBeVisible();

	// Enter edit mode and long-press the row to open the edit dialog
	await page.getByRole('button', { name: 'Edit' }).click();
	const row = page.locator('[role="button"]', { hasText: 'walk dog' }).first();
	await row.click({ delay: 700 });

	const dialog = page.getByRole('dialog');
	await dialog.getByRole('textbox').fill('walk the dog');
	await dialog.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText('walk the dog')).toBeVisible();

	// Tap the row to toggle completion locally, then save
	await page.locator('[role="button"]', { hasText: 'walk the dog' }).first().click();
	await expect(page.getByRole('button', { name: /^Save \(1\)/ })).toBeVisible();
	await page.getByRole('button', { name: /^Save \(/ }).click();

	// View mode: text stays visible and is rendered as completed (strikethrough)
	const viewRow = page.getByText('walk the dog');
	await expect(viewRow).toBeVisible();
	await expect(viewRow).toHaveCSS('text-decoration-line', 'line-through');
});

test('cancel discards pending items', async ({ page }) => {
	await register(page, 'Cancel User', uniqueEmail('cancel'));
	await createList(page, 'Cancel');
	await openList(page, 'Cancel');

	await page.getByRole('button', { name: 'Edit' }).click();
	await page.getByRole('button', { name: 'Add Item' }).click();
	await page.getByPlaceholder('Add a new item...').fill('temporary thing');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByText('temporary thing')).toBeVisible();

	await page.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByText('temporary thing')).toHaveCount(0);
});

test('unchecking a completed item keeps the completed section in place', async ({ page }) => {
	await register(page, 'Scroll User', uniqueEmail('scroll'));
	await createList(page, 'Scroll');
	await openList(page, 'Scroll');

	// Seed a tall list via the API (shares the browser session)
	const listId = page.url().split('/').pop();
	for (let i = 0; i < 8; i++) {
		const response = await page.request.post('/api/todoitems', {
			data: { todoListId: listId, text: `open ${i}` }
		});
		expect(response.ok()).toBeTruthy();
	}
	for (let i = 0; i < 8; i++) {
		const response = await page.request.post('/api/todoitems', {
			data: { todoListId: listId, text: `done ${i}` }
		});
		const item = await response.json();
		await page.request.patch(`/api/todoitems/${item.id}/complete`);
	}

	await page.reload();
	await page.waitForFunction(() => document.documentElement.hasAttribute('data-hydrated'));
	await page.getByRole('button', { name: 'Edit' }).click();
	await page.evaluate(() => window.scrollTo(0, 400));
	await page.waitForTimeout(250);

	const section = page.getByTestId('completed-section');
	const topBefore = await section.evaluate((el) => el.getBoundingClientRect().top);

	await page.locator('[role="button"]', { hasText: 'done 0' }).first().click();
	await page.waitForTimeout(350);

	const topAfter = await section.evaluate((el) => el.getBoundingClientRect().top);
	expect(Math.abs(topAfter - topBefore)).toBeLessThan(8);
});

test('mark for deletion and save removes the item', async ({ page }) => {
	await register(page, 'Delete User', uniqueEmail('delete'));
	await createList(page, 'Delete');
	await openList(page, 'Delete');

	// Create an item first
	await page.getByRole('button', { name: 'Edit' }).click();
	await page.getByRole('button', { name: 'Add Item' }).click();
	await page.getByPlaceholder('Add a new item...').fill('delete me');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Done' }).click();
	await page.getByRole('button', { name: /^Save \(/ }).click();
	await expect(page.getByText('delete me')).toBeVisible();

	// Long-press in edit mode and mark it for deletion
	await page.getByRole('button', { name: 'Edit' }).click();
	const row = page.locator('[role="button"]', { hasText: 'delete me' }).first();
	await row.click({ delay: 700 });
	await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();

	await expect(page.getByRole('button', { name: /^Save \(1\)/ })).toBeVisible();
	await page.getByRole('button', { name: /^Save \(/ }).click();

	await expect(page.getByText('delete me')).toHaveCount(0);
});

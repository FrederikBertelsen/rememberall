import { devices, test, expect, type Browser, type Page } from '@playwright/test';
import {
	createList,
	gotoApp,
	openList,
	openSettingsModal,
	register,
	uniqueEmail,
	inviteToCurrentList
} from './helpers';

const iPhone = devices['iPhone 13'];

// Tracing multiple browser contexts races with artifact cleanup on context.close()
test.use({ trace: 'off' });

async function newMobilePage(
	browser: Browser
): Promise<{ context: Awaited<ReturnType<Browser['newContext']>>; page: Page }> {
	const context = await browser.newContext({ ...iPhone });
	const page = await context.newPage();
	return { context, page };
}

/** Member registers first, then an owner shares a list with them. */
async function setupPresencePair(browser: Browser) {
	const owner = await newMobilePage(browser);
	const viewer = await newMobilePage(browser);
	const memberEmail = uniqueEmail('viewer');

	// The receiver must exist before the invite can be created
	await register(viewer.page, 'Viewer Bob', memberEmail);

	await register(owner.page, 'Editor Alice', uniqueEmail('editor'));
	await createList(owner.page, 'Presence List');
	await openList(owner.page, 'Presence List');
	await openSettingsModal(owner.page);
	await inviteToCurrentList(owner.page, memberEmail);
	await owner.page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

	await gotoApp(viewer.page, '/');
	await expect(viewer.page.getByText('Presence List').first()).toBeVisible();
	await viewer.page.getByRole('button', { name: 'Accept' }).click();
	await expect(viewer.page.getByRole('link', { name: 'Presence List' })).toBeVisible({
		timeout: 15000
	});
	await openList(viewer.page, 'Presence List');

	return { owner, viewer };
}

test('locked Edit opens an explainer; clears on save', async ({ browser }) => {
	const { owner, viewer } = await setupPresencePair(browser);

	await owner.page.getByRole('button', { name: 'Edit' }).click();

	// The viewer's Edit slot becomes a tappable locked button naming the editor
	const lockedButton = viewer.page.getByRole('button', { name: 'Editor Alice is editing' });
	await expect(lockedButton).toBeVisible({ timeout: 15000 });

	// Tapping it explains why editing is locked
	await lockedButton.click();
	const dialog = viewer.page.getByRole('dialog');
	await expect(dialog.getByText('Editor Alice is editing this list')).toBeVisible();
	await expect(dialog.getByText(/unlocks on its own/)).toBeVisible();
	await dialog.getByRole('button', { name: 'Got it' }).click();
	await expect(viewer.page.getByRole('dialog')).toHaveCount(0);

	// Owner makes a change and saves; the lock clears and the normal Edit returns
	await owner.page.getByRole('button', { name: 'Add Item' }).click();
	await owner.page.getByPlaceholder('Add a new item...').fill('presence test item');
	await owner.page.getByRole('button', { name: 'Add', exact: true }).click();
	await owner.page.getByRole('button', { name: 'Done' }).click();
	await owner.page.getByRole('button', { name: /^Save \(/ }).click();

	await expect(lockedButton).toHaveCount(0, { timeout: 15000 });
	await expect(viewer.page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();

	await owner.context.close();
	await viewer.context.close();
});

test('lock clears when the editor disappears', async ({ browser }) => {
	const { owner, viewer } = await setupPresencePair(browser);

	await owner.page.getByRole('button', { name: 'Edit' }).click();
	const lockedButton = viewer.page.getByRole('button', { name: 'Editor Alice is editing' });
	await expect(lockedButton).toBeVisible({ timeout: 15000 });

	// Owner vanishes (no leave call); the short server timeout (8s) must free the lock
	await owner.context.close();

	await expect(lockedButton).toHaveCount(0, { timeout: 30000 });
	await expect(viewer.page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible({
		timeout: 15000
	});

	await viewer.context.close();
});

test('access revoked while editing closes edit mode and shows why', async ({ browser }) => {
	const { owner, viewer } = await setupPresencePair(browser);

	// The member enters edit mode, starting the presence heartbeat
	await viewer.page.getByRole('button', { name: 'Edit', exact: true }).click();
	await expect(viewer.page.getByRole('button', { name: /^Save \(/ })).toBeVisible();

	// Owner removes the member's access while they are still editing
	await openSettingsModal(owner.page);
	await owner.page.getByRole('button', { name: 'Remove' }).click();
	await expect(owner.page.getByText('People with access (0)')).toBeVisible();

	// The next heartbeat is rejected: edit mode closes and the reason is surfaced
	await expect(viewer.page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible({
		timeout: 15000
	});
	await expect(viewer.page.getByText(/does not have access/)).toBeVisible();

	await owner.context.close();
	await viewer.context.close();
});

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
	await owner.page.getByRole('button', { name: 'Close', exact: true }).click();

	await gotoApp(viewer.page, '/');
	await expect(viewer.page.getByText('Presence List').first()).toBeVisible();
	await viewer.page.getByRole('button', { name: 'Accept' }).click();
	await expect(viewer.page.getByRole('link', { name: 'Presence List' })).toBeVisible({
		timeout: 15000
	});
	await openList(viewer.page, 'Presence List');

	return { owner, viewer };
}

test('banner + soft lock while someone edits, cleared on save', async ({ browser }) => {
	const { owner, viewer } = await setupPresencePair(browser);

	await owner.page.getByRole('button', { name: 'Edit' }).click();

	await expect(viewer.page.getByText('Editor Alice is editing this list')).toBeVisible({
		timeout: 15000
	});
	await expect(viewer.page.getByRole('button', { name: 'Edit' })).toBeDisabled();

	// Owner makes a change and saves; the viewer's banner clears and Edit frees up
	await owner.page.getByRole('button', { name: 'Add Item' }).click();
	await owner.page.getByPlaceholder('Add a new item...').fill('presence test item');
	await owner.page.getByRole('button', { name: 'Add', exact: true }).click();
	await owner.page.getByRole('button', { name: 'Done' }).click();
	await owner.page.getByRole('button', { name: /^Save \(/ }).click();

	await expect(viewer.page.getByText('Editor Alice is editing this list')).toHaveCount(0, {
		timeout: 15000
	});
	await expect(viewer.page.getByRole('button', { name: 'Edit' })).toBeEnabled();

	await owner.context.close();
	await viewer.context.close();
});

test('banner clears when the editor disappears', async ({ browser }) => {
	const { owner, viewer } = await setupPresencePair(browser);

	await owner.page.getByRole('button', { name: 'Edit' }).click();
	await expect(viewer.page.getByText('Editor Alice is editing this list')).toBeVisible({
		timeout: 15000
	});

	// Owner vanishes (no leave call); the short server timeout (8s) must free the lock
	await owner.context.close();

	await expect(viewer.page.getByText('Editor Alice is editing this list')).toHaveCount(0, {
		timeout: 30000
	});
	await expect(viewer.page.getByRole('button', { name: 'Edit' })).toBeEnabled({ timeout: 15000 });

	await viewer.context.close();
});

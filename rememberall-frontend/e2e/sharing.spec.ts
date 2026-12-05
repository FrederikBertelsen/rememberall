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

/** Registers a member first, then an owner who shares a list with them. */
async function setupSharedList(browser: Browser) {
	const owner = await newMobilePage(browser);
	const member = await newMobilePage(browser);

	const ownerEmail = uniqueEmail('owner');
	const memberEmail = uniqueEmail('member');

	// The receiver must exist before the invite can be created
	await register(member.page, 'Member Bob', memberEmail);

	await register(owner.page, 'Owner Alice', ownerEmail);
	await createList(owner.page, 'Shared List');
	await openList(owner.page, 'Shared List');

	await openSettingsModal(owner.page);
	await inviteToCurrentList(owner.page, memberEmail);
	await owner.page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

	// Member reloads the dashboard to see the invite, then accepts it
	await gotoApp(member.page, '/');
	await expect(member.page.getByText('Shared List').first()).toBeVisible();
	await member.page.getByRole('button', { name: 'Accept' }).click();
	await expect(member.page.getByRole('link', { name: 'Shared List' })).toBeVisible({
		timeout: 15000
	});

	return { owner, member, memberEmail, listName: 'Shared List' };
}

test('invite, see access, revoke; revoked member loses the list', async ({ browser }) => {
	const { owner, member, listName } = await setupSharedList(browser);

	// Owner is already on the list; reopening the settings refetches the access list
	await openSettingsModal(owner.page);
	await expect(owner.page.getByText('People with access (1)')).toBeVisible({ timeout: 15000 });
	await expect(owner.page.getByText('Member Bob')).toBeVisible();

	// Revoke
	await owner.page.getByRole('button', { name: 'Remove' }).click();
	await expect(owner.page.getByText('People with access (0)')).toBeVisible();

	// Member no longer sees the list on their dashboard
	await gotoApp(member.page, '/');
	await expect(member.page.getByRole('heading', { name: 'Your Lists' })).toBeVisible();
	await expect(member.page.getByRole('link', { name: listName })).toHaveCount(0);

	await owner.context.close();
	await member.context.close();
});

test('member can leave a shared list', async ({ browser }) => {
	const { owner, member, listName } = await setupSharedList(browser);

	await openList(member.page, listName);
	await openSettingsModal(member.page);
	await member.page.getByRole('button', { name: 'Leave List' }).click();
	await member.page.getByRole('button', { name: 'Leave', exact: true }).click();

	await expect(member.page.getByRole('heading', { name: 'Your Lists' })).toBeVisible();
	await expect(member.page.getByRole('link', { name: listName })).toHaveCount(0);

	await owner.context.close();
	await member.context.close();
});

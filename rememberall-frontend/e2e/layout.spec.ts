import { devices, test, expect, type Page } from '@playwright/test';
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
const widths = [320, 360, 390, 430];

/** Danish + a larger root font, like a phone with system text scaling on. */
async function phoneTextSetup(page: Page): Promise<void> {
	await page.evaluate(() => localStorage.setItem('lang', 'da'));
	await page.reload();
	await page.waitForFunction(() => document.documentElement.hasAttribute('data-hydrated'));
	await page.addStyleTag({ content: 'html { font-size: 20px; }' });
}

/** Every button in the sticky list header must sit fully inside the viewport. */
async function expectHeaderFits(page: Page): Promise<void> {
	const width = page.viewportSize()!.width;
	const buttons = page.locator('.sticky button');
	const count = await buttons.count();
	expect(count).toBeGreaterThan(0);
	for (let i = 0; i < count; i++) {
		const box = await buttons.nth(i).boundingBox();
		expect(box, `header button ${i} should be rendered`).not.toBeNull();
		expect(box!.x, `header button ${i} left edge`).toBeGreaterThanOrEqual(-0.5);
		expect(box!.x + box!.width, `header button ${i} right edge`).toBeLessThanOrEqual(width + 0.5);
	}
}

for (const width of widths) {
	test(`header fits at ${width}px with Danish and large text`, async ({ page }) => {
		await register(page, `Layout ${width}`, uniqueEmail(`layout-${width}`));
		await createList(page, 'Layout list');
		await openList(page, 'Layout list');

		await page.setViewportSize({ width, height: 720 });
		await phoneTextSetup(page);

		// View mode: Edit + gear
		await expectHeaderFits(page);

		// Edit mode: Cancel / Save / +
		await page.getByRole('button', { name: 'Rediger' }).click();
		await expect(page.getByRole('button', { name: 'Annuller' })).toBeVisible();
		await expect(page.getByRole('button', { name: /^Gem/ })).toBeVisible();
		await expectHeaderFits(page);

		// No button label may split mid-word
		const whiteSpaces = await page
			.locator('.sticky .btn')
			.evaluateAll((buttons) => buttons.map((b) => getComputedStyle(b).whiteSpace));
		expect(
			whiteSpaces.every((value) => value === 'nowrap'),
			'sticky header button labels must not wrap'
		).toBe(true);
	});
}

test('locked presence button fits at 320px with a long name', async ({ browser }) => {
	const owner = await browser.newContext({ ...iPhone, viewport: { width: 320, height: 720 } });
	const member = await browser.newContext({ ...iPhone, viewport: { width: 320, height: 720 } });
	const ownerPage = await owner.newPage();
	const memberPage = await member.newPage();
	const memberEmail = uniqueEmail('layout-member');

	try {
		await register(memberPage, 'Mette Jensen', memberEmail);
		await register(ownerPage, 'Alexandrine Bertelsen', uniqueEmail('layout-owner'));
		await createList(ownerPage, 'Presence width');
		await openList(ownerPage, 'Presence width');
		await openSettingsModal(ownerPage);
		await inviteToCurrentList(ownerPage, memberEmail);
		await ownerPage.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

		await gotoApp(memberPage, '/');
		await memberPage.getByRole('button', { name: 'Accept' }).click();
		await expect(memberPage.getByRole('link', { name: 'Presence width' })).toBeVisible({
			timeout: 15000
		});
		await openList(memberPage, 'Presence width');

		await ownerPage.getByRole('button', { name: 'Edit' }).click();

		await phoneTextSetup(memberPage);

		const locked = memberPage.getByRole('button', { name: /Alexandrine Bertelsen/ });
		await expect(locked).toBeVisible({ timeout: 15000 });

		// The visible label is the first name only; the full sentence is the aria-label
		await expect(locked).toHaveText('Alexandrine');
		await expectHeaderFits(memberPage);
	} finally {
		await owner.close();
		await member.close();
	}
});

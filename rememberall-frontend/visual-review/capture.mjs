/**
 * Visual review gallery.
 *
 * Boots its own backend (:5080, throwaway DB) and frontend (:5180), seeds demo
 * data, captures phone-emulation screenshots, and writes a gallery HTML that
 * describes what each screenshot shows and what to check.
 *
 * Usage:  npm run visual-review
 * Output: visual-review/out/index.html  (open in a browser)
 */

import { webkit, devices } from '@playwright/test';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(__dirname, '..');
const BACKEND = path.resolve(FRONTEND, '..', 'RememberAllBackend');

const APP_PORT = 5180;
const API_PORT = 5080;
const APP = `http://localhost:${APP_PORT}`;
const DB = '/tmp/rememberall-visual-review.db';

const OUT = path.join(__dirname, 'out');
const IMAGES = path.join(OUT, 'images');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iPhone = devices['iPhone 13'];

// ---------------------------------------------------------------------------
// Servers
// ---------------------------------------------------------------------------

const children = [];

function spawnServer(command, args, env) {
	const child = spawn(command, args, {
		cwd: FRONTEND,
		env: { ...process.env, ...env },
		detached: true,
		stdio: 'ignore'
	});
	children.push(child);
	return child;
}

function stopServers() {
	for (const child of children) {
		try {
			process.kill(-child.pid, 'SIGTERM');
		} catch {
			// already gone
		}
	}
	// A child that ignores SIGTERM must never keep this script hanging
	setTimeout(() => {
		for (const child of children) {
			try {
				process.kill(-child.pid, 'SIGKILL');
			} catch {
				// already gone
			}
		}
	}, 3000).unref();
}

async function waitFor(url, label) {
	for (let i = 0; i < 120; i++) {
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
			if (response.ok) return;
		} catch {
			// not up yet
		}
		await sleep(1000);
	}
	throw new Error(`${label} did not start (${url})`);
}

// ---------------------------------------------------------------------------
// API helpers (seeding)
// ---------------------------------------------------------------------------

function parseCookie(header) {
	const [pair] = header.split(';');
	const index = pair.indexOf('=');
	return { name: pair.slice(0, index), value: pair.slice(index + 1) };
}

async function api(method, apiPath, body, cookie) {
	const response = await fetch(`${APP}/api${apiPath}`, {
		method,
		headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
		body: body ? JSON.stringify(body) : undefined,
		signal: AbortSignal.timeout(10000)
	});
	return {
		status: response.status,
		text: await response.text(),
		setCookie: response.headers.get('set-cookie')
	};
}

async function seed() {
	const stamp = Date.now();
	const password = 'SecurePass123!@#';
	const ownerEmail = `review-owner-${stamp}@example.com`;
	const memberEmail = `review-member-${stamp}@example.com`;

	const ownerReg = await api('POST', '/auth/register', {
		name: 'Frederik',
		email: ownerEmail,
		password
	});
	if (!ownerReg.setCookie) throw new Error('owner registration failed');
	const ownerCookie = parseCookie(ownerReg.setCookie);
	const ownerHeader = `${ownerCookie.name}=${ownerCookie.value}`;

	const memberReg = await api('POST', '/auth/register', {
		name: 'Anne',
		email: memberEmail,
		password
	});
	if (!memberReg.setCookie) throw new Error('member registration failed');
	const memberCookie = parseCookie(memberReg.setCookie);
	const memberHeader = `${memberCookie.name}=${memberCookie.value}`;

	const errands = JSON.parse(
		(await api('POST', '/lists', { name: 'Weekend errands' }, ownerHeader)).text
	);
	await api('POST', '/lists', { name: 'Home renovation' }, ownerHeader);

	const items = [
		['Buy oat milk', false],
		['Pick up parcel from the post office', false],
		['Call mom about Sunday lunch', false],
		['Order new running shoes', false],
		['Water the plants', true],
		['Book dentist appointment', true],
		['Return library books', true],
		['Renew car insurance', true],
		['Take out the recycling', true],
		['Clean the balcony', true]
	];
	for (const [text, done] of items) {
		const item = JSON.parse(
			(await api('POST', '/todoitems', { todoListId: errands.id, text }, ownerHeader)).text
		);
		if (done) await api('PATCH', `/todoitems/${item.id}/complete`, null, ownerHeader);
	}

	// Share with the member so the access list and presence banner are populated
	await api(
		'POST',
		'/invites',
		{ inviteRecieverEmail: memberEmail, listId: errands.id },
		ownerHeader
	);
	const received = JSON.parse((await api('GET', '/invites/received', null, memberHeader)).text);
	await api('PATCH', `/invites/${received[0].id}/accept`, null, memberHeader);

	return { errands, ownerCookie, memberCookie };
}

// ---------------------------------------------------------------------------
// Screenshots
// ---------------------------------------------------------------------------

const shots = [];

async function capture(page, file, title, description, checks) {
	await page.screenshot({ path: path.join(IMAGES, `${file}.png`) });
	shots.push({ file, title, description, checks });
	console.log(`  captured ${file}`);
}

async function newPage(browser, colorScheme, cookie, { viewport, lang } = {}) {
	const context = await browser.newContext({
		...iPhone,
		colorScheme,
		...(viewport ? { viewport } : {})
	});
	if (lang) await context.addInitScript((value) => localStorage.setItem('lang', value), lang);
	if (cookie) {
		await context.addCookies([
			{ name: cookie.name, value: cookie.value, domain: 'localhost', path: '/' }
		]);
	}
	const page = await context.newPage();
	return { context, page };
}

async function openApp(page, url, fontPx) {
	await page.goto(`${APP}${url}`);
	await page.waitForFunction(() => document.documentElement.hasAttribute('data-hydrated'));
	if (fontPx) await page.addStyleTag({ content: `html { font-size: ${fontPx}px; }` });
	await sleep(600);
}

async function buildGallery(gitHash) {
	const generatedAt = new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' });

	const sections = shots
		.map(
			(shot, index) => `
	<section>
		<h2>${index + 1}. ${escapeHtml(shot.title)}</h2>
		<p class="desc">${escapeHtml(shot.description)}</p>
		<ul class="checks">
			${shot.checks.map((check) => `<li>${escapeHtml(check)}</li>`).join('\n\t\t\t')}
		</ul>
		<a href="images/${shot.file}.png" target="_blank">
			<img src="images/${shot.file}.png" alt="${escapeHtml(shot.title)}" loading="lazy" />
		</a>
	</section>`
		)
		.join('\n');

	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>RememberAll visual review — ${generatedAt}</title>
<style>
	:root { color-scheme: dark; }
	body { margin: 0; background: #09090b; color: #fafafa; font-family: Inter, system-ui, sans-serif; }
	header { padding: 28px 24px; border-bottom: 1px solid #27272a; }
	h1 { margin: 0 0 8px; font-size: 22px; }
	.meta { color: #a1a1aa; font-size: 13px; }
	main { max-width: 900px; margin: 0 auto; padding: 24px; }
	section { margin-bottom: 56px; }
	h2 { font-size: 18px; margin: 0 0 6px; }
	.desc { color: #d4d4d8; margin: 0 0 10px; line-height: 1.5; }
	.checks { margin: 0 0 14px; padding-left: 20px; color: #a1a1aa; font-size: 14px; line-height: 1.7; }
	img { width: 320px; max-width: 100%; border: 1px solid #27272a; border-radius: 12px; display: block; }
	a { text-decoration: none; }
	code { background: #18181b; padding: 2px 6px; border-radius: 4px; font-size: 13px; }
</style>
</head>
<body>
<header>
	<h1>RememberAll visual review</h1>
	<div class="meta">Generated ${generatedAt} · commit <code>${gitHash}</code> · ${shots.length} screens · iPhone 13 emulation (WebKit)</div>
</header>
<main>
	<p class="desc">Regenerate with <code>npm run visual-review</code>. Click any image to open it full size.</p>
	${sections}
</main>
</body>
</html>`;

	fs.writeFileSync(path.join(OUT, 'index.html'), html);
}

function escapeHtml(value) {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
	console.log('Starting servers...');
	fs.rmSync(OUT, { recursive: true, force: true });
	fs.mkdirSync(IMAGES, { recursive: true });
	fs.rmSync(DB, { force: true });

	spawnServer(
		'dotnet',
		['run', '--project', BACKEND, '--no-launch-profile', '--urls', `http://localhost:${API_PORT}`],
		{
			ASPNETCORE_ENVIRONMENT: 'Development',
			ConnectionStrings__Default: `Data Source=${DB}`,
			Presence__TimeoutSeconds: '8'
		}
	);
	spawnServer('npm', ['run', 'dev', '--', '--port', String(APP_PORT), '--strictPort'], {
		BACKEND_URL: `http://localhost:${API_PORT}/api`,
		PUBLIC_PRESENCE_HEARTBEAT_MS: '3000'
	});

	await waitFor(`http://localhost:${API_PORT}/api/health`, 'backend');
	await waitFor(APP, 'frontend');
	console.log('Servers up. Seeding data...');

	const { errands, ownerCookie, memberCookie } = await seed();
	const browser = await webkit.launch();

	// --- Login (dark) ---
	{
		const { context, page } = await newPage(browser, 'dark');
		await openApp(page, '/login');
		await capture(
			page,
			'01-login-dark',
			'Login — dark theme',
			'The sign-in screen in dark mode. Shown when signed out.',
			[
				'Logo, email and password fields, and the sign-in button are centered',
				'Language switcher (English/Dansk) below the form'
			]
		);
		await context.close();
	}

	// --- Owner flows (dark) ---
	{
		const { context, page } = await newPage(browser, 'dark', ownerCookie);
		await openApp(page, '/');
		await capture(
			page,
			'02-dashboard-dark',
			'Dashboard — dark theme',
			'Your Lists with the two seeded lists.',
			[
				'Each list card has a teal left border and the list name in teal',
				'"Create New List" is the primary action'
			]
		);

		await openApp(page, `/lists/${errands.id}`);
		await capture(
			page,
			'03-list-view-dark',
			'List view — dark theme',
			'View mode: read-only items, open items first, completed below the divider.',
			[
				'Edit and gear buttons top right; Back top left',
				'Completed items are grey and struck through',
				'Rows are not tappable in view mode (by design)'
			]
		);

		await page.evaluate(() => window.scrollTo(0, 500));
		await sleep(400);
		await capture(
			page,
			'04-list-scrolled-dark',
			'List scrolled — sticky header',
			'Same list scrolled down; the header stays on screen.',
			[
				'Back / Edit / gear and the list name remain visible while items scroll under them',
				'Header button order unchanged when scrolled'
			]
		);
		await page.evaluate(() => window.scrollTo(0, 0));

		await page.getByRole('button', { name: 'List Settings' }).click();
		await sleep(700);
		await capture(
			page,
			'05-settings-modal-dark',
			'List settings — owner view (dark)',
			'Gear menu: rename, invite, people with access, delete list.',
			[
				'Rename input and Save on one row (input wide, button compact)',
				'"People with access (1)" shows Anne with email and Remove',
				'Delete list at the bottom; × closes'
			]
		);
		await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

		// Edit mode showcase
		await page.getByRole('button', { name: 'Edit' }).click();
		await sleep(300);
		await page.getByRole('button', { name: 'Add Item' }).click();
		await page.getByPlaceholder('Add a new item...').fill('Milk');
		await page.getByRole('button', { name: 'Add', exact: true }).click();
		await page.getByRole('button', { name: 'Done' }).click();

		const completedRow = page.locator('[role="button"]', { hasText: 'Water the plants' }).first();
		await completedRow.click({ delay: 700 });
		await sleep(300);
		await page.getByRole('dialog').getByRole('textbox').fill('Water all the plants');
		await capture(
			page,
			'06-item-dialog-dark',
			'Edit item dialog (long-press)',
			'Opened by long-pressing an item in edit mode. Text dialog with Save and Delete/Keep.',
			['Dialog is centered and above the keyboard area', 'Character counter shows n/100']
		);
		await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();

		const deleteRow = page.locator('[role="button"]', { hasText: 'Buy oat milk' }).first();
		await deleteRow.click({ delay: 700 });
		await sleep(300);
		await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
		await sleep(300);
		await capture(
			page,
			'07-edit-mode-dark',
			'Edit mode — dark theme',
			'Pending item (green), renamed item (amber), item marked for deletion (red).',
			['Save (3) counts all pending changes', 'Cancel discards everything; nothing is saved yet']
		);
		await context.close();
	}

	// --- Presence (dark) ---
	{
		const owner = await newPage(browser, 'dark', ownerCookie);
		const viewer = await newPage(browser, 'dark', memberCookie);
		await openApp(owner.page, `/lists/${errands.id}`);
		await owner.page.getByRole('button', { name: 'Edit' }).click();

		await openApp(viewer.page, `/lists/${errands.id}`);
		await sleep(6000);
		await capture(
			viewer.page,
			'08-presence-dark',
			'Editing locked — locked button, neutral divider',
			'Frederik is editing; Anne sees a locked Edit button naming him. The header divider stays neutral — presence lives on the button.',
			[
				'The Edit slot reads "Frederik is editing" with a line-style lock icon (lucide, no emoji)',
				'No state-dependent colors in the chrome; the divider is the same in every state'
			]
		);

		// The explainer opened from the locked button
		await viewer.page.getByRole('button', { name: 'Frederik is editing' }).click();
		await sleep(500);
		await capture(
			viewer.page,
			'09-presence-explainer-dark',
			'Locked button explainer',
			'Tapping the locked button explains how editing unlocks — plain language, no actions.',
			[
				'Title names the editor; body explains save / leave / automatic 2-minute unlock',
				'Single "Got it" button closes it'
			]
		);
		await viewer.page.getByRole('button', { name: 'Got it' }).click();

		await owner.context.close();
		await viewer.context.close();
	}

	// --- Light theme ---
	{
		const { context, page } = await newPage(browser, 'light', ownerCookie);
		await openApp(page, '/');
		await capture(
			page,
			'10-dashboard-light',
			'Dashboard — light theme',
			'Same dashboard with the light palette.',
			[
				'White cards on a light grey background with visible borders',
				'Teal text and left border on cards'
			]
		);

		await openApp(page, `/lists/${errands.id}`);
		await capture(
			page,
			'11-list-view-light',
			'List view — light theme',
			'Read-only list view in light mode.',
			['Completed items grey/struck through', 'Sticky header readable against page background']
		);

		await page.getByRole('button', { name: 'List Settings' }).click();
		await sleep(700);
		await capture(
			page,
			'12-settings-modal-light',
			'List settings — light theme',
			'Owner settings modal in light mode.',
			[
				'Rename and invite rows: wide input + compact button',
				'Remove button is red with white text; no wrapping'
			]
		);
		await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();

		await page.getByRole('button', { name: 'Edit' }).click();
		await sleep(300);
		await capture(
			page,
			'13-edit-mode-light',
			'Edit mode — light theme',
			'Edit mode with the same header actions.',
			['Cancel / Save (0) / + buttons top right', 'Completed section divider is subtle']
		);
		await context.close();
	}

	// --- Appearance settings ---
	{
		const { context, page } = await newPage(browser, 'light', ownerCookie);
		await openApp(page, '/settings');
		await capture(
			page,
			'14-appearance-settings',
			'Settings — appearance and logout',
			'Theme switcher (System / Light / Dark), language, and logout.',
			[
				'Active choice is filled teal with contrasting text',
				'Logout is a normal red button at the end of the page — it no longer floats over "Install app"'
			]
		);
		await context.close();
	}

	// --- Narrow phones with Danish and large system text ---
	for (const width of [320, 360, 390, 430]) {
		const owner = await newPage(browser, 'dark', ownerCookie, {
			viewport: { width, height: 720 },
			lang: 'da'
		});
		await openApp(owner.page, `/lists/${errands.id}`, 20);
		await owner.page.getByRole('button', { name: 'Rediger' }).click();
		await sleep(400);
		await capture(
			owner.page,
			`15-edit-mode-da-${width}`,
			`Edit mode — Danish, ${width}px wide, large text`,
			`${width}px viewport with a 20px root font, the kind of text size a phone with system text scaling uses.`,
			[
				'Annuller and Gem stay on one line — no mid-word splits',
				'The + button is fully visible; nothing extends past the right edge',
				'If the row runs out of space it wraps to its own line instead of overflowing'
			]
		);

		const viewer = await newPage(browser, 'dark', memberCookie, {
			viewport: { width, height: 720 },
			lang: 'da'
		});
		await openApp(viewer.page, `/lists/${errands.id}`, 20);
		await sleep(6000);
		await capture(
			viewer.page,
			`16-presence-da-${width}`,
			`Editing locked — Danish, ${width}px wide, large text`,
			`The locked button on a ${width}px screen with large text. Visible label is the first name only; the full sentence lives in the explainer and the accessible name.`,
			[
				'The locked button shows the first name next to the lock icon',
				'Tapping it opens the explainer with the full name and unlock rules',
				'Back, the locked button and the gear all stay on screen'
			]
		);

		// One settings-modal shot at the narrowest width: input + button rows must hold
		if (width === 320) {
			await owner.page.getByRole('button', { name: 'Annuller' }).click();
			await sleep(300);
			await owner.page.getByRole('button', { name: 'Listeindstillinger' }).click();
			await sleep(700);
			await capture(
				owner.page,
				'17-settings-da-320',
				'List settings — Danish, 320px wide, large text',
				'Rename and invite rows at the narrowest width with large text. Inputs shrink; buttons keep their labels on one line.',
				[
					'Gem and Send invitation stay on one line',
					'The inputs give up width instead of pushing buttons off screen',
					'People with access and Delete list remain reachable by scrolling the modal'
				]
			);
		}

		await owner.context.close();
		await viewer.context.close();
	}

	await browser.close();

	const gitHash = execSync('git rev-parse --short HEAD', { cwd: FRONTEND }).toString().trim();
	await buildGallery(gitHash);

	console.log(`\nDone. Open: ${path.join(OUT, 'index.html')}`);
}

main()
	.catch((error) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(() => {
		stopServers();
	});

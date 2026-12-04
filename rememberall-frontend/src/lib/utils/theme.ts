/**
 * Theme preference: "system" follows the OS, light/dark override it.
 * The initial attribute is set by the inline script in app.html (no flash).
 */

export type ThemePreference = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'theme';
const DARK_THEME_COLOR = '#09090b';
const LIGHT_THEME_COLOR = '#fafafa';

function systemPrefersDark(): boolean {
	return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function getThemePreference(): ThemePreference {
	if (typeof window === 'undefined') return 'system';
	const stored = localStorage.getItem(STORAGE_KEY);
	return stored === 'light' || stored === 'dark' ? stored : 'system';
}

export function applyTheme(pref: ThemePreference = getThemePreference()): void {
	if (typeof window === 'undefined') return;

	const isDark = pref === 'dark' || (pref === 'system' && systemPrefersDark());
	document.documentElement.dataset.theme = isDark ? 'dark' : 'light';

	const meta = document.querySelector('meta[name="theme-color"]');
	if (meta) meta.setAttribute('content', isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
}

export function setThemePreference(pref: ThemePreference): void {
	localStorage.setItem(STORAGE_KEY, pref);
	applyTheme(pref);
}

// Keep following the OS while the preference is "system"
if (typeof window !== 'undefined') {
	window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
		if (getThemePreference() === 'system') applyTheme('system');
	});
}

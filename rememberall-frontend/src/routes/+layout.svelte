<script lang="ts">
	import './layout.css';
	import { authStore } from '$lib/stores/auth.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/stores';
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import Navbar from '$lib/components/common/Navbar.svelte';
	import MobileOnlyGuard from '$lib/components/common/MobileOnlyGuard.svelte';
	import { applyTheme } from '$lib/utils/theme';
	import { browser } from '$app/environment';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();

	// Marker e2e tests wait for before interacting (avoids pre-hydration clicks)
	onMount(() => {
		document.documentElement.dataset.hydrated = 'true';
		applyTheme();
	});

	// Routes that don't require authentication
	const publicRoutes = new Set(['/login', '/register']);

	let isInitialized = $state<boolean>(false);

	// Register service worker for PWA functionality (production only:
	// its cache-first strategy serves stale modules in dev)
	$effect(() => {
		if (browser && import.meta.env.PROD && 'serviceWorker' in navigator) {
			navigator.serviceWorker
				.register('/sw.js')
				.then((registration) => {
					registration.addEventListener('updatefound', () => {
						const newWorker = registration.installing;
						newWorker?.addEventListener('statechange', () => {
							if (newWorker.state === 'activated' && navigator.serviceWorker.controller) {
								window.location.reload();
							}
						});
					});
				})
				.catch((err) => {
					console.error('Service Worker registration failed:', err);
				});
		}
	});

	// Initialize auth on mount (runs once)
	$effect.pre(() => {
		if (browser && !isInitialized) {
			initializeAuth();
		}
	});

	async function initializeAuth(): Promise<void> {
		try {
			await authStore.checkAuth();
		} catch {
			// Error handled in store
		} finally {
			isInitialized = true;
		}
	}

	// Handle redirects based on auth state
	$effect(() => {
		if (!isInitialized) return;

		const currentPath = $page.url.pathname;
		const isPublicRoute = publicRoutes.has(currentPath);
		const isAuthenticated = authStore.isAuthenticated;

		// Redirect to login if accessing protected route without auth
		if (!isPublicRoute && !isAuthenticated) {
			goto(resolve('/login'));
		}

		// Redirect to dashboard if accessing login/register while authenticated
		if (isPublicRoute && isAuthenticated) {
			goto(resolve('/'));
		}
	});
</script>

<MobileOnlyGuard>
	<div class="min-h-screen">
		{#if authStore.isAuthenticated}
			<Navbar isAuthenticated={authStore.isAuthenticated} />
		{/if}

		<main>
			{@render children()}
		</main>
	</div>
</MobileOnlyGuard>

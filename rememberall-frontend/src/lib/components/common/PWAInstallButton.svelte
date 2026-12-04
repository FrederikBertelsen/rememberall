<script lang="ts">
	import { onMount } from 'svelte';
	import { languageTag, tSync } from '$lib/i18n/index';
	import { Smartphone, Hourglass, SquareCheckBig } from 'lucide-svelte';

	interface Props {
		text?: string;
		hideWhenInstalled?: boolean;
		hideWhenUnavailable?: boolean;
	}

	const {
		text = 'buttons.installApp',
		hideWhenInstalled = true,
		hideWhenUnavailable = false
	}: Props = $props();

	interface BeforeInstallPromptEvent extends Event {
		prompt: () => Promise<void>;
		userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
	}

	type PWAWindow = Window & {
		deferredPrompt?: BeforeInstallPromptEvent | null;
		isPWAInstallAvailable?: boolean;
	};

	let deferredPrompt = $state<BeforeInstallPromptEvent | null>(null);
	let showInstallButton = $state(true);
	let isInstalling = $state(false);
	let isAlreadyInstalled = $state(false);
	let isPWASupported = $state(false);
	let lang = $derived($languageTag);

	onMount(() => {
		// Check if already installed
		if (window.matchMedia('(display-mode: standalone)').matches) {
			isAlreadyInstalled = true;
			if (hideWhenInstalled) {
				showInstallButton = false;
				return;
			}
		}

		// Use the global deferred prompt captured in app.html
		const pwaWindow = window as PWAWindow;
		if (pwaWindow.deferredPrompt) {
			deferredPrompt = pwaWindow.deferredPrompt;
			isPWASupported = !!pwaWindow.isPWAInstallAvailable;
		} else if (hideWhenUnavailable) {
			// Hide button if installation not available and hideWhenUnavailable is true
			showInstallButton = false;
			return;
		}

		// Listen for app installed event
		window.addEventListener('appinstalled', () => {
			isAlreadyInstalled = true;
			if (hideWhenInstalled) {
				showInstallButton = false;
			}
			deferredPrompt = null;
		});

		return () => {
			// Cleanup if needed
		};
	});

	async function handleInstallClick() {
		if (!deferredPrompt) {
			console.warn('PWA install not available - beforeinstallprompt not triggered');
			return;
		}

		isInstalling = true;

		try {
			// Show the install prompt
			deferredPrompt.prompt();

			// Wait for the user to respond to the prompt
			const { outcome } = await deferredPrompt.userChoice;

			if (outcome === 'accepted') {
				isAlreadyInstalled = true;
				if (hideWhenInstalled) {
					showInstallButton = false;
				}
			}
		} catch (error) {
			console.error('Error during installation:', error);
		} finally {
			isInstalling = false;
			deferredPrompt = null;
		}
	}

	const isDisabled = $derived(isInstalling || isAlreadyInstalled || !isPWASupported);
</script>

{#if showInstallButton}
	<button
		onclick={handleInstallClick}
		disabled={isDisabled}
		class="btn flex items-center justify-center gap-2"
		class:btn-primary={!isDisabled}
		class:btn-secondary={isDisabled}
	>
		{#if isAlreadyInstalled && !hideWhenInstalled}
			<SquareCheckBig size={20} style="color: var(--color-text-primary);" />
			<span>{tSync(lang, 'buttons.appInstalled')}</span>
		{:else if isInstalling}
			<Hourglass size={20} style="color: var(--color-text-primary);" />
			<span>{tSync(lang, 'buttons.installing')}</span>
		{:else if !isPWASupported}
			<Smartphone size={20} style="color: var(--color-text-primary);" />
			<span>{tSync(lang, 'buttons.installUnavailable')}</span>
		{:else}
			<Smartphone size={20} style="color: var(--color-text-primary);" />
			<span>{tSync(lang, text)}</span>
		{/if}
	</button>
{/if}

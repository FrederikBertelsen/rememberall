<script lang="ts">
	import { createViewportState, calculateModalPosition } from '$lib/utils/viewport.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		show?: boolean;
		onclose?: () => void;
		/** Approximate content height in px, used to keep the modal above the keyboard */
		height?: number;
		maxWidth?: string;
		children: Snippet;
	}

	let {
		show = $bindable(false),
		onclose,
		height = 320,
		maxWidth = 'max-w-sm',
		children
	}: Props = $props();

	let viewportState = createViewportState();
	let topPercent = $derived(calculateModalPosition(viewportState, height).topPercent);

	function close(): void {
		show = false;
		onclose?.();
	}
</script>

{#if show}
	<!-- Modal Overlay -->
	<div
		style="background-color: var(--color-overlay-dark);"
		class="fixed inset-0 z-40"
		role="button"
		tabindex="0"
		onclick={close}
		onkeydown={(e) => {
			if (e.key === 'Escape') close();
		}}
		aria-label="Close modal"
	></div>

	<!-- Modal Content - positioned to avoid keyboard -->
	<div
		class="pointer-events-none fixed right-0 left-0 z-50 flex justify-center px-4"
		style="top: {topPercent}%"
	>
		<div
			class="pointer-events-auto max-h-[70vh] w-full overflow-y-auto rounded-lg border p-4 {maxWidth}"
			style="background-color: var(--color-bg-secondary); border-color: var(--color-border);"
			role="dialog"
			aria-modal="true"
			tabindex="-1"
			onkeydown={(e) => {
				if (e.key === 'Escape') close();
			}}
		>
			{@render children()}
		</div>
	</div>
{/if}

<script lang="ts">
	import type { DisplayTodoItem } from '$lib/api/types';

	interface Props {
		item: DisplayTodoItem;
		/** Which section the row is rendered in — affects highlight rules */
		section: 'uncompleted' | 'completed';
		ontoggle: (itemId: string) => void;
		onlongpress: (itemId: string) => void;
	}

	let { item, section, ontoggle, onlongpress }: Props = $props();

	const LONG_PRESS_MS = 500;
	const MOVE_THRESHOLD = 10; // px - movement beyond this cancels the long press

	let timer: ReturnType<typeof setTimeout> | null = null;
	let startPos: { x: number; y: number } | null = null;
	let longPressFired = false;

	function pressPosition(event: MouseEvent | TouchEvent): { x: number; y: number } | null {
		if ('touches' in event) {
			const touch = event.touches[0] ?? event.changedTouches[0];
			return touch ? { x: touch.clientX, y: touch.clientY } : null;
		}
		return { x: event.clientX, y: event.clientY };
	}

	function startPress(event: MouseEvent | TouchEvent): void {
		longPressFired = false;
		startPos = pressPosition(event);
		timer = setTimeout(() => {
			longPressFired = true;
			onlongpress(item.id);
		}, LONG_PRESS_MS);
	}

	function movePress(event: MouseEvent | TouchEvent): void {
		if (!timer || !startPos) return;
		const position = pressPosition(event);
		if (!position) return;
		if (
			Math.abs(position.x - startPos.x) > MOVE_THRESHOLD ||
			Math.abs(position.y - startPos.y) > MOVE_THRESHOLD
		) {
			endPress();
		}
	}

	function endPress(): void {
		if (timer) {
			clearTimeout(timer);
			timer = null;
		}
		startPos = null;
	}

	function handleClick(): void {
		// A long press opens the edit dialog; releasing it must not toggle the item
		if (!longPressFired) ontoggle(item.id);
	}

	$effect(() => () => endPress());

	let completed = $derived(
		item.localIsCompleted !== undefined ? item.localIsCompleted : item.isCompleted
	);
	let marked = $derived(item.localMarkedForDeletion === true);
	let edited = $derived(item.localNewText !== undefined);

	let rowBackground = $derived(
		marked
			? 'var(--color-danger-light)'
			: edited
				? 'var(--color-warning-light)'
				: section === 'uncompleted' &&
					  item.localIsCompleted !== undefined &&
					  item.localIsCompleted !== item.isCompleted
					? 'var(--color-accent-light)'
					: 'transparent'
	);

	let textColor = $derived(
		marked
			? 'var(--color-danger)'
			: completed
				? 'var(--color-text-muted)'
				: 'var(--color-text-primary)'
	);
</script>

<div
	role="button"
	tabindex="0"
	class="flex min-h-14 cursor-pointer items-center gap-3 border-b px-3 py-2 select-none"
	style="border-color: var(--color-border); background-color: {rowBackground}; -webkit-touch-callout: none;"
	onclick={handleClick}
	onmousedown={startPress}
	onmousemove={movePress}
	onmouseup={endPress}
	onmouseleave={endPress}
	ontouchstart={startPress}
	ontouchmove={movePress}
	ontouchend={endPress}
	ontouchcancel={endPress}
	oncontextmenu={(e) => e.preventDefault()}
	onkeydown={(e) => {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			ontoggle(item.id);
		}
	}}
>
	<div class="flex-1">
		{#if edited}
			<!-- Show old and new text when edited -->
			<div class="text-lg">
				<div class="line-through opacity-60" style="color: var(--color-text-muted);">
					{item.text}
				</div>
				<div style="color: {textColor}; text-decoration: {completed ? 'line-through' : 'none'};">
					{item.localNewText}
				</div>
			</div>
		{:else}
			<!-- Show current text -->
			<span
				class="text-lg"
				style="color: {textColor}; text-decoration: {marked || completed
					? 'line-through'
					: 'none'};"
			>
				{item.text}
			</span>
		{/if}
	</div>
	<button
		type="button"
		onclick={(e) => {
			e.stopPropagation();
			ontoggle(item.id);
		}}
		class="flex h-8 w-8 shrink-0 items-center justify-center rounded border-2"
		style="border-color: var(--color-accent); background-color: {completed
			? 'var(--color-accent)'
			: 'transparent'};"
		disabled={marked}
	>
		{#if completed}
			<svg
				class="h-5 w-5"
				fill="none"
				stroke="currentColor"
				viewBox="0 0 24 24"
				style="color: var(--color-accent-contrast);"
			>
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
			</svg>
		{/if}
	</button>
</div>

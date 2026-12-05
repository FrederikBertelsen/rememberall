<script lang="ts">
	import ItemForm from './ItemForm.svelte';
	import Modal from '$lib/components/common/Modal.svelte';
	import { languageTag, tSync } from '$lib/i18n/index';

	interface Props {
		show?: boolean;
		listId: string;
		isLoading?: boolean;
		onAdd?: (text: string) => void;
	}

	let { show = $bindable(false), listId, isLoading = false, onAdd }: Props = $props();

	// ItemForm exposes addCurrentText() imperatively
	let itemFormRef = $state<{ addCurrentText: () => Promise<void> } | null>(null);

	function closeModal(): void {
		show = false;
	}

	async function handleDone(): Promise<void> {
		await itemFormRef?.addCurrentText();
		closeModal();
	}
</script>

<Modal bind:show height={300} maxWidth="max-w-sm">
	<div class="space-y-4">
		<div class="flex items-center justify-between">
			<h2 class="text-xl font-semibold" style="color: var(--color-text-primary);">
				{tSync($languageTag, 'modals.addItem')}
			</h2>
			<button
				type="button"
				onclick={closeModal}
				class="text-2xl leading-none font-bold"
				style="color: var(--color-text-secondary);"
				aria-label={tSync($languageTag, 'modals.close')}
			>
				×
			</button>
		</div>

		<ItemForm bind:this={itemFormRef} {listId} {isLoading} autoFocus={show} {onAdd} />

		<button
			type="button"
			onclick={handleDone}
			disabled={isLoading}
			class="btn btn-secondary w-full"
		>
			{tSync($languageTag, 'modals.done')}
		</button>
	</div>
</Modal>

<script lang="ts">
	import Modal from '$lib/components/common/Modal.svelte';
	import AccessRow from './AccessRow.svelte';
	import { listsStore } from '$lib/stores/lists.svelte';
	import { invitesStore } from '$lib/stores/invites.svelte';
	import { accessStore } from '$lib/stores/access.svelte';
	import { languageTag, tSync } from '$lib/i18n/index';
	import type { TodoListDto, ListAccessDto } from '$lib/api/types';

	interface Props {
		show?: boolean;
		list: TodoListDto;
		access?: ListAccessDto[];
		isOwner: boolean;
		/** Called after the list was deleted (navigate away) */
		ondeleted: () => Promise<void>;
		/** Called after the member left the list (navigate away) */
		onleft: () => Promise<void>;
	}

	let { show = $bindable(false), list, access = [], isOwner, ondeleted, onleft }: Props = $props();

	let lang = $derived($languageTag);

	// Refresh the access list every time the modal opens
	$effect(() => {
		if (show) {
			accessStore.fetchListAccess(list.id).catch(() => {
				// Error already handled in store
			});
		}
	});

	// Rename: draft while typing, otherwise the current list name
	let renameDraft = $state<string | null>(null);
	let renameValue = $derived(renameDraft ?? list.name);
	let renameError = $state<string | null>(null);
	let isRenaming = $state(false);

	async function handleRename(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		const name = renameValue.trim();
		if (!name || name === list.name) return;

		isRenaming = true;
		renameError = null;
		try {
			await listsStore.updateList({ id: list.id, name });
			renameDraft = null;
		} catch (err) {
			renameError = err instanceof Error ? err.message : tSync(lang, 'form.createListFailed');
		} finally {
			isRenaming = false;
		}
	}

	// Invite
	let email = $state('');
	let inviteError = $state<string | null>(null);

	async function handleInvite(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		const trimmed = email.trim();
		if (!trimmed || !trimmed.includes('@')) {
			inviteError = tSync(lang, 'form.validEmailRequired');
			return;
		}

		inviteError = null;
		try {
			await invitesStore.sendInvite({ inviteRecieverEmail: trimmed, listId: list.id });
			email = '';
		} catch (err) {
			inviteError = err instanceof Error ? err.message : tSync(lang, 'form.sendInviteFailed');
		}
	}

	async function handleRevoke(accessId: string): Promise<void> {
		await accessStore.revokeAccess(accessId, list.id);
	}

	// Destructive actions (owner: delete, member: leave) behind a confirm step
	let confirmAction = $state<'delete' | 'leave' | null>(null);
	let actionError = $state<string | null>(null);

	async function handleDelete(): Promise<void> {
		actionError = null;
		try {
			await listsStore.deleteList(list.id);
			await ondeleted();
		} catch (err) {
			actionError = err instanceof Error ? err.message : tSync(lang, 'form.deleteListFailed');
		}
	}

	async function handleLeave(): Promise<void> {
		actionError = null;
		try {
			await accessStore.leaveList(list.id);
			await onleft();
		} catch (err) {
			actionError = err instanceof Error ? err.message : tSync(lang, 'form.leaveListFailed');
		}
	}

	function close(): void {
		show = false;
		confirmAction = null;
		actionError = null;
		inviteError = null;
		renameError = null;
		renameDraft = null;
		email = '';
	}
</script>

<Modal bind:show onclose={close} height={420} maxWidth="max-w-sm">
	<div class="mb-4 flex items-center justify-between">
		<h2 class="text-xl font-semibold" style="color: var(--color-text-primary);">
			{tSync(lang, 'pages.listDetail.listSettings')}
		</h2>
		<button
			type="button"
			onclick={close}
			class="text-2xl leading-none font-bold"
			style="color: var(--color-text-secondary);"
			aria-label={tSync(lang, 'pages.listDetail.close')}
			title={tSync(lang, 'pages.listDetail.close')}
		>
			×
		</button>
	</div>

	{#if isOwner}
		<!-- Rename -->
		<form onsubmit={handleRename} class="mb-6 space-y-2">
			<label class="form-label" for="rename-list"
				>{tSync(lang, 'pages.listDetail.renameList')}</label
			>
			<div class="flex gap-2">
				<input
					id="rename-list"
					type="text"
					value={renameValue}
					oninput={(e) => (renameDraft = e.currentTarget.value)}
					maxlength="40"
					class="form-input"
					disabled={isRenaming}
				/>
				<button
					type="submit"
					class="btn btn-primary shrink-0 px-4"
					style="width: auto;"
					disabled={isRenaming || !renameValue.trim() || renameValue.trim() === list.name}
				>
					{tSync(lang, 'pages.listDetail.save')}
				</button>
			</div>
			{#if renameError}
				<p class="text-sm" style="color: var(--color-danger);">{renameError}</p>
			{/if}
		</form>

		<!-- Share -->
		<form onsubmit={handleInvite} class="mb-6 space-y-2">
			<label class="form-label" for="invite-email"
				>{tSync(lang, 'pages.listDetail.emailAddress')}</label
			>
			<div class="flex gap-2">
				<input
					id="invite-email"
					type="email"
					bind:value={email}
					placeholder={tSync(lang, 'placeholders.userEmail')}
					class="form-input"
					disabled={invitesStore.isLoading}
				/>
				<button
					type="submit"
					class="btn btn-primary shrink-0 px-4"
					style="width: auto;"
					disabled={invitesStore.isLoading}
				>
					{invitesStore.isLoading
						? tSync(lang, 'buttons.sending')
						: tSync(lang, 'buttons.sendInvite')}
				</button>
			</div>
			<p class="form-hint">{tSync(lang, 'pages.listDetail.inviteHint')}</p>
			{#if inviteError}
				<p class="text-sm" style="color: var(--color-danger);">{inviteError}</p>
			{/if}
		</form>

		<!-- People with access -->
		<div class="mb-6">
			<p class="mb-2 font-semibold" style="color: var(--color-text-primary);">
				{tSync(lang, 'pages.listDetail.peopleWithAccess')} ({access.length})
			</p>
			{#if access.length === 0}
				<p class="text-sm" style="color: var(--color-text-secondary);">
					{tSync(lang, 'pages.listDetail.notSharedYet')}
				</p>
			{:else}
				<div class="space-y-2">
					{#each access as item (item.id)}
						<AccessRow access={item} isLoading={accessStore.isLoading} onRevoke={handleRevoke} />
					{/each}
				</div>
			{/if}
		</div>

		<!-- Delete list -->
		<div style="border-top: 1px solid var(--color-border);" class="pt-4">
			{#if confirmAction === 'delete'}
				<p class="mb-2 text-sm" style="color: var(--color-text-primary);">
					{tSync(lang, 'pages.listDetail.deleteConfirmMessage')}
				</p>
				<div class="flex gap-2">
					<button
						onclick={() => (confirmAction = null)}
						class="btn btn-secondary flex-1 py-2 text-sm"
						disabled={listsStore.isLoading}
					>
						{tSync(lang, 'modals.cancel')}
					</button>
					<button
						onclick={handleDelete}
						class="btn flex-1 py-2 text-sm"
						style="background-color: var(--color-danger); color: var(--color-danger-contrast);"
						disabled={listsStore.isLoading}
					>
						{tSync(lang, 'modals.delete')}
					</button>
				</div>
			{:else}
				<button
					onclick={() => (confirmAction = 'delete')}
					class="btn w-full py-2 text-sm"
					style="background-color: var(--color-danger); color: var(--color-danger-contrast);"
					disabled={listsStore.isLoading}
				>
					{tSync(lang, 'pages.listDetail.deleteList')}
				</button>
			{/if}
		</div>
	{:else}
		<!-- Leave list -->
		<div>
			{#if confirmAction === 'leave'}
				<p class="mb-2 text-sm" style="color: var(--color-text-primary);">
					{tSync(lang, 'pages.listDetail.leaveConfirmMessage')}
				</p>
				<div class="flex gap-2">
					<button
						onclick={() => (confirmAction = null)}
						class="btn btn-secondary flex-1 py-2 text-sm"
						disabled={accessStore.isLoading}
					>
						{tSync(lang, 'modals.cancel')}
					</button>
					<button
						onclick={handleLeave}
						class="btn flex-1 py-2 text-sm"
						style="background-color: var(--color-danger); color: var(--color-danger-contrast);"
						disabled={accessStore.isLoading}
					>
						{tSync(lang, 'pages.listDetail.leave')}
					</button>
				</div>
			{:else}
				<button
					onclick={() => (confirmAction = 'leave')}
					class="btn w-full py-2 text-sm"
					style="background-color: var(--color-danger); color: var(--color-danger-contrast);"
					disabled={accessStore.isLoading}
				>
					{tSync(lang, 'pages.listDetail.leaveList')}
				</button>
			{/if}
		</div>
	{/if}

	{#if actionError}
		<p class="mt-3 text-sm" style="color: var(--color-danger);">{actionError}</p>
	{/if}
</Modal>

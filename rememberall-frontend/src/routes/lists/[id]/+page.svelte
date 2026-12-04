<script lang="ts">
	import { browser } from '$app/environment';
	import { page } from '$app/stores';
	import { env } from '$env/dynamic/public';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { tick } from 'svelte';
	import { ArrowLeft, Lock, Plus, Settings, Trash2 } from 'lucide-svelte';
	import { authStore } from '$lib/stores/auth.svelte';
	import { listsStore } from '$lib/stores/lists.svelte';
	import { itemsStore } from '$lib/stores/items.svelte';
	import { accessStore } from '$lib/stores/access.svelte';
	import { languageTag, tSync } from '$lib/i18n/index';
	import * as presenceService from '$lib/api/services/presence';
	import ItemRow from '$lib/components/items/ItemRow.svelte';
	import EditableItemRow from '$lib/components/items/EditableItemRow.svelte';
	import ItemFormModal from '$lib/components/items/ItemFormModal.svelte';
	import ListSettingsModal from '$lib/components/lists/ListSettingsModal.svelte';
	import Modal from '$lib/components/common/Modal.svelte';
	import type {
		CreateBatchTodoItemDto,
		UpdateBatchTodoItemDto,
		DisplayTodoItem,
		EditingUserDto
	} from '$lib/api/types';

	const listId = $page.params.id ?? '';
	let list = $derived(listId ? listsStore.getListById(listId) : null);
	let items = $derived(listId ? itemsStore.getItemsForList(listId) : []);
	let access = $derived(listId ? accessStore.getAccessForList(listId) : []);
	let isOwner = $derived(list ? list.ownerId === authStore.currentUser?.id : false);
	let showItemForm = $state(false);
	let showSettings = $state(false);
	let showEditDeleteItem = $state(false);
	let showPresenceExplainer = $state(false);
	let itemToEdit = $state<string | null>(null);
	let editText = $state<string>('');

	// Edit mode state
	let isEditMode = $state(false);
	let isSaving = $state(false);

	// Pending new items (added in edit mode, committed on save)
	interface PendingNewItem {
		localId: string;
		text: string;
	}
	let pendingNewItems = $state<PendingNewItem[]>([]);

	// Who else is editing this list (presence)
	let editors = $state<EditingUserDto[]>([]);
	let otherEditors = $derived(editors.filter((e) => e.userId !== authStore.currentUser?.id));
	let editingByOthers = $derived(otherEditors.length > 0);
	let editingBanner = $derived(
		otherEditors.length === 1
			? tSync($languageTag, 'pages.listDetail.editingBy', { name: otherEditors[0].userName })
			: tSync($languageTag, 'pages.listDetail.editingByMultiple', {
					names: otherEditors.map((e) => e.userName).join(', ')
				})
	);
	let lockedLabel = $derived(
		otherEditors.length === 1
			? tSync($languageTag, 'pages.listDetail.lockedBy', { name: otherEditors[0].userName })
			: tSync($languageTag, 'pages.listDetail.lockedByMultiple', {
					names: otherEditors.map((e) => e.userName).join(', ')
				})
	);

	// The explainer is only meaningful while editing is actually locked
	$effect(() => {
		if (!editingByOthers) showPresenceExplainer = false;
	});

	// Track completed section position for scroll anchoring
	let completedSectionRef = $state<HTMLDivElement | null>(null);

	// Enhanced local state for edit mode
	interface LocalItemState {
		isCompleted?: boolean; // undefined means no change
		markedForDeletion?: boolean;
		newText?: string; // undefined means no text change
	}
	let localItems = $state<Record<string, LocalItemState>>({});

	// Computed: which items have any changes
	let changedItems = $derived.by(() => {
		const changes: string[] = [];
		for (const [itemId, localState] of Object.entries(localItems)) {
			const item = items.find((i) => i.id === itemId);
			if (!item) continue;

			const hasCompletionChange =
				localState.isCompleted !== undefined && item.isCompleted !== localState.isCompleted;
			const hasTextChange = localState.newText !== undefined && item.text !== localState.newText;
			const hasDeletionMark = localState.markedForDeletion === true;

			if (hasCompletionChange || hasTextChange || hasDeletionMark) {
				changes.push(itemId);
			}
		}
		return changes;
	});

	// Computed: items with local edits applied for display
	let displayItems = $derived.by((): DisplayTodoItem[] => {
		return items.map((item) => {
			if (!isEditMode) return item;

			const localState = localItems[item.id];
			if (!localState) {
				return { ...item, localIsCompleted: item.isCompleted };
			}

			return {
				...item,
				localIsCompleted:
					localState.isCompleted !== undefined ? localState.isCompleted : item.isCompleted,
				localNewText: localState.newText,
				localMarkedForDeletion: localState.markedForDeletion || false
			};
		});
	});

	// Separate and sort items
	// In edit mode, items that are locally uncompleted appear in BOTH sections for better UX
	let completedItems = $derived(
		displayItems.filter((i) => i.isCompleted).sort((a, b) => b.completionCount - a.completionCount)
	);
	let uncompletedItems = $derived.by(() => {
		const filtered = displayItems.filter((i) => {
			if (!isEditMode) return !i.isCompleted;
			// In edit mode: show originally uncompleted OR completed items that are now locally uncompleted
			return !i.isCompleted || (i.isCompleted && i.localIsCompleted === false);
		});

		if (!isEditMode) {
			// In view mode: sort by updatedAt (oldest first)
			return filtered.sort(
				(a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
			);
		}

		// In edit mode: originally uncompleted items first (sorted by updatedAt), then newly unchecked items at bottom
		const originallyUncompleted = filtered
			.filter((i) => !i.isCompleted)
			.sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
		const newlyUnchecked = filtered
			.filter((i) => i.isCompleted && i.localIsCompleted === false)
			.sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());

		return [...originallyUncompleted, ...newlyUnchecked];
	});

	// ---------------------------------------------------------------------------
	// Presence (edit-mode indicator + soft lock)
	// ---------------------------------------------------------------------------

	let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

	// Heartbeat cadence; must stay below the server's Presence__TimeoutSeconds.
	// Configurable so e2e can run with a short presence timeout.
	const HEARTBEAT_INTERVAL_MS = Number(env.PUBLIC_PRESENCE_HEARTBEAT_MS) || 30000;

	function stopHeartbeat(): void {
		if (heartbeatTimer) {
			clearInterval(heartbeatTimer);
			heartbeatTimer = null;
		}
	}

	function startHeartbeat(): void {
		stopHeartbeat();
		heartbeatTimer = setInterval(async () => {
			try {
				editors = await presenceService.enterEditing(listId);
			} catch {
				// Keep the last known state; the next tick retries
			}
		}, HEARTBEAT_INTERVAL_MS);
	}

	async function refreshEditors(): Promise<void> {
		try {
			editors = await presenceService.getActiveEditors(listId);
		} catch {
			// Background polling - ignore transient errors
		}
	}

	async function enterEditMode(): Promise<void> {
		if (editingByOthers) return;

		// Initialize local state for all current items (only completion state)
		localItems = items.reduce(
			(acc, item) => {
				acc[item.id] = { isCompleted: item.isCompleted };
				return acc;
			},
			{} as Record<string, LocalItemState>
		);

		isEditMode = true;

		try {
			editors = await presenceService.enterEditing(listId);
		} catch {
			// Presence is non-fatal; editing still works
		}
		startHeartbeat();
	}

	function exitEditMode(): void {
		stopHeartbeat();
		if (listId) {
			presenceService.leaveEditing(listId).catch(() => {});
		}

		isEditMode = false;
		localItems = {};
		pendingNewItems = [];
		completedSectionRef = null;
	}

	async function handleToggleInEditMode(itemId: string): Promise<void> {
		const originalItem = items.find((i) => i.id === itemId);
		if (!originalItem) return;

		// Keep the completed section visually in place when an item moves between sections
		const beforeTop =
			originalItem.isCompleted && completedSectionRef
				? completedSectionRef.getBoundingClientRect().top
				: null;

		// Update only completion state, preserve other local changes
		const current = localItems[itemId] || {};
		localItems[itemId] = {
			...current,
			isCompleted:
				current.isCompleted !== undefined ? !current.isCompleted : !originalItem.isCompleted
		};

		if (beforeTop !== null) {
			await tick();
			requestAnimationFrame(() => {
				if (!completedSectionRef) return;
				const delta = completedSectionRef.getBoundingClientRect().top - beforeTop;
				if (Math.abs(delta) > 0.5) {
					window.scrollBy({ top: delta, behavior: 'instant' });
				}
			});
		}
	}

	async function handleSaveChanges(): Promise<void> {
		if (changedItems.length === 0 && pendingNewItems.length === 0) {
			exitEditMode();
			return;
		}

		isSaving = true;

		try {
			// Prepare batch update data
			const creates: CreateBatchTodoItemDto[] = [];
			const updates: UpdateBatchTodoItemDto[] = [];
			const completes: string[] = [];
			const incompletes: string[] = [];
			const deletes: string[] = [];

			// Add pending new items to creates
			for (const pending of pendingNewItems) {
				creates.push({ text: pending.text });
			}

			// Process changed items
			for (const itemId of changedItems) {
				const localState = localItems[itemId];
				const originalItem = items.find((i) => i.id === itemId);
				if (!originalItem || !localState) continue;

				// Handle deletions
				if (localState.markedForDeletion) {
					deletes.push(itemId);
					continue; // Skip other operations for deleted items
				}

				// Handle text edits
				if (localState.newText !== undefined && localState.newText !== originalItem.text) {
					updates.push({ id: itemId, text: localState.newText });
				}

				// Handle completion changes
				if (
					localState.isCompleted !== undefined &&
					localState.isCompleted !== originalItem.isCompleted
				) {
					if (localState.isCompleted) {
						completes.push(itemId);
					} else {
						incompletes.push(itemId);
					}
				}
			}

			// Send batch update if there are any changes
			if (
				creates.length > 0 ||
				updates.length > 0 ||
				completes.length > 0 ||
				incompletes.length > 0 ||
				deletes.length > 0
			) {
				await itemsStore.batchUpdateItems({
					todoListId: listId,
					creates: creates.length > 0 ? creates : undefined,
					updates: updates.length > 0 ? updates : undefined,
					completes: completes.length > 0 ? completes : undefined,
					incompletes: incompletes.length > 0 ? incompletes : undefined,
					deletes: deletes.length > 0 ? deletes : undefined
				});
			}

			// Exit edit mode on success
			exitEditMode();
		} catch {
			// Error already handled in store; stay in edit mode so nothing is lost
		} finally {
			isSaving = false;
		}
	}

	function handleCancelChanges(): void {
		exitEditMode();
	}

	function handleAddItemInEditMode(text: string): void {
		const trimmed = text.trim().toLowerCase();
		if (!trimmed) return;

		// If it matches a completed item, toggle it locally (reuse)
		const matchingCompleted = items.find((i) => i.isCompleted && i.text.toLowerCase() === trimmed);
		if (matchingCompleted) {
			handleToggleInEditMode(matchingCompleted.id);
			return;
		}

		// If it's already on the list as an uncompleted item, skip
		const existingUncompleted = items.find(
			(i) => !i.isCompleted && i.text.toLowerCase() === trimmed
		);
		if (existingUncompleted) return;

		// If already pending, skip
		if (pendingNewItems.some((p) => p.text.toLowerCase() === trimmed)) return;

		pendingNewItems = [...pendingNewItems, { localId: trimmed, text: trimmed }];
	}

	function handleLongPressItem(itemId: string): void {
		const item = items.find((i) => i.id === itemId);
		if (item) {
			itemToEdit = itemId;
			// In edit mode, use local text if available, otherwise use original
			const localState = localItems[itemId];
			editText = localState?.newText !== undefined ? localState.newText : item.text;
			showEditDeleteItem = true;
		}
	}

	async function handleUpdateItem(): Promise<void> {
		if (!itemToEdit || !editText.trim()) return;

		// Store the text change locally; it is committed on save
		const originalItem = items.find((i) => i.id === itemToEdit);
		if (!originalItem) return;

		const current = localItems[itemToEdit] || {};
		const newText = editText.trim();

		if (newText !== originalItem.text) {
			localItems[itemToEdit] = {
				...current,
				newText: newText
			};
		} else {
			// Text hasn't changed, remove newText if it exists
			const rest = { ...current };
			delete rest.newText;
			localItems[itemToEdit] = rest;
			// If no other changes, remove the item entirely
			if (Object.keys(rest).length === 0) {
				delete localItems[itemToEdit];
			}
		}

		showEditDeleteItem = false;
		itemToEdit = null;
		editText = '';
	}

	function handleDeleteItemConfirmed(): void {
		if (!itemToEdit) return;

		// Toggle the deletion mark; it is committed on save
		const current = localItems[itemToEdit] || {};
		localItems[itemToEdit] = {
			...current,
			markedForDeletion: !current.markedForDeletion
		};

		showEditDeleteItem = false;
		itemToEdit = null;
		editText = '';
	}

	async function handleListDeleted(): Promise<void> {
		showSettings = false;
		await goto(resolve('/'));
	}

	async function handleListLeft(): Promise<void> {
		showSettings = false;
		await goto(resolve('/'));
	}

	// Load list and items on mount
	$effect(() => {
		if (!browser || !listId) return;

		listsStore.fetchList(listId).catch(() => {
			// Error already handled
		});
		itemsStore.fetchItemsByList(listId).catch(() => {
			// Error already handled
		});
		accessStore.fetchListAccess(listId).catch(() => {
			// Error already handled
		});
		refreshEditors();
	});

	// Poll for list updates and editing presence
	$effect(() => {
		if (!browser || !listId) return;

		const interval = setInterval(async () => {
			const current = listsStore.getListById(listId);
			if (current) {
				await listsStore.refreshList(listId, current.updatedAt);
			}
			await refreshEditors();
		}, 5000);

		return () => clearInterval(interval);
	});

	// Leave edit mode presence when the page is closed/navigated away
	$effect(() => {
		const id = listId;
		return () => {
			stopHeartbeat();
			if (id) {
				presenceService.leaveEditing(id).catch(() => {});
			}
		};
	});
</script>

{#if !list}
	<div class="page-container-scroll">
		<div class="py-12 text-center" style="color: var(--color-text-secondary);">
			<p class="text-sm">{tSync($languageTag, 'pages.listDetail.loadingList')}</p>
		</div>
	</div>
{:else}
	<div class="page-container-scroll" style="padding-top: 0;">
		<!-- Sticky header: back, list name and actions stay visible while scrolling -->
		<div
			class="sticky top-16 z-30 -mx-4 mb-6 px-4 pt-3 pb-3"
			style="background-color: var(--color-bg-secondary); border-bottom: 1px solid var(--color-border); box-shadow: var(--shadow-header);"
		>
			<div class="mb-2 flex items-center justify-between gap-4">
				{#if isEditMode}
					<div
						aria-hidden="true"
						class="text-md inline-flex shrink-0 items-center gap-2 font-medium whitespace-nowrap"
						style="visibility:hidden;"
					>
						<ArrowLeft size={20} />
						<span>{tSync($languageTag, 'pages.listDetail.back')}</span>
					</div>
				{:else}
					<a
						href={resolve('/')}
						class="text-md inline-flex shrink-0 items-center gap-2 font-medium whitespace-nowrap"
						style="color: var(--color-accent);"
					>
						<ArrowLeft size={20} />
						<span>{tSync($languageTag, 'pages.listDetail.back')}</span>
					</a>
				{/if}

				{#if !isEditMode}
					<div class="flex shrink-0 items-center gap-2">
						{#if editingByOthers}
							<button
								onclick={() => (showPresenceExplainer = true)}
								class="btn inline-flex min-w-0 items-center justify-center gap-2 px-4 py-2 text-base whitespace-nowrap"
								style="width: auto; min-width: 128px; max-width: min(56vw, 216px); min-height: 48px; background-color: var(--color-bg-secondary); border-color: var(--color-border); color: var(--color-text-secondary);"
								aria-haspopup="dialog"
								title={tSync($languageTag, 'pages.listDetail.editModeLocked')}
							>
								<Lock size={16} class="shrink-0" />
								<span class="min-w-0 truncate">{lockedLabel}</span>
							</button>
						{:else}
							<button
								onclick={enterEditMode}
								disabled={itemsStore.isLoading}
								class="btn btn-primary px-4 py-2 text-base"
								style="width: auto; min-width: 128px; min-height: 48px;"
								title={tSync($languageTag, 'buttons.edit')}
							>
								{tSync($languageTag, 'buttons.edit')}
							</button>
						{/if}
						<button
							onclick={() => (showSettings = true)}
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded border"
							style="background-color: var(--color-accent-light); color: var(--color-accent); border-color: var(--color-accent);"
							aria-label={tSync($languageTag, 'pages.listDetail.listSettings')}
							title={tSync($languageTag, 'pages.listDetail.listSettings')}
						>
							<Settings size={22} />
						</button>
					</div>
				{:else}
					<div class="flex shrink-0 items-center gap-2">
						<button
							onclick={handleCancelChanges}
							class="btn btn-secondary px-3 text-sm"
							style="width: auto; min-height: 48px;"
							disabled={isSaving}
						>
							{tSync($languageTag, 'modals.cancel')}
						</button>
						<button
							onclick={handleSaveChanges}
							disabled={(changedItems.length === 0 && pendingNewItems.length === 0) || isSaving}
							class="btn px-3 text-sm font-medium whitespace-nowrap"
							style="width: auto; min-height: 48px; background-color: var(--color-accent); color: var(--color-accent-contrast); border-color: var(--color-accent);"
						>
							{isSaving
								? tSync($languageTag, 'pages.listDetail.saving')
								: `${tSync($languageTag, 'pages.listDetail.save')} (${changedItems.length + pendingNewItems.length})`}
						</button>
						<button
							onclick={() => (showItemForm = true)}
							disabled={itemsStore.isLoading}
							class="flex h-12 w-12 shrink-0 items-center justify-center rounded border disabled:cursor-not-allowed disabled:opacity-50"
							style="background-color: var(--color-accent-light); color: var(--color-accent); border-color: var(--color-accent);"
							aria-label={tSync($languageTag, 'modals.addItem')}
							title={tSync($languageTag, 'modals.addItem')}
						>
							<Plus size={24} />
						</button>
					</div>
				{/if}
			</div>

			<div class="flex items-center justify-between gap-4">
				<h1 class="truncate text-2xl font-bold">{list.name}</h1>
			</div>

			{#if editingByOthers}
				<div
					class="mt-2 h-[3px] w-full rounded-full"
					style="background-color: var(--color-accent);"
					aria-hidden="true"
				></div>
			{/if}

			<!-- Scrim: fades content scrolling under the header (shadow alone is invisible on dark) -->
			<div
				class="pointer-events-none absolute right-0 -bottom-5 left-0 h-5"
				style="background: linear-gradient(to bottom, var(--color-bg-secondary), transparent);"
				aria-hidden="true"
			></div>
		</div>

		{#if itemsStore.error || listsStore.error || accessStore.error}
			<div class="alert mb-8">
				<p>{itemsStore.error || listsStore.error || accessStore.error}</p>
			</div>
		{/if}

		<ListSettingsModal
			bind:show={showSettings}
			{list}
			{access}
			{isOwner}
			ondeleted={handleListDeleted}
			onleft={handleListLeft}
		/>

		<ItemFormModal bind:show={showItemForm} {listId} onAdd={handleAddItemInEditMode} />

		<Modal bind:show={showPresenceExplainer} height={280} maxWidth="max-w-xs">
			<div class="mb-3 flex items-center gap-3">
				<div
					class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
					style="background-color: var(--color-accent-light); color: var(--color-accent);"
				>
					<Lock size={18} />
				</div>
				<p class="font-semibold" style="color: var(--color-text-primary);">{editingBanner}</p>
			</div>
			<p class="mb-4 text-sm" style="color: var(--color-text-secondary);">
				{tSync($languageTag, 'pages.listDetail.presenceExplainerBody')}
			</p>
			<button class="btn btn-secondary w-full" onclick={() => (showPresenceExplainer = false)}>
				{tSync($languageTag, 'pages.listDetail.presenceExplainerClose')}
			</button>
		</Modal>

		<Modal
			bind:show={showEditDeleteItem}
			height={320}
			maxWidth="max-w-xs"
			onclose={() => {
				itemToEdit = null;
				editText = '';
			}}
		>
			<p class="mb-4 font-semibold" style="color: var(--color-text-primary);">
				{tSync($languageTag, 'pages.listDetail.editItem')}
			</p>

			<div class="form-group mb-4">
				<input
					type="text"
					bind:value={editText}
					maxlength="100"
					class="form-input"
					placeholder={tSync($languageTag, 'pages.listDetail.itemText')}
					disabled={itemsStore.isLoading}
				/>
				<p class="form-hint">
					{editText.length}/100 {tSync($languageTag, 'pages.listDetail.characterCount')}
				</p>
			</div>

			<div class="flex gap-2">
				<button
					onclick={() => (showEditDeleteItem = false)}
					class="btn btn-secondary flex-1 py-2 text-sm"
					disabled={itemsStore.isLoading || isSaving}
				>
					{tSync($languageTag, 'modals.cancel')}
				</button>
				<button
					onclick={() => handleUpdateItem()}
					disabled={itemsStore.isLoading || isSaving}
					class="btn flex-1 py-2 text-sm"
					style="background-color: var(--color-accent); color: var(--color-accent-contrast);"
				>
					{tSync($languageTag, 'pages.listDetail.save')}
				</button>
				<button
					onclick={() => handleDeleteItemConfirmed()}
					disabled={itemsStore.isLoading || isSaving}
					class="btn flex-1 py-2 text-sm"
					style="background-color: {itemToEdit && localItems[itemToEdit]?.markedForDeletion
						? 'var(--color-accent)'
						: 'var(--color-danger)'}; color: {itemToEdit &&
					localItems[itemToEdit]?.markedForDeletion
						? 'var(--color-accent-contrast)'
						: 'var(--color-danger-contrast)'};"
				>
					{itemToEdit && localItems[itemToEdit]?.markedForDeletion
						? tSync($languageTag, 'pages.listDetail.unmarkDelete')
						: tSync($languageTag, 'pages.listDetail.markDelete')}
				</button>
			</div>
		</Modal>

		<div class="space-y-8">
			{#if uncompletedItems.length > 0 || (isEditMode && pendingNewItems.length > 0)}
				<div class="space-y-0">
					{#each uncompletedItems as item, index (item.id)}
						{#if isEditMode}
							<EditableItemRow
								{item}
								section="uncompleted"
								ontoggle={handleToggleInEditMode}
								onlongpress={handleLongPressItem}
							/>
						{:else}
							<ItemRow
								{item}
								isLast={index === uncompletedItems.length - 1 && pendingNewItems.length === 0}
							/>
						{/if}
					{/each}
					{#if isEditMode}
						{#each pendingNewItems as pending (pending.localId)}
							<div
								class="flex min-h-14 items-center gap-3 border-b px-3 py-2"
								style="border-color: var(--color-border); background-color: var(--color-success-light);"
							>
								<div class="flex-1">
									<span class="text-lg" style="color: var(--color-success);">{pending.text}</span>
								</div>
								<button
									type="button"
									onclick={() =>
										(pendingNewItems = pendingNewItems.filter(
											(p) => p.localId !== pending.localId
										))}
									class="flex h-8 w-8 shrink-0 items-center justify-center"
									style="color: var(--color-danger);"
									aria-label="Remove pending item"><Trash2 size={24} /></button
								>
							</div>
						{/each}
					{/if}
				</div>
			{/if}

			{#if completedItems.length > 0}
				<div
					bind:this={completedSectionRef}
					data-testid="completed-section"
					class="space-y-0"
					style="margin-top: 2rem; padding-top: 2rem; border-top: 1px solid var(--color-border);"
				>
					{#each completedItems as item, index (item.id)}
						{#if isEditMode}
							<EditableItemRow
								{item}
								section="completed"
								ontoggle={handleToggleInEditMode}
								onlongpress={handleLongPressItem}
							/>
						{:else}
							<ItemRow {item} isLast={index === completedItems.length - 1} />
						{/if}
					{/each}
				</div>
			{/if}

			{#if items.length === 0}
				<div class="rounded py-8 text-center" style="background-color: var(--color-bg-secondary);">
					<p style="color: var(--color-text-secondary);">
						{tSync($languageTag, 'pages.listDetail.noItemsYet')}
					</p>
					<p class="mt-1 text-sm" style="color: var(--color-text-muted);">
						{tSync($languageTag, 'pages.listDetail.addItemUsingButton')}
					</p>
				</div>
			{/if}
		</div>
	</div>
{/if}

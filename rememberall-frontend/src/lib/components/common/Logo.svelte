<script lang="ts">
	interface Props {
		outline?: boolean;
	}

	let { outline = true }: Props = $props();
</script>

<div
	class="inline-block leading-tight font-bold tracking-tight"
	style="font-family: 'Inter', sans-serif; color: var(--color-text-primary);"
>
	{#if outline}
		<!-- With outline for auth pages -->
		<div
			class="rounded-lg border-2 px-6 py-4 text-4xl"
			style="border-color: var(--color-accent); background-color: var(--color-bg-secondary);"
		>
			Remember<span style="color: var(--color-accent);">All</span>
		</div>
	{:else}
		<!-- No outline for navbar -->
		<span class="text-4xl">
			Remember<span style="color: var(--color-accent);">All</span>
		</span>
	{/if}
</div>

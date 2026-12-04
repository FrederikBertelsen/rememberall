<script lang="ts">
	import type { TodoItemDto } from '$lib/api/types';

	interface Props {
		item: TodoItemDto;
		isLast?: boolean;
	}

	let { item, isLast = false }: Props = $props();
</script>

<div
	class="flex min-h-14 w-full items-center gap-3 p-3"
	style="border-bottom: {isLast ? 'none' : '1px solid var(--color-border)'};"
>
	<p
		class="min-w-0 flex-1 text-lg"
		style="color: {item.isCompleted
			? 'var(--color-text-muted)'
			: 'var(--color-text-primary)'}; text-decoration: {item.isCompleted
			? 'line-through'
			: 'none'};"
	>
		{item.text}
	</p>
</div>

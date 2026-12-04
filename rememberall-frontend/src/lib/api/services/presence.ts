/**
 * Edit-presence service - who is currently editing a list
 */

import { apiGet, apiPost, apiDelete } from '$lib/api/client';
import type { EditingUserDto } from '$lib/api/types';

export async function getActiveEditors(listId: string): Promise<EditingUserDto[]> {
	return apiGet<EditingUserDto[]>(`/lists/${listId}/editing`);
}

export async function enterEditing(listId: string): Promise<EditingUserDto[]> {
	return apiPost<EditingUserDto[]>(`/lists/${listId}/editing`, {});
}

export async function leaveEditing(listId: string): Promise<void> {
	return apiDelete(`/lists/${listId}/editing`);
}

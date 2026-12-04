/**
 * List access service - manages access to shared lists
 */

import { apiGet, apiDelete } from '$lib/api/client';
import type { ListAccessDto } from '$lib/api/types';

/**
 * Get all list accesses for the current user, optionally filtered by list ID
 */
export async function getListAccess(listId?: string): Promise<ListAccessDto[]> {
	const url = listId ? `/listaccess?listId=${listId}` : '/listaccess';
	return apiGet<ListAccessDto[]>(url);
}

/**
 * Revoke access to a shared list
 */
export async function revokeAccess(accessId: string): Promise<void> {
	return apiDelete(`/listaccess/${accessId}`);
}

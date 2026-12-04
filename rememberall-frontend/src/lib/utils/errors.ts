/**
 * Error handling utilities for API requests
 */

export class ApiError extends Error {
	constructor(
		public status: number,
		message: string
	) {
		super(message);
		this.name = 'ApiError';
	}
}

/**
 * Parse error response from API
 * Backend returns ProblemDetails JSON from GlobalExceptionMiddleware
 */
export async function parseApiError(response: Response): Promise<ApiError> {
	try {
		const data = await response.json();
		// ProblemDetails uses `detail`; some endpoints may use `message` or `title`
		const message =
			(typeof data.detail === 'string' && data.detail) ||
			(typeof data.message === 'string' && data.message) ||
			(typeof data.title === 'string' && data.title) ||
			response.statusText;
		return new ApiError(response.status, message);
	} catch {
		// Fallback if response is not JSON
		return new ApiError(response.status, response.statusText);
	}
}

/**
 * Convert API error to user-friendly message.
 * 4xx errors carry specific backend messages (e.g. "already exists") — keep them.
 */
export function handleApiError(error: ApiError): string {
	switch (error.status) {
		case 401:
			return 'Authentication failed. Please log in again.';
		case 500:
		case 502:
		case 503:
			// Never surface raw server exception details
			return 'Server error. Please try again later.';
		default:
			return error.message || 'An unexpected error occurred.';
	}
}

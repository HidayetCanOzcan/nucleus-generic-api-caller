/**
 * Nucleus API Factory
 * Uses CustomFetch for all HTTP requests
 * Note: "use server" should be added in the consuming app's wrapper
 */

import {
	type BaseError,
	CustomFetch,
	type HttpMethod,
} from "@hidayetcanozcan/custom-fetch";
import type {
	ApiResponse,
	CookieHandler,
	FactoryPayloadValue,
	HeadersHandler,
	NucleusApiConfig,
	RouteSetting,
} from "../types";
import { handleSetCookies } from "../utils/cookie";
import { toFormData } from "../utils/formdata";
import {
	applyForwardedHeaders,
	extractForwardedHeaders,
} from "../utils/headers";
import { appendQueryParams } from "../utils/query";

// ============================================================================
// FACTORY RESPONSE TYPE
// ============================================================================

export interface FactoryResponse<S = unknown, E = unknown> {
	isSuccess: boolean;
	response: S | undefined;
	errors: E | undefined;
	code: number | null;
	createdAt: Date;
	headers?: Record<string, string | string[]>;
	requestId?: string;
	durationMs?: number;
	stack?: string;
}

// ============================================================================
// CREATE FACTORY
// ============================================================================

export function createNucleusApiFactory(config: NucleusApiConfig) {
	const {
		baseUrl,
		alternateBaseUrl,
		shouldUseAlternateUrl,
		settings,
		authCookieName = "nucleus_access_token",
		refreshCookieName = "nucleus_refresh_token",
		refreshEndpoint = "/v2/auth/refresh",
		refreshExcludedEndpoints = [],
		authCreationEndpoints = [],
		cookieSettingEndpoints = [],
		logoutEndpoint,
		enableBypassHeader = false,
		debug = false,
	} = config;

	// ========================================================================
	// MAIN FACTORY FUNCTION
	// ========================================================================

	async function NucleusApiCaller<
		Payload extends Record<string, FactoryPayloadValue> | undefined | FormData,
		Success,
		Error extends BaseError = BaseError,
	>(
		payload: Payload,
		endpoint: string,
		context: {
			cookies: CookieHandler;
			headers: HeadersHandler;
		},
	): Promise<FactoryResponse<Success, Error>> {
		const { cookies: cookieStore, headers: headersList } = context;

		// Get route settings
		const setting = settings[endpoint];
		if (!setting) {
			return createErrorResponse<Error>(
				`Endpoint configuration not found: ${endpoint}`,
				500,
				debug,
				endpoint,
				Object.keys(settings),
			);
		}

		// Build headers
		const requestHeaders = buildRequestHeaders(
			setting,
			cookieStore,
			headersList,
			authCookieName,
			authCreationEndpoints.includes(endpoint),
			enableBypassHeader,
		);

		// Check auth cookie
		if (setting.checkAuthCookie && !cookieStore.get(authCookieName)) {
			return createErrorResponse<Error>("Auth cookie not found.", 400);
		}

		// Build URL
		const { url, isAlternate } = buildRequestUrl(
			payload,
			setting,
			endpoint,
			baseUrl,
			alternateBaseUrl,
			shouldUseAlternateUrl,
		);

		// Execute request
		const executeRequest = () =>
			executeApiRequest<Success, Error>(url, setting, requestHeaders, payload);

		let res = await executeRequest();

		// Handle 401 - Token refresh
		if (res.code === 401 && !refreshExcludedEndpoints.includes(endpoint)) {
			const refreshResult = await attemptTokenRefresh(
				cookieStore,
				headersList,
				baseUrl,
				refreshEndpoint,
				refreshCookieName,
				debug,
			);

			if (refreshResult.success) {
				// Update auth header and retry
				const newToken = cookieStore.get(authCookieName);
				if (newToken?.value) {
					requestHeaders.set("cookie", `${authCookieName}=${newToken.value}`);
					res = await executeRequest();
				}
			}
		}

		// Handle Set-Cookie for auth endpoints
		if (res.isSuccess && cookieSettingEndpoints.includes(endpoint)) {
			const setCookie = res.headers?.["set-cookie"];
			if (setCookie) handleSetCookies(setCookie, cookieStore);
		}

		// Handle logout - delete cookies after successful API call
		if (res.isSuccess && logoutEndpoint && endpoint === logoutEndpoint) {
			cookieStore.delete(authCookieName);
			cookieStore.delete(refreshCookieName);
		}

		// Transform response (alternate endpoints return raw, others wrap in data)
		return {
			...res,
			response: isAlternate
				? (res.response as Success | undefined)
				: (res.response as { data?: Success } | undefined)?.data,
		} as FactoryResponse<Success, Error>;
	}

	return NucleusApiCaller;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function createErrorResponse<Error>(
	message: string,
	code: number,
	debug = false,
	endpoint?: string,
	availableEndpoints?: string[],
): FactoryResponse<never, Error> {
	if (debug && endpoint) {
		console.error(`[NucleusApi] Endpoint not found: ${endpoint}`);
		console.error(`Available endpoints:`, availableEndpoints?.slice(0, 10));
	}
	return {
		isSuccess: false,
		response: undefined,
		errors: { message } as Error,
		code,
		createdAt: new Date(),
	};
}

function buildRequestHeaders(
	setting: RouteSetting,
	cookieStore: CookieHandler,
	headersList: HeadersHandler,
	authCookieName: string,
	isAuthCreation: boolean,
	enableBypassHeader: boolean,
): Headers {
	const headers = new Headers();

	// Auth cookie
	const cookie = cookieStore.get(authCookieName);
	if (cookie && !isAuthCreation) {
		headers.set("cookie", `${authCookieName}=${cookie.value}`);
	}

	// Setting headers
	for (const [key, value] of Object.entries(setting.headers || {})) {
		headers.set(key, value);
	}

	// Forwarded headers
	const forwarded = extractForwardedHeaders(headersList);
	applyForwardedHeaders(headers, forwarded);

	// Bypass header
	if (enableBypassHeader) {
		headers.set("x-dev-bypass", "true");
	}

	// Content-Type
	if (!headers.has("content-type") && setting.payload_mode === "body") {
		headers.set("content-type", "application/json");
	}

	return headers;
}

function buildRequestUrl(
	payload: Record<string, FactoryPayloadValue> | FormData | undefined,
	setting: RouteSetting,
	endpoint: string,
	baseUrl: string,
	alternateBaseUrl?: string,
	shouldUseAlternateUrl?: (endpoint: string) => boolean,
): { url: URL; isAlternate: boolean } {
	// Process path params
	let path = setting.path;
	if (
		payload &&
		typeof payload === "object" &&
		!(payload instanceof FormData)
	) {
		for (const [key, value] of Object.entries(payload)) {
			if (key.startsWith("_") && value != null) {
				path = path.replace(`:${key.substring(1)}`, String(value));
			}
		}
	}

	// Determine base URL
	const isAlternate = shouldUseAlternateUrl?.(endpoint) ?? false;
	const requestBaseUrl =
		isAlternate && alternateBaseUrl ? alternateBaseUrl : baseUrl;
	const url = new URL(`${requestBaseUrl}${path}`);

	// Build query params
	if (setting.payload_mode === "query" && payload) {
		if (payload instanceof FormData) {
			payload.forEach((value, key) => {
				url.searchParams.append(key, String(value));
			});
		} else {
			appendQueryParams(url, payload);
		}
	}

	return { url, isAlternate };
}

async function executeApiRequest<Success, Error extends BaseError>(
	url: URL,
	setting: RouteSetting,
	headers: Headers,
	payload: Record<string, FactoryPayloadValue> | FormData | undefined,
): Promise<FactoryResponse<Success, Error>> {
	const body = buildRequestBody(setting, payload);

	const result = await CustomFetch<ApiResponse<Success, Error>, Error>({
		options: {
			url: url.toString(),
			method: setting.method as HttpMethod,
			headers,
			body,
		},
	});

	return {
		isSuccess: result.isSuccess,
		response: result.response as Success | undefined,
		errors: result.errors,
		code: result.code,
		createdAt: result.createdAt,
		headers: result.isSuccess ? result.headers : undefined,
		requestId: result.requestId,
		durationMs: result.durationMs,
	};
}

function buildRequestBody(
	setting: RouteSetting,
	payload: Record<string, FactoryPayloadValue> | FormData | undefined,
): BodyInit | undefined {
	switch (setting.payload_mode) {
		case "body":
			return JSON.stringify(payload);
		case "form-data":
			if (payload instanceof FormData) return payload;
			if (payload && typeof payload === "object") {
				return toFormData(payload as Record<string, FactoryPayloadValue>);
			}
			return undefined;
		default:
			return undefined;
	}
}

async function attemptTokenRefresh(
	cookieStore: CookieHandler,
	headersList: HeadersHandler,
	baseUrl: string,
	refreshEndpoint: string,
	refreshCookieName: string,
	debug: boolean,
): Promise<{ success: boolean }> {
	if (debug) console.log("🔄 Token expired, attempting refresh...");

	const refreshToken = cookieStore.get(refreshCookieName);
	if (!refreshToken?.value) {
		if (debug) console.log("❌ No refresh token available");
		return { success: false };
	}

	const refreshHeaders = new Headers();
	refreshHeaders.set("Content-Type", "application/json");
	refreshHeaders.set("cookie", `${refreshCookieName}=${refreshToken.value}`);

	// Forward headers for device fingerprint
	const forwarded = extractForwardedHeaders(headersList);
	if (forwarded.userAgent)
		refreshHeaders.set("user-agent", forwarded.userAgent);
	if (forwarded.xForwardedFor)
		refreshHeaders.set("x-forwarded-for", forwarded.xForwardedFor);
	if (forwarded.origin) refreshHeaders.set("origin", forwarded.origin);
	if (forwarded.host) refreshHeaders.set("host-source", forwarded.host);
	if (forwarded.xForwardedHost)
		refreshHeaders.set("x-forwarded-host", forwarded.xForwardedHost);
	if (forwarded.xForwardedProto)
		refreshHeaders.set("x-forwarded-proto", forwarded.xForwardedProto);

	const refreshRes = await CustomFetch<
		ApiResponse<{ accessToken: string; sessionId: string }, BaseError>,
		BaseError
	>({
		options: {
			url: `${baseUrl}${refreshEndpoint}`,
			method: "POST",
			headers: refreshHeaders,
		},
	});

	if (debug) {
		console.log("🔄 Refresh response:", {
			isSuccess: refreshRes.isSuccess,
			code: refreshRes.code,
		});
	}

	if (refreshRes.isSuccess && refreshRes.headers?.["set-cookie"]) {
		handleSetCookies(refreshRes.headers["set-cookie"], cookieStore);
		if (debug) console.log("✅ Token refreshed successfully");
		return { success: true };
	}

	if (debug) console.log("❌ Refresh failed, user needs to re-login");
	return { success: false };
}

// Re-export for consumers
export type { BaseError, HttpMethod };

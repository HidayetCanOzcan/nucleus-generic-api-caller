/**
 * Headers utility functions
 */

import type { HeadersHandler } from "../types";

export interface ForwardedHeaders {
	host: string | null;
	origin: string | null;
	referer: string | null;
	userAgent: string | null;
	xForwardedHost: string | null;
	xForwardedProto: string | null;
	xForwardedFor: string | null;
}

export function extractForwardedHeaders(
	headersList: HeadersHandler,
): ForwardedHeaders {
	return {
		host: headersList.get("host"),
		origin: headersList.get("origin"),
		referer: headersList.get("referer"),
		userAgent: headersList.get("user-agent"),
		xForwardedHost: headersList.get("x-forwarded-host"),
		xForwardedProto: headersList.get("x-forwarded-proto"),
		xForwardedFor: headersList.get("x-forwarded-for"),
	};
}

export function applyForwardedHeaders(
	headers: Headers,
	forwarded: ForwardedHeaders,
): void {
	const {
		host,
		origin,
		referer,
		userAgent,
		xForwardedHost,
		xForwardedProto,
		xForwardedFor,
	} = forwarded;

	// Origin
	if (origin) {
		headers.set("origin", origin);
	} else if (host) {
		headers.set("origin", `${xForwardedProto || "http"}://${host}`);
	}

	// Referer
	if (referer) {
		headers.set("referer", referer);
	} else if (host) {
		headers.set("referer", `${xForwardedProto || "http"}://${host}/`);
	}

	// Host source
	if (host) headers.set("host-source", host);

	// User-Agent
	if (userAgent) headers.set("user-agent", userAgent);

	// X-Forwarded headers
	if (xForwardedHost) headers.set("x-forwarded-host", xForwardedHost);
	if (xForwardedProto) headers.set("x-forwarded-proto", xForwardedProto);
	if (xForwardedFor) headers.set("x-forwarded-for", xForwardedFor);

	// Client domain parsing
	const hostToParse = xForwardedHost || host;
	if (hostToParse) {
		const [hostname] = hostToParse.split(":");
		const parts = (hostname || "").split(".");

		if (parts.length > 2) {
			headers.set("client-subdomain", parts[0] || "");
			headers.set("client-domain", parts.slice(1).join("."));
		} else {
			headers.set("client-domain", hostname || "");
		}
		headers.set("client-full-domain", hostname || "");
	}
}

/**
 * Cookie utility functions
 */

import type { CookieHandler, CookieOptions } from "../types";

export function parseSetCookieHeader(
	header: string,
): (CookieOptions & { name?: string; value?: string }) | undefined {
	const [nameValue, ...attributes] = header.split(";");
	if (!nameValue) return undefined;

	const [name, value] = nameValue.split("=").map((s) => s.trim());
	const options: CookieOptions & { name?: string; value?: string } = {
		name,
		value,
	};

	for (const attr of attributes) {
		const [key, val] = attr.trim().split("=");
		if (!key) continue;

		switch (key.toLowerCase()) {
			case "httponly":
				options.httpOnly = true;
				break;
			case "secure":
				options.secure = true;
				break;
			case "samesite":
				options.sameSite =
					(val?.toLowerCase() as "lax" | "strict" | "none") || "lax";
				break;
			case "path":
				options.path = val;
				break;
			case "max-age":
				options.maxAge = Number.parseInt(val || "0", 10);
				break;
			case "expires":
				options.expires = new Date(val || "0");
				break;
			case "domain":
				options.domain = val;
				break;
			case "priority":
				options.priority = val?.toLowerCase() as "low" | "medium" | "high";
				break;
		}
	}

	return options;
}

export function handleSetCookies(
	setCookieHeader: string | string[],
	cookieStore: CookieHandler,
): void {
	const headers = Array.isArray(setCookieHeader)
		? setCookieHeader
		: [setCookieHeader];

	for (const header of headers) {
		if (typeof header !== "string") continue;

		const parsed = parseSetCookieHeader(header);
		if (!parsed?.name || !parsed?.value) continue;

		cookieStore.set(parsed.name, parsed.value, {
			httpOnly: parsed.httpOnly,
			maxAge: parsed.maxAge,
			path: parsed.path,
			sameSite: parsed.sameSite,
			secure: parsed.secure,
			expires: parsed.expires,
			domain: parsed.domain,
			priority: parsed.priority,
		});
	}
}

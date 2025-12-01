/**
 * Query parameter utility functions
 */

import type { FactoryPayloadValue } from "../types";

export function appendQueryParams(
	url: URL,
	obj: Record<string, FactoryPayloadValue>,
): void {
	const append = (key: string, value: FactoryPayloadValue): void => {
		if (value === undefined || value === null) return;

		if (value instanceof Date) {
			url.searchParams.append(key, value.toISOString());
			return;
		}

		if (Array.isArray(value)) {
			const hasObjects = value.some(
				(item) =>
					typeof item === "object" && item !== null && !(item instanceof Blob),
			);
			if (hasObjects) {
				for (let i = 0; i < value.length; i++) {
					append(`${key}[${i}]`, value[i] as FactoryPayloadValue);
				}
			} else {
				url.searchParams.append(key, value.map(String).join(","));
			}
			return;
		}

		if (typeof value === "object" && !(value instanceof Blob)) {
			for (const [nestedKey, nestedValue] of Object.entries(value)) {
				const composedKey =
					key === "filters" ? `${key}[${nestedKey}]` : `${key}.${nestedKey}`;
				append(composedKey, nestedValue as FactoryPayloadValue);
			}
			return;
		}

		url.searchParams.append(key, String(value));
	};

	for (const [key, value] of Object.entries(obj)) {
		if (!key.startsWith("_")) append(key, value);
	}
}

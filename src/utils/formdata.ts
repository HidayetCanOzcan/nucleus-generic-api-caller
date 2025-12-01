/**
 * FormData utility functions
 */

import type { FactoryPayloadValue } from "../types";

export function toFormData(obj: Record<string, FactoryPayloadValue>): FormData {
	const fd = new FormData();

	for (const [key, val] of Object.entries(obj)) {
		if (key.startsWith("_") || val === undefined || val === null) continue;

		if (val instanceof Blob) {
			fd.append(key, val);
			continue;
		}

		if (Array.isArray(val)) {
			if (val.length === 0) {
				if (key === "claims") fd.append(key, "");
				continue;
			}
			if (val[0] instanceof Blob) {
				for (const v of val) fd.append(key, v as Blob);
			} else {
				fd.append(key, JSON.stringify(val));
			}
			continue;
		}

		if (typeof val === "object") {
			fd.append(
				key,
				val instanceof Date ? val.toISOString() : JSON.stringify(val),
			);
			continue;
		}

		fd.append(key, String(val));
	}

	return fd;
}

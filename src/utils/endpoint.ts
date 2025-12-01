/**
 * Endpoint generation utilities
 */

import {
	GenericMethods,
	type RouteSetting,
	type SchemaDefinition,
} from "../types";
import { capitalize, singularize, toScreamingSnakeCase } from "./string";

const ALL_METHODS = [
	GenericMethods.GET,
	GenericMethods.CREATE,
	GenericMethods.UPDATE,
	GenericMethods.DELETE,
	GenericMethods.TOGGLE,
	GenericMethods.VERIFICATION,
];

export function generateEndpointName(
	tablename: string,
	method: GenericMethods,
): string {
	const singular = singularize(capitalize(tablename));

	switch (method) {
		case GenericMethods.GET:
			return `Get ${tablename}`;
		case GenericMethods.CREATE:
			return `Add ${singular}`;
		case GenericMethods.UPDATE:
			return `Update ${singular}`;
		case GenericMethods.DELETE:
			return `Delete ${singular}`;
		case GenericMethods.TOGGLE:
			return `Toggle ${singular}`;
		case GenericMethods.VERIFICATION:
			return `Verify ${singular}`;
		default:
			return "";
	}
}

export function generateEndpointKey(
	tablename: string,
	method: GenericMethods,
): string {
	return toScreamingSnakeCase(generateEndpointName(tablename, method));
}

export function generateRouteSettings(
	tablename: string,
	method: GenericMethods,
	isFormData: boolean,
): RouteSetting {
	const basePath = `/${tablename}`;

	switch (method) {
		case GenericMethods.GET:
			return {
				method: "GET",
				checkAuthCookie: false,
				headers: { "Content-Type": "application/json" },
				payload_mode: "query",
				path: basePath,
			};
		case GenericMethods.CREATE:
			return {
				method: "POST",
				checkAuthCookie: false,
				headers: isFormData ? {} : { "Content-Type": "application/json" },
				payload_mode: isFormData ? "form-data" : "body",
				path: basePath,
			};
		case GenericMethods.UPDATE:
			return {
				method: "PATCH",
				checkAuthCookie: false,
				headers: { "Content-Type": "application/json" },
				payload_mode: "body",
				path: `${basePath}/:id`,
			};
		case GenericMethods.DELETE:
			return {
				method: "DELETE",
				checkAuthCookie: false,
				headers: { "Content-Type": "application/json" },
				payload_mode: "none",
				path: `${basePath}/:id`,
			};
		case GenericMethods.TOGGLE:
			return {
				method: "PATCH",
				checkAuthCookie: false,
				headers: { "Content-Type": "application/json" },
				payload_mode: "none",
				path: `${basePath}/:id/toggle`,
			};
		case GenericMethods.VERIFICATION:
			return {
				method: "PATCH",
				checkAuthCookie: false,
				headers: { "Content-Type": "application/json" },
				payload_mode: "none",
				path: `${basePath}/:id/verify`,
			};
		default:
			throw new Error(`Unknown method: ${method}`);
	}
}

export function generateGenericEndpoints(
	schemas: Record<string, SchemaDefinition>,
): {
	endpoints: Record<string, string>;
	settings: Record<string, RouteSetting>;
} {
	const endpoints: Record<string, string> = {};
	const settings: Record<string, RouteSetting> = {};

	for (const schema of Object.values(schemas)) {
		const { tablename, excluded_methods = [], is_formdata = false } = schema;

		for (const method of ALL_METHODS) {
			if (excluded_methods.includes(method)) continue;

			const key = generateEndpointKey(tablename, method);
			endpoints[key] = key;
			settings[key] = generateRouteSettings(tablename, method, is_formdata);
		}
	}

	return { endpoints, settings };
}

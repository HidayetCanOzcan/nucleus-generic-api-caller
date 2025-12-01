/**
 * @hidayetcanozcan/nucleus-generic-api-caller
 *
 * Type-safe generic API caller for Next.js Server Actions.
 *
 * @author Hidayet Can Özcan <hidayetcan@gmail.com>
 * @license MIT
 */

// Client (re-export)
export {
	type ActionState,
	createNucleusApiHook,
	type GenericActionEntry,
	type StartOptions,
} from "./client/hook";
// Server (re-export)
export {
	type BaseError,
	createNucleusApiFactory,
	type FactoryResponse,
	type HttpMethod,
} from "./server/factory";
// Types
export * from "./types";

export { handleSetCookies, parseSetCookieHeader } from "./utils/cookie";
export {
	generateEndpointKey,
	generateEndpointName,
	generateGenericEndpoints,
	generateRouteSettings,
} from "./utils/endpoint";
export { toFormData } from "./utils/formdata";
export {
	applyForwardedHeaders,
	extractForwardedHeaders,
} from "./utils/headers";
export { appendQueryParams } from "./utils/query";
// Utils
export {
	capitalize,
	singularize,
	toScreamingSnakeCase,
} from "./utils/string";

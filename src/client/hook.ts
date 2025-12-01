"use client";

/**
 * useNucleusApiActions Hook
 * Client-side hook for API actions with state management.
 */

import { useCallback, useMemo, useState } from "react";
import type {
	ActionState,
	ActionTypesMap,
	GenericActionEntry,
	HookConfig,
	SchemaCollection,
	StartOptions,
} from "../types";
import { GenericMethods } from "../types";
import { generateEndpointKey } from "../utils/endpoint";

// ============================================================================
// TYPES
// ============================================================================

type MethodKey =
	| "get"
	| "create"
	| "update"
	| "delete"
	| "toggle"
	| "verification";

interface GenericActionMeta {
	kind: "generic";
	endpointKey: string;
	endpoint: string;
	storeKey: string;
	method: GenericMethods;
	methodKey: MethodKey;
	schemaKey: string;
}

interface CustomActionMeta {
	kind: "custom";
	endpointKey: string;
	endpoint: string;
}

type ActionMeta = GenericActionMeta | CustomActionMeta;

interface FactoryResponse {
	code: number | null;
	isSuccess: boolean;
	errors?: unknown;
	response?: unknown;
}

const METHODS_IN_ORDER: GenericMethods[] = [
	GenericMethods.GET,
	GenericMethods.CREATE,
	GenericMethods.UPDATE,
	GenericMethods.DELETE,
	GenericMethods.TOGGLE,
	GenericMethods.VERIFICATION,
];

const METHOD_KEY_MAP: Record<GenericMethods, MethodKey> = {
	[GenericMethods.GET]: "get",
	[GenericMethods.CREATE]: "create",
	[GenericMethods.UPDATE]: "update",
	[GenericMethods.DELETE]: "delete",
	[GenericMethods.TOGGLE]: "toggle",
	[GenericMethods.VERIFICATION]: "verification",
};

// ============================================================================
// HOOK FACTORY
// ============================================================================

export function createNucleusApiHook<
	TEndpoints extends Record<string, string>,
	TActionTypes extends ActionTypesMap = ActionTypesMap,
>(config: HookConfig<TEndpoints>) {
	const {
		endpoints,
		customEndpoints = {},
		schemas = {},
		factory,
		onStoreUpdate,
		routerPush,
		redirectCodes = {
			unauthorized: "/login",
			forbidden: "/forbidden",
			notFound: "/not-found",
			serverError: "/error",
		},
	} = config;

	// Build action meta list
	const actionMetaList = buildActionMetaList(
		endpoints,
		customEndpoints,
		schemas,
	);

	type EndpointKey = keyof TEndpoints & string;
	type EndpointPayloadType<K extends EndpointKey> = K extends keyof TActionTypes
		? TActionTypes[K]["payload"]
		: unknown;
	type EndpointResponseType<K extends EndpointKey> =
		K extends keyof TActionTypes ? TActionTypes[K]["success"] : unknown;

	type GenericActionMap = {
		[K in EndpointKey]?: GenericActionEntry<
			EndpointPayloadType<K>,
			EndpointResponseType<K>,
			string
		>;
	};

	return function useNucleusApiActions(): GenericActionMap {
		const [actionStates, setActionStates] = useState<
			Partial<Record<EndpointKey, ActionState<unknown, string>>>
		>(() => buildInitialStates<EndpointKey>(actionMetaList));

		const setActionState = useCallback(
			<K extends EndpointKey>(
				key: K,
				next:
					| ActionState<unknown, string>
					| undefined
					| ((
							prev: ActionState<unknown, string> | undefined,
					  ) => ActionState<unknown, string> | undefined),
			) => {
				setActionStates(
					(
						prev: Partial<Record<EndpointKey, ActionState<unknown, string>>>,
					) => {
						const current = prev[key];
						const resolved = typeof next === "function" ? next(current) : next;
						if (resolved === current) return prev;
						return { ...prev, [key]: resolved };
					},
				);
			},
			[],
		);

		const actions = useMemo(() => {
			const map: Partial<
				Record<EndpointKey, GenericActionEntry<unknown, unknown, string>>
			> = {};

			for (const meta of actionMetaList) {
				const key = meta.endpointKey as EndpointKey;

				const start = async (options?: StartOptions<unknown, unknown>) => {
					const callbacks = {
						onAfterHandle: options?.onAfterHandle,
						onErrorHandle: options?.onErrorHandle,
					};

					setActionState(key, {
						isPending: true,
						data: undefined,
						responseCode: null,
						errors: undefined,
					});

					const endpoint = meta.endpoint;
					let data: unknown;
					let responseCode: number | null = null;
					let errors: string | undefined;

					try {
						const action = await factory(endpoint);
						const payload = options?.payload;
						const normalizedPayload =
							typeof FormData !== "undefined" && payload instanceof FormData
								? payload
								: (payload ?? {});

						const result = await action(normalizedPayload, endpoint);

						if (isFactoryResponse(result)) {
							responseCode = result.code;
							const successCodes = [200, 201, 202, 204, 300, 301, 302, 304];

							if (
								!result.isSuccess ||
								!successCodes.includes(responseCode ?? 0)
							) {
								// Handle redirects
								if (!options?.disableAutoRedirect && routerPush) {
									if (responseCode === 401 && redirectCodes.unauthorized) {
										routerPush(redirectCodes.unauthorized);
									}
									if (responseCode === 403 && redirectCodes.forbidden) {
										routerPush(redirectCodes.forbidden);
									}
									if (responseCode === 404 && redirectCodes.notFound) {
										routerPush(redirectCodes.notFound);
									}
									if (responseCode === 500 && redirectCodes.serverError) {
										routerPush(redirectCodes.serverError);
									}
								}

								errors =
									typeof result.errors === "string"
										? result.errors
										: JSON.stringify(result.errors);

								setActionState(
									key,
									(prev: ActionState<unknown, string> | undefined) => ({
										isPending: false,
										data: prev?.data,
										responseCode,
										errors,
									}),
								);

								callbacks.onErrorHandle?.(result.errors, responseCode);
								return;
							}

							data = result.response;
						} else {
							data = result;
						}

						// Update reactive store for generic endpoints
						if (meta.kind === "generic" && onStoreUpdate) {
							onStoreUpdate(meta.storeKey, meta.method, meta.methodKey, data);
						}

						callbacks.onAfterHandle?.(data);
					} catch (error) {
						errors = error instanceof Error ? error.message : String(error);
						callbacks.onErrorHandle?.(error, responseCode);
					} finally {
						setActionState(key, {
							isPending: false,
							data,
							responseCode,
							errors,
						});
					}
				};

				const setState = (next: ActionState<unknown, string> | undefined) => {
					setActionState(key, next);
				};

				map[key] = {
					start,
					state: actionStates[key],
					setState,
				};
			}

			return map as GenericActionMap;
		}, [actionStates, setActionState]);

		return actions;
	};
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function isFactoryResponse(value: unknown): value is FactoryResponse {
	return (
		typeof value === "object" &&
		value !== null &&
		"code" in value &&
		"isSuccess" in value
	);
}

function buildActionMetaList(
	endpoints: Record<string, string>,
	customEndpoints: Record<string, string>,
	schemas: SchemaCollection,
): ActionMeta[] {
	const metas: ActionMeta[] = [];
	const seen = new Set<string>();

	// Generic endpoints from schemas
	for (const [schemaKey, schema] of Object.entries(schemas)) {
		const storeKey = schemaKey.replace(/^T_/, "").toLowerCase();
		const { tablename, excluded_methods = [] } = schema;

		for (const method of METHODS_IN_ORDER) {
			if (excluded_methods.includes(method)) continue;

			const methodKey = METHOD_KEY_MAP[method];
			const endpointKey = generateEndpointKey(tablename, method);
			const endpoint = endpoints[endpointKey];

			if (!endpoint || seen.has(endpointKey)) continue;
			seen.add(endpointKey);

			metas.push({
				kind: "generic",
				storeKey,
				endpointKey,
				endpoint,
				method,
				methodKey,
				schemaKey,
			});
		}
	}

	// Custom endpoints
	for (const customKey of Object.keys(customEndpoints)) {
		if (seen.has(customKey)) continue;
		const endpoint = endpoints[customKey];
		if (!endpoint) continue;

		seen.add(customKey);
		metas.push({ kind: "custom", endpointKey: customKey, endpoint });
	}

	// Remaining endpoints
	for (const endpointKey of Object.keys(endpoints)) {
		if (seen.has(endpointKey)) continue;
		const endpoint = endpoints[endpointKey];
		if (!endpoint) continue;

		seen.add(endpointKey);
		metas.push({ kind: "custom", endpointKey, endpoint });
	}

	return metas.sort((a, b) => a.endpointKey.localeCompare(b.endpointKey));
}

function buildInitialStates<T extends string>(
	actionMetaList: ActionMeta[],
): Partial<Record<T, ActionState<unknown, string>>> {
	const states: Partial<Record<T, ActionState<unknown, string>>> = {};

	for (const meta of actionMetaList) {
		states[meta.endpointKey as T] = {
			isPending: false,
			data: undefined,
			responseCode: null,
			errors: undefined,
		};
	}

	return states;
}

// Re-export types
export type { ActionState, GenericActionEntry, StartOptions };

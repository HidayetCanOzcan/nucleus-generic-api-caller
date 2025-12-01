/**
 * String utility functions
 */

export function capitalize(str: string): string {
	return str.charAt(0).toUpperCase() + str.slice(1);
}

export function singularize(str: string): string {
	if (str.endsWith("ies")) return `${str.slice(0, -3)}y`;
	if (str.endsWith("sses")) return str.slice(0, -2);
	if (str.endsWith("xes")) return str.slice(0, -2);
	if (str.endsWith("zes")) return str.slice(0, -2);
	if (str.endsWith("s")) return str.slice(0, -1);
	return str;
}

export function toScreamingSnakeCase(str: string): string {
	return str
		.replace(/\s+/g, "_")
		.replace(/([A-Z])/g, "_$1")
		.toUpperCase()
		.replace(/^_/, "")
		.replace(/_+/g, "_");
}

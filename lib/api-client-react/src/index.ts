export * from "./generated/api";
export * from "./generated/api.schemas";
export { setBaseUrl, setAuthTokenGetter } from "./custom-fetch";
export type { AuthTokenGetter } from "./custom-fetch";
// Convenience aliases used by the Nexus frontend
export { useGetDashboardSummary as useDashboardSummary } from "./generated/api";

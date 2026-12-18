/**
 * Minimal observability seam for server/client error reporting.
 *
 * The app avoids vendor SDKs by default. This helper produces one structured
 * console entry (event name + redacted scalar context) and is the single place
 * to forward errors to Sentry/OpenTelemetry in deployments that configure a
 * provider. Never pass secrets, cookies or student free-text briefs.
 */

export type ReportContext = Record<string, string | number | boolean | undefined>;

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown error";
}

export function reportError(
  event: string,
  error: unknown,
  context: ReportContext = {},
): void {
  const cleanContext = Object.fromEntries(
    Object.entries(context).filter(([, value]) => value !== undefined),
  );
  const entry = {
    event,
    message: errorMessage(error),
    ...(error instanceof Error && error.name ? { name: error.name } : {}),
    ...cleanContext,
  };
  console.error(`[observability] ${event}`, entry);
}

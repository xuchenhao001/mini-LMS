/** Returns the first validation message for any of the supplied field keys. */
export function firstError(
  fieldErrors: Record<string, string[]> | undefined,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const message = fieldErrors?.[key]?.[0];
    if (message) return message;
  }
  return undefined;
}

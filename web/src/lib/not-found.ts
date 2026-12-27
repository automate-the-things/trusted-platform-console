/**
 * isNotFound reports whether an SDK error is a miss: the HTTP 404 status, or
 * the NOT_FOUND code when no status came with it. The message text never
 * decides, so a 500 or 503 whose message says "not found" stays a failure.
 *
 * An SDK error is a plain object, not an Error, so this reads its fields
 * rather than testing `instanceof`.
 */
export function isNotFound(err: unknown): boolean {
  if (err === null || typeof err !== 'object') return false;
  const { status, code } = err as { status?: unknown; code?: unknown };
  if (typeof status === 'number') return status === 404;
  return code === 'NOT_FOUND';
}

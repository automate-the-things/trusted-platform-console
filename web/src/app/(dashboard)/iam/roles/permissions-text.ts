/**
 * The role forms take permissions as comma-separated text: the pinned SDK
 * has no call that lists the permissions a server knows, so there is no
 * catalogue to choose from. The new-role and the role-edit forms share this
 * parsing so that both send the same list for the same text.
 */

/** Splits the text at commas, trims each entry, and drops empty and repeated entries. */
export function parsePermissions(text: string): string[] {
  const seen = new Set<string>();
  for (const entry of text.split(',')) {
    const permission = entry.trim();
    if (permission.length > 0) {
      seen.add(permission);
    }
  }
  return [...seen];
}

/** The text a permissions field shows for a list. */
export function formatPermissions(permissions: readonly string[]): string {
  return permissions.join(', ');
}

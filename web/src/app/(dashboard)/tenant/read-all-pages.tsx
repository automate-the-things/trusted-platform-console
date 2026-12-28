import { AlertCircle, RefreshCw } from "lucide-react";
import type { ApiResponse } from "trusted-platform-sdk";
import { Button } from "@/components/ui/button";

// #27: the members and invitations pages read their list page by page, so
// no entry beyond the first page is missing without a word.

/** Entries asked for per page. */
export const PAGE_SIZE = 100;
/** Pages read at most; a longer list is shown as not complete. */
export const MAX_PAGES = 50;

/** A list read page by page. `incomplete` says why entries may be missing. */
export interface AllPages<T> {
  items: T[];
  incomplete?: string;
}

/** One page as the server answered it. */
export interface ListPage<T> {
  items?: T[];
  /** The number of entries in the whole list, when the server sends one. */
  total?: number;
}

/** The server's list total: `total`, else `pagination.totalItems`. */
export function listTotal(data: { total?: number; pagination?: { totalItems?: number } }): number | undefined {
  if (typeof data.total === "number") return data.total;
  if (typeof data.pagination?.totalItems === "number") return data.pagination.totalItems;
  return undefined;
}

function reasonOf(err: unknown): string {
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string" && err.message) {
    return err.message;
  }
  return "no reason given";
}

/**
 * Reads every page of a list. The list is complete when the server's total is
 * reached or, without a total, when a page comes back empty. Entries are
 * matched by id, so a server that sends a page again adds no row twice and
 * ends the read. A refused first page is returned as it came; a later page
 * that is refused, or a list that ends early, keeps what was read and says so.
 */
export async function readAllPages<T extends { id?: string }, R>(
  readPage: (page: number, pageSize: number) => Promise<ApiResponse<R>>,
  pick: (data: R) => ListPage<T>,
): Promise<ApiResponse<AllPages<T>>> {
  const items: T[] = [];
  const seen = new Set<string>();
  const partial = (incomplete: string): ApiResponse<AllPages<T>> => ({
    success: true,
    data: { items, incomplete },
  });

  for (let page = 1; page <= MAX_PAGES; page++) {
    let res: ApiResponse<R>;
    try {
      res = await readPage(page, PAGE_SIZE);
    } catch (err) {
      if (page === 1) throw err;
      return partial(`page ${page} could not be read: ${reasonOf(err)}`);
    }
    if (!res.success || res.error !== undefined || res.data === undefined || res.data === null) {
      if (page === 1) return { success: res.success, error: res.error };
      return partial(`page ${page} was refused: ${reasonOf(res.error)}`);
    }

    const { items: pageItems = [], total } = pick(res.data);
    let added = 0;
    for (const item of pageItems) {
      if (item.id) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
      }
      items.push(item);
      added += 1;
    }

    if (total !== undefined && items.length >= total) return { success: true, data: { items } };
    if (pageItems.length === 0) {
      if (total === undefined) return { success: true, data: { items } };
      return partial(`the server ended the list after ${items.length} of ${total} entries`);
    }
    if (added === 0) return partial(`the server answered page ${page} with entries already read`);
  }
  return partial(`reading stopped after ${MAX_PAGES} pages`);
}

/** The count as a total, or "At least N" when the list is not complete. */
export function countLabel(count: number, incomplete: string | undefined): string {
  return incomplete ? `At least ${count}` : String(count);
}

/** Says that the list shown is not complete and why, with a Retry. */
export function IncompleteListNotice({
  what,
  reason,
  onRetry,
}: {
  what: string;
  reason: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="status"
      data-testid="list-incomplete"
      className="flex items-center justify-between gap-4 rounded-md border border-destructive/50 p-3 text-sm"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 text-destructive" />
        <span>
          The list of {what} is not complete: {reason}.
        </span>
      </div>
      <Button onClick={onRetry} variant="outline" size="sm">
        <RefreshCw className="h-4 w-4 mr-2" />
        Retry
      </Button>
    </div>
  );
}

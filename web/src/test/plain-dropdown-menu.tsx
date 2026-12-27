import type { ReactNode } from 'react';

// A stand-in for @/components/ui/dropdown-menu: every menu renders its items
// at once, without opening, so a table test can find each row's items by
// role. An item is a button that calls onSelect on a click, as Radix does,
// and withholds it when the item is disabled.
//
// Use it from a test with:
//   vi.mock('@/components/ui/dropdown-menu', () => import('@/test/plain-dropdown-menu'));

function Plain({ children }: { children?: ReactNode }) {
  return <div>{children}</div>;
}

export const DropdownMenu = Plain;
export const DropdownMenuContent = Plain;
export const DropdownMenuGroup = Plain;
export const DropdownMenuLabel = Plain;
export const DropdownMenuTrigger = Plain;

export function DropdownMenuSeparator() {
  return <hr />;
}

export function DropdownMenuItem({
  children,
  onSelect,
  onClick,
  disabled,
  title,
  ...rest
}: {
  children?: ReactNode;
  onSelect?: () => void;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
} & Record<string, unknown>) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={title}
      data-capability-op={rest['data-capability-op'] as string | undefined}
      data-capability-enabled={rest['data-capability-enabled'] as string | undefined}
      onClick={() => {
        if (disabled) return;
        onSelect?.();
        onClick?.();
      }}
    >
      {children}
    </button>
  );
}

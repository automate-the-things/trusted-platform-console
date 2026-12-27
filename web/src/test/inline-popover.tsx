import { cloneElement, createContext, useContext, type ReactElement, type ReactNode } from 'react';

// A stand-in for @/components/ui/popover: Radix's popover positions itself
// with floating-ui, which keeps jsdom busy for seconds per test. This one
// honours open / onOpenChange, opens from its trigger's click and renders its
// content inline while open.
//
// Use it from a test with:
//   vi.mock('@/components/ui/popover', () => import('@/test/inline-popover'));

const Ctx = createContext<{ open: boolean; onOpenChange: (open: boolean) => void }>({
  open: false,
  onOpenChange: () => {},
});

export function Popover({
  open,
  onOpenChange,
  children,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: ReactNode;
}) {
  return <Ctx.Provider value={{ open: !!open, onOpenChange: onOpenChange ?? (() => {}) }}>{children}</Ctx.Provider>;
}

export function PopoverTrigger({ children }: { children: ReactElement<{ onClick?: () => void }>; asChild?: boolean }) {
  const ctx = useContext(Ctx);
  return cloneElement(children, { onClick: () => ctx.onOpenChange(!ctx.open) });
}

export function PopoverContent({ children }: { children?: ReactNode } & Record<string, unknown>) {
  const ctx = useContext(Ctx);
  return ctx.open ? <div role="group">{children}</div> : null;
}

export function PopoverAnchor({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

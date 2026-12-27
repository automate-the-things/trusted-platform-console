// Shared stand-ins for the IAM list pages' bulk delete tests: a table that
// renders only its bulk action buttons, each acting on every row it was given.
import type { ReactNode } from 'react';

interface MockAction {
  label: string;
  onClick: (arg: unknown) => void;
}

export function MockDataTable({ data, bulkActions }: { data: unknown[]; bulkActions?: MockAction[] }): ReactNode {
  return (
    <div>
      {(bulkActions ?? []).map((a) => (
        <button key={a.label} onClick={() => a.onClick(data)}>
          {a.label}
        </button>
      ))}
    </div>
  );
}

export function MockRowActions(): ReactNode {
  return null;
}

// What the SDK answers: a refusal is success=false with an error, not a throw.
export const refused = { success: false, error: { code: 'forbidden', message: 'denied' } };
export const accepted = { success: true, data: {} };

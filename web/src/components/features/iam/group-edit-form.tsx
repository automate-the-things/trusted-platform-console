'use client';

import { useState } from 'react';

import { Button, Input, Label } from '@/components/ui';
import { Textarea } from '@/components/ui/textarea';
import { Gated } from '@/components/features/capabilities/gated';

/** The fields a group save changes; a field left out stays as it is. */
export interface GroupEditChanges {
  name?: string;
  description?: string;
}

export interface GroupEditFormProps {
  /** The group's saved name. */
  name: string;
  /** The group's saved description ('' when it has none). */
  description: string;
  /** True while the update request is in flight. */
  saving: boolean;
  /** Called with only the changed, trimmed fields when Save is clicked. */
  onSave: (changes: GroupEditChanges) => void;
  /**
   * Set when the server does not offer the update (a 501, or a 503 with
   * SERVICE_NOT_CONFIGURED): Save stays disabled with this reason.
   */
  unavailableReason?: string | undefined;
  /** The server's reason for the last refused save, shown under the form. */
  error?: string | undefined;
}

/** The server's op the group Save button performs (#11). */
export const UPDATE_GROUP_OP = 'PUT /api/v1/iam/tenants/{tenant}/groups/{id}';

/**
 * GroupEditForm edits an IAM group's name and description. Save stays
 * disabled while nothing changed or the name is blank. The typed text is
 * kept until the saved values change, so a refused save loses nothing.
 */
export function GroupEditForm({
  name,
  description,
  saving,
  onSave,
  unavailableReason,
  error,
}: GroupEditFormProps) {
  const [draftName, setDraftName] = useState(name);
  const [draftDescription, setDraftDescription] = useState(description);
  const [saved, setSaved] = useState({ name, description });

  // Reset the drafts when the saved values change (React's "adjust state on
  // a prop change" pattern; no effect needed).
  if (saved.name !== name || saved.description !== description) {
    setSaved({ name, description });
    setDraftName(name);
    setDraftDescription(description);
  }

  const trimmedName = draftName.trim();
  const trimmedDescription = draftDescription.trim();
  const changes: GroupEditChanges = {};
  if (trimmedName !== name.trim()) changes.name = trimmedName;
  if (trimmedDescription !== description.trim()) changes.description = trimmedDescription;
  const blocked = trimmedName === '' || Object.keys(changes).length === 0;

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked && !saving && !unavailableReason) onSave(changes);
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="group-edit-name">Group name</Label>
        <Input
          id="group-edit-name"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="group-edit-description">Description</Label>
        <Textarea
          id="group-edit-description"
          value={draftDescription}
          onChange={(e) => setDraftDescription(e.target.value)}
        />
      </div>
      <Gated op={UPDATE_GROUP_OP} unavailableReason={unavailableReason}>
        <Button type="submit" disabled={blocked || saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </Gated>
      {unavailableReason && (
        <p data-testid="group-edit-unavailable" className="text-sm text-muted-foreground">
          {unavailableReason}
        </p>
      )}
      {error && (
        <p data-testid="group-edit-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

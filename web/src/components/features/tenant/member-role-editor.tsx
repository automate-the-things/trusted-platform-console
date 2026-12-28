"use client";

import * as React from "react";
import { Check, ChevronsUpDown, CircleDashed, Crown, Shield, User, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Gated } from "@/components/features/capabilities/gated";
import { useCapabilities } from "@/hooks/use-capabilities";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { TenantRole } from "@/types/tenant";

interface MemberRoleEditorProps {
  /** null: the member has no role (#27). */
  currentRole: TenantRole | null;
  disabled?: boolean;
  onRoleChange: (role: TenantRole) => void;
}

const roleConfig: Record<TenantRole, { label: string; description: string; icon: typeof Crown }> = {
  owner: {
    label: "Owner",
    description: "Full access to all settings",
    icon: Crown,
  },
  admin: {
    label: "Admin",
    description: "Can manage members and settings",
    icon: Shield,
  },
  member: {
    label: "Member",
    description: "Basic access to resources",
    icon: User,
  },
  viewer: {
    label: "Viewer",
    description: "Read-only access to resources",
    icon: Eye,
  },
};

const roles: TenantRole[] = ["owner", "admin", "member", "viewer"];

/** A tenant may define roles beyond the four built-in ones; those show by name. */
function roleDisplay(role: string | null): { label: string; icon: typeof Crown } {
  // #27: a member without a role is shown as one, with a neutral icon.
  if (role === null) {
    return { label: "No role", icon: CircleDashed };
  }
  if (Object.prototype.hasOwnProperty.call(roleConfig, role)) {
    return roleConfig[role as TenantRole];
  }
  return { label: role, icon: User };
}

/** The tenant role assign op the role control calls (#2033). */
const ASSIGN_ROLE_OP = "POST /api/v1/iam/tenants/{tenant}/users/{id}/roles/{role}";

export function MemberRoleEditor({
  currentRole,
  disabled,
  onRoleChange,
}: MemberRoleEditorProps) {
  const [open, setOpen] = React.useState(false);
  // The trigger's Slot lets the button's own disabled win, so it reads the gate too.
  const canAssign = useCapabilities().capability(ASSIGN_ROLE_OP).enabled;
  // #27: the control shows only the role it is given. The page may resolve a
  // role ID to its name after the first render, refetch the member after a
  // change, or leave it as it was when the server refuses one.
  const selectedRole = currentRole;

  const handleRoleSelect = (role: TenantRole) => {
    onRoleChange(role);
    setOpen(false);
  };

  const { label: currentLabel, icon: CurrentIcon } = roleDisplay(selectedRole);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* #2033: Gated sets disabled and title on the trigger, which passes them to the button. */}
      <Gated op={ASSIGN_ROLE_OP}>
        <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Select role"
          className="w-[180px] justify-between"
          disabled={disabled || !canAssign}
        >
          <span className="flex items-center gap-2">
            <CurrentIcon className="h-4 w-4" />
            {currentLabel}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
        </PopoverTrigger>
      </Gated>
      <PopoverContent className="w-[240px] p-0" align="start">
        <Command>
          <CommandList>
            <CommandEmpty>No role found.</CommandEmpty>
            <CommandGroup>
              {roles.map((role) => {
                const Icon = roleConfig[role].icon;
                return (
                  <CommandItem
                    key={role}
                    selected={selectedRole === role}
                    onSelect={() => handleRoleSelect(role)}
                  >
                    <div className="flex items-start gap-3 flex-1">
                      <Icon className="h-4 w-4 mt-0.5" />
                      <div className="flex-1 space-y-1">
                        <p className="text-sm font-medium leading-none">
                          {roleConfig[role].label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {roleConfig[role].description}
                        </p>
                      </div>
                    </div>
                    <Check
                      className={cn(
                        "ml-2 h-4 w-4",
                        selectedRole === role ? "opacity-100" : "opacity-0"
                      )}
                    />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

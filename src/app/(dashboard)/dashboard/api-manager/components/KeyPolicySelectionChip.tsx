"use client";

import Button from "@/shared/components/Button";
import Icon from "@/shared/components/Icon";

type Props = {
  label: string;
  removeLabel: string;
  onRemove: () => void;
};

export default function KeyPolicySelectionChip({ label, removeLabel, onRemove }: Props) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface border border-border text-xs font-mono">
      {label}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="h-4 w-4 p-0 text-text-muted hover:text-error"
        onClick={onRemove}
        aria-label={removeLabel}
      >
        <Icon name="close" size={12} />
      </Button>
    </span>
  );
}

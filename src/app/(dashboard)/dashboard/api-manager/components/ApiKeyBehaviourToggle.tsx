"use client";

import Card from "@/shared/components/Card";
import Toggle from "@/shared/components/Toggle";

interface ApiKeyBehaviourToggleProps {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
  className?: string;
}

export function ApiKeyBehaviourToggle({
  label,
  description,
  checked,
  onToggle,
  className,
}: ApiKeyBehaviourToggleProps) {
  return (
    <Card.Section className="flex items-start justify-between gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-text-main">{label}</p>
        <p className="text-xs text-text-muted">{description}</p>
      </div>
      <Toggle
        size="sm"
        className={className}
        checked={checked}
        onChange={onToggle}
        ariaLabel={label}
      />
    </Card.Section>
  );
}

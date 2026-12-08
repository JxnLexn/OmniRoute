"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@omniroute/ui-kit/popover";
import Button from "@/shared/components/Button";
import Checkbox from "@/shared/components/Checkbox";

type Props = {
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  labels: Record<string, string>;
  allLabel: string;
  ariaLabel: string;
};

export default function ProviderFilter({
  options,
  value,
  onChange,
  labels,
  allLabel,
  ariaLabel,
}: Props) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={ariaLabel}
        className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-main"
      >
        {value.length ? value.map((id) => labels[id] || id).join(", ") : allLabel}
      </PopoverTrigger>
      <PopoverContent
        aria-label={ariaLabel}
        className="max-h-72 w-72 max-w-[80vw] overflow-y-auto overscroll-contain rounded-lg border border-border bg-surface p-2 shadow-lg"
      >
        <Button
          variant="ghost"
          size="sm"
          type="button"
          onClick={() => onChange([])}
          className="w-full rounded px-2 py-2 text-left text-sm text-primary hover:bg-bg"
        >
          {allLabel}
        </Button>
        {options.map((id) => (
          <Checkbox
            key={id}
            className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 text-sm text-text-main hover:bg-bg"

            label={labels[id] || id}
            checked={value.includes(id)}
            onChange={(event) =>
              onChange(event.target.checked ? [...value, id] : value.filter((item) => item !== id))
            }
          />
        ))}
      </PopoverContent>
    </Popover>
  );
}

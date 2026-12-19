"use client";

import Button from "./Button";

interface ImportActionsProps {
  error: string | null;
  disabled: boolean;
  submitLabel: string;
  cancelLabel: string;
  onSubmit: () => void;
  onCancel: () => void;
}

export default function ImportActions({
  error,
  disabled,
  submitLabel,
  cancelLabel,
  onSubmit,
  onCancel,
}: ImportActionsProps) {
  return (
    <>
      {error && (
        <div className="bg-error/10 p-3 rounded-lg border border-error/30">
          <p className="text-sm text-error">{error}</p>
        </div>
      )}

      <div className="flex gap-2">
        <Button onClick={onSubmit} fullWidth disabled={disabled}>
          {submitLabel}
        </Button>
        <Button onClick={onCancel} variant="ghost" fullWidth>
          {cancelLabel}
        </Button>
      </div>
    </>
  );
}

"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/shared/components";

interface ServiceStartStopControlsProps {
  running: boolean;
  busy: boolean;
  pending: string | null;
  error: string | null;
  action: (verb: "start" | "stop") => void;
  children?: ReactNode;
}

export function ServiceStartStopControls({
  running,
  busy,
  pending,
  error,
  action,
  children,
}: ServiceStartStopControlsProps) {
  const t = useTranslations("embeddedServices");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy || running} onClick={() => action("start")}>
          {pending === "start" ? t("starting") : t("start")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !running}
          onClick={() => action("stop")}
        >
          {pending === "stop" ? t("stopping") : t("stop")}
        </Button>
        {children}
      </div>
      {error && <p className="text-xs text-error">{error}</p>}
    </div>
  );
}

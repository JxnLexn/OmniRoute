"use client";

import Card from "@/shared/components/Card";
import Button from "@/shared/components/Button";
import Icon from "@/shared/components/Icon";

import { useTranslations } from "next-intl";
import { ApiKeyBehaviourToggle } from "@/app/(dashboard)/dashboard/api-manager/components/ApiKeyBehaviourToggle";
import { ApiKeyCompressionToggle } from "@/app/(dashboard)/dashboard/api-manager/components/ApiKeyCompressionToggle";
import { ChaosModeAccessToggle } from "@/app/(dashboard)/dashboard/api-manager/components/ChaosModeAccessToggle";
import { BypassProviderQuotaToggle } from "@/app/(dashboard)/dashboard/api-manager/components/BypassProviderQuotaToggle";
import type { ApiKeyAccessFormState, StreamDefaultMode } from "../useApiKeyAccessForm";
import TabErrorList from "./TabErrorList";
import { KeyCompressionEnginePicker } from "./KeyCompressionEnginePicker";

interface BehaviourTabProps {
  formState: ApiKeyAccessFormState;
  setNoLog: (enabled: boolean) => void;
  setAutoResolve: (enabled: boolean) => void;
  setStreamDefaultMode: (mode: StreamDefaultMode) => void;
  setCompressionEnabled: (enabled: boolean) => void;
  setCompressionEngines: (engines: ApiKeyAccessFormState["compressionEngines"]) => void;
  setChaosModeEnabled: (enabled: boolean) => void;
  setAllowUsageCommand: (enabled: boolean) => void;
  setBypassProviderQuotaPolicyEnabled: (enabled: boolean) => void;
  errors?: string[];
}

type BehaviourSectionProps<K extends keyof BehaviourTabProps> = Pick<
  BehaviourTabProps,
  "formState" | K
>;

function StreamDefaultModeSelector({
  formState,
  setStreamDefaultMode,
}: BehaviourSectionProps<"setStreamDefaultMode">) {
  const t = useTranslations("apiManager");

  return (
    <Card.Section className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
      <div className="flex flex-col gap-1 min-w-0">
        <p className="text-sm font-medium text-text-main">{t("streamDefaultMode")}</p>
        <p className="text-xs text-text-muted">{t("streamDefaultModeDesc")}</p>
      </div>
      <div className="flex gap-1 p-0.5 bg-surface rounded-md shrink-0 w-full sm:w-auto">
        <Button
          size="sm"
          variant={formState.streamDefaultMode === "legacy" ? "primary" : "ghost"}
          aria-pressed={formState.streamDefaultMode === "legacy"}
          onClick={() => setStreamDefaultMode("legacy")}
          className="gap-1.5 text-xs flex-1 sm:flex-none justify-center"
        >
          <Icon name="settings_backup_restore" size={14} />
          {t("streamDefaultLegacy")}
        </Button>
        <Button
          size="sm"
          variant={formState.streamDefaultMode === "json" ? "primary" : "ghost"}
          aria-pressed={formState.streamDefaultMode === "json"}
          onClick={() => setStreamDefaultMode("json")}
          className="gap-1.5 text-xs flex-1 sm:flex-none justify-center"
        >
          <Icon name="data_object" size={14} />
          {t("streamDefaultJson")}
        </Button>
      </div>
    </Card.Section>
  );
}

export default function BehaviourTab({
  formState,
  setNoLog,
  setAutoResolve,
  setStreamDefaultMode,
  setCompressionEnabled,
  setCompressionEngines,
  setChaosModeEnabled,
  setAllowUsageCommand,
  setBypassProviderQuotaPolicyEnabled,
  errors,
}: BehaviourTabProps) {
  const t = useTranslations("apiManager");

  return (
    <div className="flex flex-col gap-5">
      <TabErrorList errors={errors} />

      {/* Privacy Toggle */}
      <ApiKeyBehaviourToggle
        label={t("noLogPayloadPrivacy")}
        description="Disable request/response payload persistence for this API key."
        className="shrink-0"
        checked={formState.noLog}
        onToggle={() => setNoLog(!formState.noLog)}
      />

      {/* Auto-Resolve Toggle */}
      <ApiKeyBehaviourToggle
        label={t("autoResolve")}
        description={t("autoResolveDesc")}
        className="shrink-0"
        checked={formState.autoResolve}
        onToggle={() => setAutoResolve(!formState.autoResolve)}
      />

      {/* Stream Default Compatibility */}
      <StreamDefaultModeSelector
        formState={formState}
        setStreamDefaultMode={setStreamDefaultMode}
      />

      {/* Prompt Compression Toggle */}
      <ApiKeyCompressionToggle
        enabled={formState.compressionEnabled}
        onToggle={() => setCompressionEnabled(!formState.compressionEnabled)}
      />
      <KeyCompressionEnginePicker
        enabled={formState.compressionEnabled}
        selection={formState.compressionEngines ?? null}
        onChange={setCompressionEngines}
      />

      {/* Chaos Mode Access Toggle */}
      <ChaosModeAccessToggle
        enabled={formState.chaosModeEnabled}
        onToggle={() => setChaosModeEnabled(!formState.chaosModeEnabled)}
      />

      {/* Local Usage Command Toggle */}
      <ApiKeyBehaviourToggle
        label={t("localUsageCommand")}
        description={t("localUsageCommandDesc")}
        className="shrink-0"
        checked={formState.allowUsageCommand}
        onToggle={() => setAllowUsageCommand(!formState.allowUsageCommand)}
      />

      {/* Advanced Provider Quota Policy Override */}
      <BypassProviderQuotaToggle
        enabled={formState.bypassProviderQuotaPolicyEnabled}
        onToggle={() =>
          setBypassProviderQuotaPolicyEnabled(!formState.bypassProviderQuotaPolicyEnabled)
        }
      />
    </div>
  );
}

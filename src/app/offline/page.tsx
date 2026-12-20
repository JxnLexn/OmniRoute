"use client";

import Icon from "@/shared/components/Icon";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { buttonVariants } from "@omniroute/ui-kit/button";
import Badge from "@/shared/components/Badge";
import Button from "@/shared/components/Button";
import SystemPageCard from "@/shared/components/SystemPageCard";
import { useTranslations } from "next-intl";

function subscribeToOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export default function OfflinePage() {
  const t = useTranslations("publicSystem");
  const isOnline = useSyncExternalStore(
    subscribeToOnline,
    () => navigator.onLine,
    () => false
  );

  return (
    <SystemPageCard
      icon="wifi_off"
      title={t("offline.title")}
      description={t("offline.description")}
      actions={
        <>
          <Button size="lg" onClick={() => window.location.reload()}>
            {t("offline.retryConnection")}
          </Button>
          <Link href="/status" className={buttonVariants({ variant: "outline", size: "lg" })}>
            {t("offline.openStatusPage")}
          </Link>
        </>
      }
    >
      <div className="mt-6" aria-live="polite">
        <Badge
          variant={isOnline ? "success" : "warning"}
          icon={<Icon name={isOnline ? "wifi" : "wifi_off"} size={16} />}
        >
          {isOnline ? t("offline.connectionRestored") : t("offline.offlineModeDetected")}
        </Badge>
      </div>
    </SystemPageCard>
  );
}

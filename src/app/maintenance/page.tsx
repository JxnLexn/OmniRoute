"use client";

// Client component: the kit `buttonVariants` lives in a "use client" module and cannot be
// called from a server component.
import Icon from "@/shared/components/Icon";
import Link from "next/link";
import { buttonVariants } from "@omniroute/ui-kit/button";
import SystemPageCard from "@/shared/components/SystemPageCard";
import { useTranslations } from "next-intl";

export default function MaintenancePage() {
  const t = useTranslations("publicSystem");

  return (
    <SystemPageCard
      icon="construction"
      title={t("maintenance.title")}
      description={t("maintenance.description")}
      actions={
        <>
          <Link href="/status" className={buttonVariants({ size: "lg" })}>
            {t("maintenance.systemStatus")}
          </Link>
          <Link
            href="/dashboard/health"
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            {t("maintenance.healthDashboard")}
          </Link>
        </>
      }
    >
      <ul className="mt-6 text-sm text-text-muted text-left rounded-card border border-border bg-bg-subtle p-4 space-y-2">
        <li className="flex items-start gap-2">
          <Icon name="info" size={16} className="text-text-muted mt-0.5" />
          {t("maintenance.suggestion1")}
        </li>
        <li className="flex items-start gap-2">
          <Icon name="info" size={16} className="text-text-muted mt-0.5" />
          {t("maintenance.suggestion2")}
        </li>
      </ul>
    </SystemPageCard>
  );
}

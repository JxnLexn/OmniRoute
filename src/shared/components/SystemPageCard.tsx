import type { ReactNode } from "react";
import Card from "./Card";
import Icon from "./Icon";
import { OmniRouteLockup } from "./OmniRouteLogo";

interface SystemPageCardProps {
  icon: string;
  title: string;
  description: string;
  children: ReactNode;
  actions: ReactNode;
}

export default function SystemPageCard({
  icon,
  title,
  description,
  children,
  actions,
}: SystemPageCardProps) {
  return (
    <main className="min-h-screen text-text-main flex items-center justify-center p-6">
      <Card padding="lg" className="w-full max-w-xl text-center">
        <div className="mb-4 flex justify-center">
          <OmniRouteLockup />
        </div>
        <Icon name={icon} size={48} className="mx-auto mb-3 text-text-muted" />
        <h1 className="ci-heading text-2xl">{title}</h1>
        <p className="mt-3 text-text-muted leading-relaxed">{description}</p>
        {children}
        <div className="mt-8 flex flex-col sm:flex-row gap-3">{actions}</div>
      </Card>
    </main>
  );
}

"use client";
import { useTranslations } from "next-intl";
import Button from "@/shared/components/Button";
import Modal from "@/shared/components/Modal";

export interface RemovalActions {
  pending: boolean;
  error: string;
  onClose: () => void;
  onConfirm: () => void;
}

export default function BudgetRemovalModal({
  title,
  message,
  confirmText,
  pending,
  error,
  onClose,
  onConfirm,
}: RemovalActions & { title: string; message: string; confirmText: string }) {
  const t = useTranslations("budgetRules");
  return (
    <Modal isOpen title={title} onClose={() => !pending && onClose()}>
      <p className="mb-4 text-sm">{message}</p>
      {error && (
        <p role="alert" className="mb-2 text-sm text-error">
          {t(`error${error}`)}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={pending} onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button variant="danger" loading={pending} onClick={onConfirm}>
          {confirmText}
        </Button>
      </div>
    </Modal>
  );
}

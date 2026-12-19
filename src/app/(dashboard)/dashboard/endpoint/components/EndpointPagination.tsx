import type { Dispatch, SetStateAction } from "react";
import Button from "@/shared/components/Button";

interface Props {
  className: string;
  offset: number;
  pageSize: number;
  total: number;
  setOffset: Dispatch<SetStateAction<number>>;
  previousLabel: string;
  nextLabel: string;
}

export default function EndpointPagination({
  className,
  offset,
  pageSize,
  total,
  setOffset,
  previousLabel,
  nextLabel,
}: Props) {
  return (
    <div className={className}>
      <Button
        size="sm"
        variant="secondary"
        disabled={offset === 0}
        onClick={() => setOffset((current) => Math.max(0, current - pageSize))}
      >
        {previousLabel}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        disabled={offset + pageSize >= total}
        onClick={() =>
          setOffset((current) => (current + pageSize < total ? current + pageSize : current))
        }
      >
        {nextLabel}
      </Button>
    </div>
  );
}

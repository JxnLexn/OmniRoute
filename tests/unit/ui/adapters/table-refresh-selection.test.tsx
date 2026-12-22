// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import DataTable, { type DataTableRow, type DataTableColumn } from "@/shared/components/DataTable";

afterEach(cleanup);

it("keeps a zero-ID selection and custom heading while refreshing reordered rows", () => {
  const rows = [
    { id: 0, name: "Alpha" },
    { id: 42, name: "Beta" },
  ];
  const props = {
    label: "Usage",
    columns: [{ key: "name", label: "Team", maxWidth: "12rem" }],
    renderHeader: (column: DataTableColumn) => <strong>{column.label} name</strong>,
    renderCell: (row: DataTableRow, column: DataTableColumn) => String(row[column.key]),
    selectedId: 0,
  };
  const view = render(<DataTable {...props} data={rows} />);
  const selected = () => view.getByRole("row", { name: "Alpha" }).getAttribute("aria-selected");
  expect(selected()).toBe("true");
  view.rerender(<DataTable {...props} data={rows} loading />);
  view.getByRole("status");
  expect(view.getByText("Alpha").closest("tr")?.getAttribute("aria-selected")).toBe("true");
  view.rerender(<DataTable {...props} data={[rows[1], rows[0]]} />);
  expect(view.queryByRole("status")).toBeNull();
  view.getByRole("columnheader", { name: "Team name" });
  expect(view.getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["Beta", "Alpha"]);
  expect(selected()).toBe("true");
  expect(view.getByRole("row", { name: "Beta" }).getAttribute("aria-selected")).toBe("false");
  expect(view.getByRole("cell", { name: "Alpha" }).style.maxWidth).toBe("12rem");
});

// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PaginationNav } from "@/components/consultations/pagination-nav";

describe("PaginationNav", () => {
  it("renders nothing when there are no rows", () => {
    const { container } = render(
      <PaginationNav page={1} totalPages={1} total={0} pageSize={25} basePath="/admin" itemLabel="person" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("uses the irregular plural label and builds filter-preserving links", () => {
    const hrefForPage = vi.fn(
      (page: number) => `/admin/people?scope=all&q=Mia&page=${page}`,
    );
    render(
      <PaginationNav
        page={2}
        totalPages={3}
        total={55}
        pageSize={25}
        itemLabel="person"
        itemLabelPlural="people"
        hrefForPage={hrefForPage}
      />,
    );

    expect(screen.getByText(/Showing/)).toHaveTextContent(
      "Showing 26–50 of 55 people",
    );
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/admin/people?scope=all&q=Mia&page=1",
    );
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/admin/people?scope=all&q=Mia&page=3",
    );
    expect(hrefForPage).toHaveBeenCalledWith(1);
    expect(hrefForPage).toHaveBeenCalledWith(3);
  });

  it("keeps singular copy and omits page controls for a single page", () => {
    render(
      <PaginationNav
        page={1}
        totalPages={1}
        total={1}
        pageSize={25}
        basePath="/admin/audit"
        itemLabel="event"
      />,
    );

    expect(screen.getByText(/Showing/)).toHaveTextContent(
      "Showing 1–1 of 1 event",
    );
    expect(screen.queryByRole("button", { name: "Previous" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
  });

  it("disables Previous on the first page and Next on the last page", () => {
    const { rerender } = render(
      <PaginationNav
        page={1}
        totalPages={2}
        total={30}
        pageSize={25}
        basePath="/admin/audit"
        itemLabel="event"
      />,
    );
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute(
      "href",
      "/admin/audit?page=2",
    );

    rerender(
      <PaginationNav
        page={2}
        totalPages={2}
        total={30}
        pageSize={25}
        basePath="/admin/audit"
        itemLabel="event"
      />,
    );
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute(
      "href",
      "/admin/audit?page=1",
    );
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByText(/Showing/)).toHaveTextContent(
      "Showing 26–30 of 30 events",
    );
  });
});

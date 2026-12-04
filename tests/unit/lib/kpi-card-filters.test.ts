import {
  applyKpiCardFilter,
  kpiFilterHref,
  parseKpiCardFilter,
  parseKpiStatusParam,
  withKpiStatusParam,
} from "@/lib/kpi-cards/status-filter";

describe("parseKpiStatusParam", () => {
  it("accepts plain status codes", () => {
    expect(parseKpiStatusParam("PENDING_TL")).toBe("PENDING_TL");
    expect(parseKpiStatusParam(" pending_cs ")).toBe("pending_cs");
    expect(parseKpiStatusParam(["DIT", "STK"])).toBe("DIT");
  });

  it("ignores empty or unsafe values", () => {
    expect(parseKpiStatusParam(undefined)).toBeUndefined();
    expect(parseKpiStatusParam("")).toBeUndefined();
    expect(parseKpiStatusParam("a b")).toBeUndefined();
    expect(parseKpiStatusParam("x".repeat(65))).toBeUndefined();
    expect(parseKpiStatusParam("<script>")).toBeUndefined();
  });
});

describe("withKpiStatusParam", () => {
  it("sets, replaces, and clears the status", () => {
    expect(withKpiStatusParam("/logistics/pickups", "DIT")).toBe("/logistics/pickups?status=DIT");
    expect(withKpiStatusParam("/x?q=a&status=OLD", "NEW")).toBe("/x?q=a&status=NEW");
    expect(withKpiStatusParam("/x?q=a&status=OLD", null)).toBe("/x?q=a");
    expect(withKpiStatusParam("/x?status=OLD", undefined)).toBe("/x");
  });
});

describe("kpiFilterHref", () => {
  it("keeps other params, drops the page, and sets the filter", () => {
    expect(
      kpiFilterHref("/inventory/serial-numbers", { page: "3", q: "abc", status: "active" }, "inactive"),
    ).toBe("/inventory/serial-numbers?q=abc&status=inactive");
  });

  it("clears the filter", () => {
    expect(kpiFilterHref("/r", { status: "pending", limit: "50" }, undefined)).toBe("/r?limit=50");
  });

  it("supports another param name", () => {
    expect(kpiFilterHref("/logs", { type: "sold", dir: "asc" }, "counted", "type")).toBe(
      "/logs?dir=asc&type=counted",
    );
  });
});

describe("applyKpiCardFilter", () => {
  const items = [
    { key: "total", label: "Total", value: 3 },
    { key: "active", label: "Active", value: 2 },
    { key: "linked", label: "Linked", value: 9 },
  ];
  const hrefFor = (value: string | undefined) => (value ? `/s?status=${value}` : "/s");

  it("links filter cards and marks the total card when nothing is selected", () => {
    const result = applyKpiCardFilter(items, { selected: undefined, filterKeys: ["active"], hrefFor });
    expect(result[0]).toMatchObject({ href: "/s", selected: true });
    expect(result[1]).toMatchObject({ href: "/s?status=active", selected: false });
    expect(result[2]).toEqual(items[2]);
  });

  it("clicking the selected card again clears the filter", () => {
    const result = applyKpiCardFilter(items, { selected: "active", filterKeys: ["active"], hrefFor });
    expect(result[0]).toMatchObject({ selected: false });
    expect(result[1]).toMatchObject({ href: "/s", selected: true });
  });
});

describe("parseKpiCardFilter", () => {
  it("only accepts listed keys", () => {
    expect(parseKpiCardFilter("main", ["main", "aor"] as const)).toBe("main");
    expect(parseKpiCardFilter("other", ["main", "aor"] as const)).toBeUndefined();
    expect(parseKpiCardFilter(undefined, ["main"] as const)).toBeUndefined();
  });
});

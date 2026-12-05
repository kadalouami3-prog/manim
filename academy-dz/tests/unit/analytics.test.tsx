import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BarList, ColumnChart, Delta, niceMax, percentChange } from "@/components/analytics/charts";
import { bucketLabels, localName, parsePeriod, toColumns } from "@/lib/data/analytics";

describe("analytics helpers", () => {
  it("rounds axis maxima to clean values", () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(12)).toBe(20);
    expect(niceMax(180)).toBe(200);
    expect(niceMax(4500)).toBe(5000);
  });

  it("computes the change against the previous period", () => {
    expect(percentChange(12, 10)).toBe(20);
    expect(percentChange(5, 10)).toBe(-50);
    expect(percentChange(5, 0)).toBeNull();
  });

  it("only accepts the supported periods", () => {
    expect(parsePeriod("7")).toBe(7);
    expect(parsePeriod("90")).toBe(90);
    expect(parsePeriod("12")).toBe(30);
    expect(parsePeriod(undefined)).toBe(30);
    expect(parsePeriod(["7", "90"])).toBe(7);
  });

  it("picks the curriculum name of the interface language", () => {
    const row = { name_ar: "السنة الثالثة ثانوي", name_fr: "3e AS", name_en: null };
    expect(localName(row, "ar")).toBe("السنة الثالثة ثانوي");
    expect(localName(row, "fr")).toBe("3e AS");
    expect(localName(row, "en")).toBe("3e AS");
  });

  it("labels days and weeks in Algiers time", () => {
    expect(bucketLabels("fr", "2026-12-05", "day", (d) => `S ${d}`).long).toBe("5 décembre 2026");
    expect(bucketLabels("fr", "2026-12-05", "week", (d) => `Semaine du ${d}`).short).toMatch(/^Semaine du 5 déc/);
    const cols = toColumns([{ start: "2026-12-05", n: 1200 }], (p) => p.n, { locale: "en", bucket: "day", weekOf: (d) => d, unit: (v) => `${v} DZD` });
    expect(cols[0]).toMatchObject({ value: 1200, display: "1,200 DZD", description: "5 December 2026: 1,200 DZD" });
  });
});

describe("analytics charts", () => {
  it("draws one column per point, with values for screen readers and empty days drawing nothing", () => {
    const points = [
      { key: "a", axisLabel: "1 déc", description: "1 décembre : 4", value: 4, display: "4" },
      { key: "b", axisLabel: "2 déc", description: "2 décembre : 0", value: 0, display: "0" },
    ];
    const { container } = render(<ColumnChart points={points} label="Inscriptions" maxLabel={(m) => String(m)} />);
    expect(screen.getByRole("list", { name: "Inscriptions" }).children).toHaveLength(2);
    expect(screen.getByText("1 décembre : 4")).toBeInTheDocument();
    const bars = container.querySelectorAll("li > span.bg-primary");
    expect((bars[0] as HTMLElement).style.height).toBe("80%"); // 4 of an axis rounded up to 5
    expect((bars[1] as HTMLElement).style.height).toBe("0px");
  });

  it("shows bar values and a comparison that does not rely on colour", () => {
    render(<BarList label="Par niveau" rows={[{ key: "x", name: "3AS", value: 10, display: "10" }]} />);
    expect(screen.getByText("3AS")).toBeInTheDocument();
    render(<Delta change={-25} label={(p) => `${p} % vs précédente`} />);
    expect(screen.getByText("-25 % vs précédente")).toBeInTheDocument();
    render(<Delta change={12} label={(p) => `${p} % vs précédente`} />);
    expect(screen.getByText("+12 % vs précédente")).toBeInTheDocument();
  });
});

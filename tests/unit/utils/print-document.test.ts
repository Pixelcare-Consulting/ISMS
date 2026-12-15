import { letterheadHtml, printableLetterhead, printDocumentHtml } from "@/utils/print-document";
import { splitDocumentHeader } from "@/features/tenants/types/tenant-branding";

const letterhead = {
  logo: "data:image/webp;base64,AAAA",
  companyName: "Acme <Corp>",
  headerName: null,
  lines: ["Lot 2 Block 1-A, Pasig City", "Tel. No.: 8875-5555 / Fax No.: 8835-6710"],
};

describe("letterheadHtml", () => {
  it("prints the logo beside each contact line", () => {
    const html = letterheadHtml(letterhead);
    expect(html).toContain('<img src="data:image/webp;base64,AAAA" alt="Acme &lt;Corp&gt;" />');
    expect(html).toContain("<p>Lot 2 Block 1-A, Pasig City</p><p>Tel. No.: 8875-5555 / Fax No.: 8835-6710</p>");
  });

  it("falls back to the company name when there is no logo", () => {
    const html = letterheadHtml({ ...letterhead, logo: null });
    expect(html).not.toContain("<img");
    expect(html).toContain('<div class="company-name">Acme &lt;Corp&gt;</div>');
  });

  it("prints the header company name once, above the lines beside a logo", () => {
    const html = letterheadHtml({ ...letterhead, companyName: "Elgrade Incorporated", headerName: "Elgrade Incorporated" });
    expect(html).toContain('<div class="contact"><p class="contact-name">Elgrade Incorporated</p><p>Lot 2 Block 1-A');
    expect(html).not.toContain('class="company-name"');
  });

  it("prints the header company name in place of a missing logo, without repeating it", () => {
    const html = letterheadHtml({
      ...letterhead,
      logo: null,
      companyName: "Finden Technologies Inc.",
      headerName: "Finden Technologies Inc.",
    });
    expect(html).toContain('<div class="company-name">Finden Technologies Inc.</div>');
    expect(html).not.toContain("contact-name");
  });

  it("prints a header with only a company name", () => {
    expect(printableLetterhead({ logo: null, companyName: "Acme", headerName: " Acme ", lines: [] })).toEqual({
      logo: null,
      companyName: "Acme",
      headerName: "Acme",
      lines: [],
    });
  });

  it("prints no header when the tenant has neither logo nor lines", () => {
    expect(letterheadHtml({ logo: null, companyName: "Acme", headerName: " ", lines: ["  "] })).toBe("");
    expect(letterheadHtml(null)).toBe("");
  });
});

describe("printableLetterhead", () => {
  it("drops blank lines and keeps the logo and name", () => {
    expect(printableLetterhead({ ...letterhead, lines: [" A ", "  ", "B"] })).toEqual({
      ...letterhead,
      lines: ["A", "B"],
    });
  });

  it("is null when there is nothing to print", () => {
    expect(printableLetterhead({ logo: null, companyName: "Acme", headerName: null, lines: [" "] })).toBeNull();
    expect(printableLetterhead(null)).toBeNull();
  });
});

describe("printDocumentHtml", () => {
  it("uses Ubuntu with a plain sans-serif fallback", () => {
    const html = printDocumentHtml({ title: "Slip", styles: "", body: "" });
    expect(html).toContain("family=Ubuntu");
    expect(html).toContain('font-family: "Ubuntu", Arial, Helvetica, sans-serif');
    expect(html).not.toContain("Georgia");
  });
});

describe("splitDocumentHeader", () => {
  it("keeps trimmed, non-blank lines", () => {
    expect(splitDocumentHeader(" Line 1 \r\n\n  \nLine 2")).toEqual(["Line 1", "Line 2"]);
    expect(splitDocumentHeader(null)).toEqual([]);
  });
});

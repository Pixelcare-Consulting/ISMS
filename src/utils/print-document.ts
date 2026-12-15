/** Company header printed at the top of every slip. */
export interface PrintLetterhead {
  /** Company Settings logo, a data URL. */
  logo: string | null;
  /** The header's company name, else the tenant name. Alt text, no-logo mark and document copy. */
  companyName: string;
  /** Company name set on the header, printed above the lines. Null prints no name line. */
  headerName: string | null;
  /** Free text from Company Settings, one printed line each (address, phone, fax). */
  lines: string[];
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Ubuntu is the client's document font. Offline or blocked, slips fall back to Arial. */
const PRINT_FONT_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com" />' +
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Ubuntu:wght@400;500;700&display=swap" />';

const BASE_STYLES = `
    body { font-family: "Ubuntu", Arial, Helvetica, sans-serif; color: #111; margin: 24px; }
    .letterhead { display: flex; align-items: center; gap: 24px; margin-bottom: 24px; }
    .letterhead img { max-height: 64px; max-width: 220px; object-fit: contain; flex-shrink: 0; }
    .letterhead .company-name { font-size: 20px; font-weight: 700; flex-shrink: 0; }
    .letterhead .contact { flex: 1; font-size: 12px; line-height: 1.6; padding-bottom: 6px; border-bottom: 1px solid #555; }
    .letterhead .contact p { margin: 0; }
    .letterhead .contact .contact-name { font-size: 14px; font-weight: 700; }
    @media print { body { margin: 12px; } }`;

/**
 * The letterhead with blank lines dropped. Null when there is no logo, name or line, so an unset
 * tenant prints without a header. Shared by the HTML slips and the PDF documents.
 */
export function printableLetterhead(letterhead: PrintLetterhead | null): PrintLetterhead | null {
  if (!letterhead) return null;
  const lines = letterhead.lines.map((line) => line.trim()).filter(Boolean);
  const headerName = letterhead.headerName?.trim() || null;
  if (!letterhead.logo && !headerName && lines.length === 0) return null;
  return { ...letterhead, headerName, lines };
}

/**
 * Header name beside the logo: printed once, as the first contact line under a logo, or in the
 * logo's place when there is none.
 */
export function letterheadNameLine(letterhead: PrintLetterhead): string | null {
  return letterhead.logo ? letterhead.headerName : null;
}

export function letterheadHtml(input: PrintLetterhead | null): string {
  const letterhead = printableLetterhead(input);
  if (!letterhead) return "";
  const mark = letterhead.logo
    ? `<img src="${escapeHtml(letterhead.logo)}" alt="${escapeHtml(letterhead.companyName)}" />`
    : `<div class="company-name">${escapeHtml(letterhead.companyName)}</div>`;
  const nameLine = letterheadNameLine(letterhead);
  const name = nameLine ? `<p class="contact-name">${escapeHtml(nameLine)}</p>` : "";
  const contact = letterhead.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  return `<header class="letterhead">${mark}<div class="contact">${name}${contact}</div></header>`;
}

/** Full HTML page for `printHtml`, with the shared font and base styles. */
export function printDocumentHtml(input: { title: string; styles: string; body: string }): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(input.title)}</title>
  ${PRINT_FONT_LINK}
  <style>${BASE_STYLES}
${input.styles}
  </style>
</head>
<body>
${input.body}
</body>
</html>`;
}

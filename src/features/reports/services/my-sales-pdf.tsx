import { renderToBuffer } from "@react-pdf/renderer";

import { MySalesPdfDocument } from "@/features/reports/components/my-sales-pdf-document";
import type { MySalesReportDocument } from "@/features/reports/services/my-sales-report.service";

export async function renderMySalesPdf(data: MySalesReportDocument): Promise<Buffer> {
  const buffer = await renderToBuffer(<MySalesPdfDocument {...data} />);
  return Buffer.from(buffer);
}

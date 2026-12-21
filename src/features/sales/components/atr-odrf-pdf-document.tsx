import { Document, Font, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

import {
  atrModelName,
  atrValidUntil,
  formatAtrDate,
  formatOdrfDate,
  hotlineFromLetterhead,
  odrfModelCode,
  type AtrOdrfModelRef,
} from "@/features/sales/lib/atr-odrf-format";
import { printableLetterhead, type PrintLetterhead } from "@/utils/print-document";

/**
 * ATR (Authorization to Return) and ODRF (Order & Delivery Request Form), laid out after the
 * signed-off samples in docs/ (ATR Version 1, ODRF Version 2). They belong to different modules
 * and never share a document: branch and dealer initiated returns/replacements print the ATR,
 * service returns/replacements print the ODRF (Demand Planning/Logistics and Accounting copies).
 */

// Keep codes, serials and emails whole: react-pdf would otherwise hyphenate them across lines.
Font.registerHyphenationCallback((word) => [word]);

const INK = "#111";
const SHADE = "#f1f1f4";
const RULE = "#222";
const GRID = "#333";
const HEADER_FILL = "#d9d9d9";

const styles = StyleSheet.create({
  page: {
    paddingTop: 34,
    paddingBottom: 34,
    paddingHorizontal: 40,
    fontSize: 10.5,
    fontFamily: "Helvetica",
    lineHeight: 1.35,
    color: INK,
  },
  letterhead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  letterheadLogo: {
    height: 30,
    maxWidth: 140,
    objectFit: "contain",
  },
  letterheadCompanyName: {
    fontSize: 14,
    fontFamily: "Helvetica-Bold",
  },
  letterheadContactName: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
  },
  letterheadContact: {
    flexGrow: 1,
    flexShrink: 1,
    fontSize: 7.5,
    lineHeight: 1.45,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: RULE,
  },

  // ATR
  atrRefRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 26,
    marginBottom: 6,
  },
  atrRefLabel: {
    fontSize: 14,
    fontFamily: "Helvetica-Bold",
    marginRight: 10,
  },
  atrRefValue: {
    fontSize: 14,
    fontFamily: "Helvetica-Bold",
    backgroundColor: SHADE,
    paddingVertical: 2,
    paddingHorizontal: 6,
    minWidth: 250,
  },
  atrAddressBlock: {
    marginLeft: 20,
    marginBottom: 6,
  },
  atrAddressRow: {
    flexDirection: "row",
  },
  atrAddressLabel: {
    width: 52,
    paddingVertical: 3,
  },
  atrAddressValue: {
    width: 260,
    fontSize: 10,
    backgroundColor: SHADE,
    paddingVertical: 3,
    paddingHorizontal: 5,
  },
  atrRule: {
    borderBottomWidth: 1.5,
    borderBottomColor: RULE,
    marginBottom: 18,
  },
  atrTitle: {
    fontSize: 14,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    marginBottom: 16,
  },
  atrBody: {
    paddingHorizontal: 20,
  },
  atrPurpose: {
    marginBottom: 20,
  },
  atrPurposeRow: {
    flexDirection: "row",
    alignItems: "flex-end",
  },
  atrPurposeValue: {
    width: 190,
    textAlign: "center",
    borderBottomWidth: 1,
    borderBottomColor: RULE,
    paddingBottom: 1,
    marginLeft: 8,
  },
  atrSectionLabel: {
    marginBottom: 2,
  },
  atrDetailBlock: {
    marginLeft: 50,
    marginBottom: 16,
  },
  atrDetailRow: {
    flexDirection: "row",
  },
  atrDetailLabel: {
    width: 135,
    paddingVertical: 3,
  },
  atrDetailValue: {
    width: 230,
    fontSize: 10,
    backgroundColor: SHADE,
    paddingVertical: 3,
    paddingHorizontal: 5,
  },
  atrInstructionsLead: {
    marginTop: 6,
    marginBottom: 2,
  },
  atrInstruction: {
    flexDirection: "row",
    marginLeft: 6,
  },
  atrInstructionNo: {
    width: 14,
  },
  atrInstructionText: {
    flexGrow: 1,
    flexShrink: 1,
  },
  atrHotline: {
    marginTop: 16,
  },
  atrComputerGenerated: {
    marginTop: 16,
    fontSize: 8,
    fontFamily: "Helvetica-BoldOblique",
  },

  // ODRF
  odrfPage: {
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 34,
    fontFamily: "Helvetica",
    lineHeight: 1.15,
    color: INK,
  },
  odrfTitle: {
    fontSize: 12.5,
    fontFamily: "Helvetica-Bold",
    textAlign: "center",
    marginTop: 8,
    marginBottom: 6,
  },
  grid: {
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: GRID,
  },
  gridRow: {
    flexDirection: "row",
  },
  gridCell: {
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: GRID,
    paddingHorizontal: 3,
    paddingTop: 1,
    paddingBottom: 2,
    minHeight: 22,
  },
  gridLabel: {
    fontSize: 5.8,
    lineHeight: 1.2,
    textTransform: "uppercase",
  },
  gridValue: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    lineHeight: 1.2,
    marginTop: 1,
  },
  gridValueCentered: {
    textAlign: "center",
  },
  table: {
    marginTop: 9,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: GRID,
  },
  tableRow: {
    flexDirection: "row",
    minHeight: 13,
  },
  tableHeaderRow: {
    backgroundColor: HEADER_FILL,
  },
  tableCell: {
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: GRID,
    paddingHorizontal: 3,
    paddingVertical: 2,
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    lineHeight: 1.1,
  },
  tableHeaderCell: {
    fontSize: 7,
    textAlign: "center",
  },
  tableCentered: {
    textAlign: "center",
    fontFamily: "Helvetica",
  },
  colItem: { width: "35%" },
  colOrder: { width: "12.5%" },
  colApproved: { width: "12.5%" },
  colRemarks: { width: "40%" },
  signatures: {
    marginTop: 9,
  },
  signatureCell: {
    width: "25%",
    minHeight: 28,
    justifyContent: "space-between",
  },
  signatureValue: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
  },
  copyLabel: {
    fontSize: 5.5,
    textAlign: "right",
    textTransform: "uppercase",
    marginTop: 1,
  },
  copyDivider: {
    borderBottomWidth: 1.2,
    borderBottomColor: INK,
    borderStyle: "dashed",
    marginTop: 6,
    marginBottom: 12,
  },
});

export type AtrOdrfActionType = "return" | "replacement";

/** Which form the document holds: the ATR (branch, dealer initiated) or the ODRF (service). */
export type AtrOdrfForm = "ATR" | "ODRF";

/** What the ATR and ODRF print. Dates are instants; the layout writes them in Manila time. */
export type AtrOdrfPdfData = {
  form: AtrOdrfForm;
  actionType: AtrOdrfActionType;
  /** Shared by both forms: printed as ATR#… and ODRF#…. */
  controlNo: string;
  issuedAt: Date;
  /** Dealer / branch the sale was made at: "To", Dealer/Vendor and the ODRF remarks. */
  branchName: string;
  /** Delivery address. ATR uses the branch address; ODRF uses the service center and its default location. */
  branchAddress?: string | null;
  /** The person the ATR is addressed to: "Name (email)". */
  attention: string | null;
  customerName: string | null;
  customerContactNo?: string | null;
  /** The person who receives the returned / replacement unit. */
  authorizedReceiver: string | null;
  purchaseDate: Date | null;
  purchaseInvoiceNo: string;
  returnedModel: AtrOdrfModelRef | null;
  returnedSerialNo: string;
  /** Model of the replacement unit; the returned model when none was picked. */
  replacementModel?: AtrOdrfModelRef | null;
  natureOfTransaction?: string | null;
  inventoryType: string;
  refContractPo?: string | null;
  warehouseLabel?: string | null;
  specialInstructions?: string | null;
  preparedBy: string | null;
  approvedBy?: string | null;
};

/** react-pdf only decodes PNG and JPEG. A WebP logo prints the company name instead. */
function pdfLogoSource(logo: string | null): string | null {
  if (!logo) return null;
  return logo.startsWith("data:image/png") || logo.startsWith("data:image/jpeg") ? logo : null;
}

/** The company header used on the transfer and pull-out slips. */
function Letterhead({ letterhead, companyName }: { letterhead: PrintLetterhead | null; companyName: string }) {
  const logo = pdfLogoSource(letterhead?.logo ?? null);
  return (
    <View style={styles.letterhead}>
      {logo ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt; PDFs carry no alt text
        <Image src={logo} style={styles.letterheadLogo} />
      ) : (
        <Text style={styles.letterheadCompanyName}>{companyName}</Text>
      )}
      <View style={styles.letterheadContact}>
        {/* Only beside a logo the PDF can show: without one the name is already the mark. */}
        {logo && letterhead?.headerName ? (
          <Text style={styles.letterheadContactName}>{letterhead.headerName}</Text>
        ) : null}
        {(letterhead?.lines ?? []).map((line, index) => (
          <Text key={`${index}-${line}`}>{line}</Text>
        ))}
      </View>
    </View>
  );
}

function ShadedRow({
  label,
  value,
  rowStyle,
  labelStyle,
  valueStyle,
}: {
  label: string;
  value: string | null | undefined;
  rowStyle: (typeof styles)[keyof typeof styles];
  labelStyle: (typeof styles)[keyof typeof styles];
  valueStyle: (typeof styles)[keyof typeof styles];
}) {
  return (
    <View style={rowStyle}>
      <Text style={labelStyle}>{label}</Text>
      <Text style={valueStyle}>{value?.trim() || " "}</Text>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <ShadedRow
      label={label}
      value={value}
      rowStyle={styles.atrDetailRow}
      labelStyle={styles.atrDetailLabel}
      valueStyle={styles.atrDetailValue}
    />
  );
}

function returnInstructions(companyName: string): string[] {
  return [
    "This authorization is valid within 15 days from the date of issuance and only at the branch specified;",
    "Returns will not be processed unless thoroughly inspected;",
    "The product must be returned undamaged with the original manufacturer’s complete and original packaging including all accessories and manuals, and must be presented along with the original sales receipt;",
    `Any missing accessories shall be billed accordingly and must be settled with ${companyName} prior to release of the trade-in/replacement unit;`,
    "The issuing party reserves the right to reject or cancel this return authorization if there is damage to the product and/or packaging.",
  ];
}

function AtrPage({
  data,
  letterhead,
  companyName,
}: {
  data: AtrOdrfPdfData;
  letterhead: PrintLetterhead | null;
  companyName: string;
}) {
  const replacement = data.actionType === "replacement";
  const hotline = hotlineFromLetterhead(letterhead?.lines ?? []);
  const validUntil = formatAtrDate(atrValidUntil(data.issuedAt));
  const addressRows: [string, string | null][] = [
    ["Date:", formatAtrDate(data.issuedAt)],
    ["To:", data.branchName],
    ["Attn:", data.attention],
  ];

  return (
    <Page size="A4" style={styles.page}>
      <Letterhead letterhead={letterhead} companyName={companyName} />

      <View style={styles.atrRefRow}>
        <Text style={styles.atrRefLabel}>Ref. ATR No:</Text>
        <Text style={styles.atrRefValue}>ATR#{data.controlNo}</Text>
      </View>
      <View style={styles.atrAddressBlock}>
        {addressRows.map(([label, value]) => (
          <ShadedRow
            key={label}
            label={label}
            value={value}
            rowStyle={styles.atrAddressRow}
            labelStyle={styles.atrAddressLabel}
            valueStyle={styles.atrAddressValue}
          />
        ))}
      </View>
      <View style={styles.atrRule} />

      <Text style={styles.atrTitle}>AUTHORIZATION TO RETURN</Text>

      <View style={styles.atrBody}>
        {/* The last line is its own row so the blank sits right after "for:", not at the paragraph's right edge. */}
        <View style={styles.atrPurpose}>
          <Text>
            This letter is issued by {companyName} as approval and authorization for the RETURN of the
          </Text>
          <View style={styles.atrPurposeRow}>
            <Text>customer unit/merchandise specified below for:</Text>
            <Text style={styles.atrPurposeValue}>{replacement ? "REPLACEMENT" : "RETURN"}</Text>
          </View>
        </View>

        <Text style={styles.atrSectionLabel}>Customer Unit Original Purchase details as follows:</Text>
        <View style={styles.atrDetailBlock}>
          <DetailRow label="Unit Model:" value={atrModelName(data.returnedModel)} />
          <DetailRow label="Serial Number:" value={data.returnedSerialNo} />
          <DetailRow label="Date of Purchase:" value={formatAtrDate(data.purchaseDate)} />
          <DetailRow label="Dealer/Vendor:" value={data.branchName} />
          <DetailRow label="Purchase Invoice No.:" value={data.purchaseInvoiceNo} />
        </View>

        <Text style={styles.atrSectionLabel}>
          {replacement ? "Trade-in / Replacement Unit Information:" : "Return Information:"}
        </Text>
        <View style={styles.atrDetailBlock}>
          {replacement ? (
            <DetailRow
              label="Unit Model:"
              value={atrModelName(data.replacementModel ?? data.returnedModel)}
            />
          ) : null}
          <DetailRow label="Authorized Receiver:" value={data.authorizedReceiver} />
          <DetailRow label="ATR Valid Until:" value={validUntil} />
        </View>

        <Text style={styles.atrInstructionsLead}>Please be guided by the following return instructions:</Text>
        {returnInstructions(companyName).map((text, index) => (
          <View key={text} style={styles.atrInstruction} wrap={false}>
            <Text style={styles.atrInstructionNo}>{index + 1}.</Text>
            <Text style={styles.atrInstructionText}>{text}</Text>
          </View>
        ))}

        <Text style={styles.atrHotline}>
          {hotline
            ? `For any questions or concerns, feel free to call our Customer Service Hotline at ${hotline}.`
            : "For any questions or concerns, feel free to call our Customer Service Hotline."}
        </Text>
        <Text style={styles.atrComputerGenerated}>
          This is a computer-generated document. No signature is required.
        </Text>
      </View>
    </Page>
  );
}

type GridCellSpec = {
  label: string;
  value?: string | null;
  width: string;
  centered?: boolean;
};

function GridRow({ cells }: { cells: GridCellSpec[] }) {
  return (
    <View style={styles.gridRow}>
      {cells.map((cell) => (
        <View key={cell.label} style={[styles.gridCell, { width: cell.width }]}>
          <Text style={styles.gridLabel}>{cell.label}</Text>
          <Text style={[styles.gridValue, ...(cell.centered ? [styles.gridValueCentered] : [])]}>
            {cell.value?.trim() || " "}
          </Text>
        </View>
      ))}
    </View>
  );
}

type OdrfItemRow = { item: string; order: string; remarks: string };

/** Item lines: the replacement model on top; the returned unit's details down the remarks. */
function odrfItemRows(data: AtrOdrfPdfData): OdrfItemRow[] {
  return [
    {
      item: odrfModelCode(data.replacementModel ?? data.returnedModel),
      order: "1",
      remarks: odrfModelCode(data.returnedModel),
    },
    { item: "", order: "", remarks: data.returnedSerialNo },
    {
      item: data.warehouseLabel?.trim() ?? "",
      order: "",
      remarks: data.refContractPo?.trim() || data.purchaseInvoiceNo,
    },
    { item: "", order: "", remarks: formatOdrfDate(data.purchaseDate) },
    { item: "", order: "", remarks: data.branchName },
    { item: "", order: "", remarks: "" },
  ];
}

function OdrfCopy({
  data,
  letterhead,
  companyName,
  copyLabel,
}: {
  data: AtrOdrfPdfData;
  letterhead: PrintLetterhead | null;
  companyName: string;
  copyLabel: string;
}) {
  const receiving = [data.customerName?.trim(), data.customerContactNo?.trim()].filter(Boolean).join(" / ");
  return (
    <View wrap={false}>
      <Letterhead letterhead={letterhead} companyName={companyName} />
      <Text style={styles.odrfTitle}>{"ORDER & DELIVERY REQUEST FORM"}</Text>

      <View style={styles.grid}>
        <GridRow
          cells={[
            { label: "Customer Name/Dealer Branch:", value: data.authorizedReceiver, width: "66%" },
            { label: "Control No.", value: `ODRF#${data.controlNo}`, width: "34%", centered: true },
          ]}
        />
        <GridRow
          cells={[
            { label: "Complete Delivery Address:", value: data.branchAddress, width: "66%" },
            { label: "Date of Request:", value: formatOdrfDate(data.issuedAt), width: "34%", centered: true },
          ]}
        />
        <GridRow
          cells={[
            { label: "Ref. Contract/P.O. No.", value: data.refContractPo, width: "33%", centered: true },
            {
              label: "Nature of Transaction (Refer to ODRF Memo)",
              value: data.natureOfTransaction?.toUpperCase(),
              width: "33%",
              centered: true,
            },
            { label: "Inventory Type", value: data.inventoryType, width: "34%", centered: true },
          ]}
        />
        <GridRow
          cells={[
            { label: "Authorized Receiving Personnel/Contact No.", value: receiving, width: "66%" },
            { label: "Expected Pick-up/ Delivery Date & Time:", width: "34%" },
          ]}
        />
        <GridRow
          cells={[
            { label: "Special Instructions:", value: data.specialInstructions, width: "50%" },
            { label: "Amount Due (COD):", width: "16%" },
            { label: "If Borrowed (Start Date)", width: "17%" },
            { label: "If Borrowed (End Date)", width: "17%" },
          ]}
        />
      </View>

      <View style={styles.table}>
        <View style={[styles.tableRow, styles.tableHeaderRow]}>
          <Text style={[styles.tableCell, styles.tableHeaderCell, styles.colItem]}>ITEM/MODEL</Text>
          <Text style={[styles.tableCell, styles.tableHeaderCell, styles.colOrder]}>ORDER REQUEST</Text>
          <Text style={[styles.tableCell, styles.tableHeaderCell, styles.colApproved]}>APPROVED QTY</Text>
          <Text style={[styles.tableCell, styles.tableHeaderCell, styles.colRemarks]}>REMARKS</Text>
        </View>
        {odrfItemRows(data).map((row, index) => (
          <View key={`row-${index}`} style={styles.tableRow}>
            <Text style={[styles.tableCell, styles.colItem]}>{row.item || " "}</Text>
            <Text style={[styles.tableCell, styles.tableCentered, styles.colOrder]}>{row.order || " "}</Text>
            <Text style={[styles.tableCell, styles.colApproved]}> </Text>
            <Text style={[styles.tableCell, styles.colRemarks]}>{row.remarks || " "}</Text>
          </View>
        ))}
        <View style={[styles.tableRow, styles.tableHeaderRow]}>
          <Text style={[styles.tableCell, styles.tableHeaderCell, styles.colItem]}>TOTAL</Text>
          <Text style={[styles.tableCell, styles.tableCentered, styles.colOrder]}>1</Text>
          <Text style={[styles.tableCell, styles.colApproved]}> </Text>
          <Text style={[styles.tableCell, styles.colRemarks]}> </Text>
        </View>
      </View>

      <View style={[styles.grid, styles.signatures]}>
        <View style={styles.gridRow}>
          {[
            ["Prepared By:", data.preparedBy],
            ["Reviewed By:", null],
            ["Approved By:", data.approvedBy ?? null],
            ["Received By:", null],
          ].map(([label, value]) => (
            <View key={label} style={[styles.gridCell, styles.signatureCell]}>
              <Text style={styles.gridLabel}>{label}</Text>
              <Text style={styles.signatureValue}>{value?.trim() || " "}</Text>
            </View>
          ))}
        </View>
      </View>
      <Text style={styles.copyLabel}>{copyLabel}</Text>
    </View>
  );
}

const ODRF_COPIES = ["Demand Planning/Logistics Copy", "Accounting Copy"] as const;

function OdrfPage(props: { data: AtrOdrfPdfData; letterhead: PrintLetterhead | null; companyName: string }) {
  return (
    <Page size="A4" style={styles.odrfPage}>
      {ODRF_COPIES.map((copyLabel, index) => (
        <View key={copyLabel}>
          {index > 0 ? <View style={styles.copyDivider} /> : null}
          <OdrfCopy {...props} copyLabel={copyLabel} />
        </View>
      ))}
    </Page>
  );
}

type AtrOdrfPdfDocumentProps = AtrOdrfPdfData & {
  letterhead?: PrintLetterhead | null;
};

export function AtrOdrfPdfDocument({ letterhead: rawLetterhead, ...data }: AtrOdrfPdfDocumentProps) {
  const letterhead = printableLetterhead(rawLetterhead ?? null);
  const companyName = rawLetterhead?.companyName?.trim() || "the company";
  return (
    <Document title={`${data.form}#${data.controlNo}`}>
      {data.form === "ODRF" ? (
        <OdrfPage data={data} letterhead={letterhead} companyName={companyName} />
      ) : (
        <AtrPage data={data} letterhead={letterhead} companyName={companyName} />
      )}
    </Document>
  );
}

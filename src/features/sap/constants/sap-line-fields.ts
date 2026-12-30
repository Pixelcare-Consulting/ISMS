/** Line PO Number UDF (`RDR1.U_PO_Number`) size, read from SAP 2026-10-30. */
export const SAP_LINE_PO_NUMBER_MAX = 20;

/**
 * Row "Remarks" is the UDF U_free_text, 30 characters, on an ITR (WTQ1), SO (RDR1), IT (WTR1)
 * and Return (RDN1) (UserFieldsMD, read 2026-10-28 and 2026-12-29).
 */
export const SAP_LINE_REMARKS_MAX = 30;

/** Row "Special Instructions" UDF (`U_Special_Instructions`) size on an ITR and SO, read from SAP 2026-12-29. */
export const SAP_LINE_SPECIAL_INSTRUCTIONS_MAX = 50;

/** Header Customer Ref. No. (`NumAtCard`) size, B1's own. A Sales Order has it, an ITR does not. */
export const SAP_CUSTOMER_REF_NO_MAX = 100;

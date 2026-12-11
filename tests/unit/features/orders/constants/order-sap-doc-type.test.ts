import {
  orderSapDocEntries,
  orderSapDocNumberText,
  orderSapDocumentFields,
} from "@/features/orders/constants/order-sap-doc-type";

describe("orderSapDocumentFields", () => {
  it("splits a posted ITR into its type and its number", () => {
    expect(orderSapDocumentFields({ sapDocType: "ITR", sapDocNum: 1234 })).toEqual({
      type: "ITR (Consignment)",
      numberLabel: "ITR no.",
      number: "1234",
    });
  });

  it("labels an SO number and waits for SAP before showing one", () => {
    expect(orderSapDocumentFields({ sapDocType: "SO", sapDocNum: null })).toEqual({
      type: "SO (Outright)",
      numberLabel: "SO no.",
      number: "—",
    });
  });

  it("shows dashes before approval decides the document", () => {
    expect(orderSapDocumentFields({ sapDocType: null, sapDocNum: null })).toEqual({
      type: "—",
      numberLabel: "SAP document no.",
      number: "—",
    });
  });
});

describe("orders split into several SAP documents", () => {
  const split = { sapDocEntry: 1, sapDocEntries: [1, 2, 3], sapDocNum: 101, sapDocNums: [101, 102, 103] };

  it("lists every document", () => {
    expect(orderSapDocEntries(split)).toEqual([1, 2, 3]);
    expect(orderSapDocNumberText(split)).toBe("101, 102, 103");
    expect(orderSapDocumentFields({ sapDocType: "SO", ...split }).number).toBe("101, 102, 103");
  });

  it("falls back to the single document of an order posted before splitting", () => {
    const single = { sapDocEntry: 1, sapDocEntries: [], sapDocNum: 101, sapDocNums: [] };
    expect(orderSapDocEntries(single)).toEqual([1]);
    expect(orderSapDocNumberText(single)).toBe("101");
  });

  it("is empty before SAP has posted anything", () => {
    expect(orderSapDocEntries({ sapDocEntry: null })).toEqual([]);
    expect(orderSapDocNumberText({ sapDocNum: null })).toBeNull();
  });
});

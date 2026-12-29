import { auditService } from "@/features/audit/services/audit.service";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import {
  docTypeForOrder,
  resolveOrderSapRouting,
  resolveStoredOrderSapPlaces,
  type OrderSapPlaces,
} from "@/features/orders/services/order-sap-routing";
import { orderSapDocNumberText, type OrderSapDocType } from "@/features/orders/constants/order-sap-doc-type";
import { logisticsService } from "@/features/logistics/services/logistics.service";
import type { SapOutboundPort } from "@/features/sap/ports/sap-outbound.port";
import { SAP_REFERENCE_TYPES } from "@/features/sap/constants/sap-job-types";
import { sapIntegrationRepository } from "@/features/sap/repositories/sap-integration.repository";
import {
  buildItBody,
  buildItrBody,
  buildReturnBody,
  deliveryReturnJournalMemo,
  deliveryReturnRemarks,
  orderLineText,
  buildSoBody,
  customerRefNoHeader,
  postSapDocument,
  serviceCenterSoExtra,
  type SapSerialLine,
} from "@/features/sap/services/sap-documents";
import {
  postSapOrderDocuments,
  type PostedSapOrderDocument,
} from "@/features/sap/services/sap-order-documents";
import {
  completeDeliveryReturn,
  type DeliveryReturnSapKind,
} from "@/features/logistics/services/delivery-return-completion";
import { completeScDeliveryReturn } from "@/features/service-center-ops/services/sc-delivery-return-completion";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";
import { mockSapOutbound } from "@/features/sap/adapters/mock-sap-outbound";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import { prisma } from "@/lib/database/client";
import type { SapIntegrationJob } from "@prisma/client";

/** YYYY-MM-DD, as SAP expects for DocDueDate. */
function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** The order columns that record the SAP documents posted for it. */
function orderSapColumns(docType: OrderSapDocType, posted: PostedSapOrderDocument<{ itemCode: string; quantity: number }>[]) {
  const sapDocNums = posted.map((doc) => doc.ref.docNum);
  return {
    sapDocEntry: posted[0].ref.docEntry,
    sapDocNum: sapDocNums[0],
    sapDocEntries: posted.map((doc) => doc.ref.docEntry),
    sapDocNums,
    sapDocRef: `${docType}-${sapDocNums.join(", ")}`,
  };
}

/** Serials grouped by item, sorted, without a base document. */
interface SerialRow {
  serialNo: string;
  skuCode: string;
  /** Per-unit row remarks; units of one item with different remarks get separate lines. */
  remarks?: string | null;
}

function remarksKey(remarks: string | null | undefined): string {
  return remarks?.trim() ?? "";
}

function groupSerialsBySku(rows: SerialRow[]): SapSerialLine[] {
  const groups = new Map<string, SapSerialLine>();
  for (const row of rows) {
    const key = `${row.skuCode}\u0000${remarksKey(row.remarks)}`;
    const line = groups.get(key) ?? { itemCode: row.skuCode, serialNos: [], remarks: remarksKey(row.remarks) || null };
    line.serialNos.push(row.serialNo);
    groups.set(key, line);
  }
  return [...groups.values()].sort(
    (a, b) => a.itemCode.localeCompare(b.itemCode) || remarksKey(a.remarks).localeCompare(remarksKey(b.remarks)),
  );
}

/** Consignment rejects post an Inventory Transfer; outright ones a standalone Return. */
function returnKind(docType: "ITR" | "SO"): DeliveryReturnSapKind {
  return docType === "SO" ? "RETURN" : "IT";
}

/**
 * Units a service center rejected on an SC order's DR: a standalone Return for the SO's customer
 * into the order's warehouse, each line carrying the SO line's dimensions. The SO is named in
 * the remarks; nothing is based on the DR.
 */
async function postScDeliveryReturn(
  tenantId: string,
  userId: string | undefined,
  job: SapIntegrationJob,
  returnId: string,
): Promise<string> {
  const creds = await sapServiceLayerService.getCredentials(tenantId);
  if (!creds) throw new Error("SAP Service Layer is not configured");

  const request = await prisma.serviceCenterDeliveryReturnRequest.findFirst({
    where: { id: returnId, tenantId },
    select: {
      requestNo: true,
      reason: true,
      status: true,
      sapDocNo: true,
      lines: {
        select: {
          remarks: true,
          serialNumber: { select: { serialNo: true, model: { select: { skuCode: true } } } },
        },
        orderBy: { serialNumber: { serialNo: "asc" } },
      },
      delivery: {
        select: {
          serviceCenter: { select: { name: true, sapCode: true } },
          order: {
            select: {
              sapDocNum: true,
              sapDocNums: true,
              sapCardCode: true,
              sapWarehouseCode: true,
              sapBranchCode: true,
              sapDepartmentCode: true,
              sapCogsBranchCode: true,
              projectCode: true,
              poNumber: true,
            },
          },
        },
      },
    },
  });
  if (!request) throw new Error("Service center reject not found");
  if (request.status === "COMPLETED" && request.sapDocNo) {
    // Finished on an earlier attempt that stopped before the job was marked.
    const done = `RETURN-${request.sapDocNo}`;
    await sapIntegrationRepository.markCompleted(job.id, done);
    return done;
  }
  if (request.status !== "APPROVED") throw new Error("Only an approved reject can be posted to SAP");
  if (request.lines.length === 0) throw new Error("This reject has no units");

  const { serviceCenter, order } = request.delivery;
  if (!order) throw new Error("This delivery has no SC order");
  if (!order.sapCardCode || !order.sapWarehouseCode) {
    throw new Error("The SC order has no SAP customer or warehouse stored");
  }
  const docText = { requestNo: request.requestNo, orderDocType: "SO" as const, orderDocNum: orderSapDocNumberText(order) };
  const body = buildReturnBody({
    ismsRef: request.requestNo,
    remarks: deliveryReturnRemarks({ ...docText, reason: request.reason }),
    journalMemo: deliveryReturnJournalMemo(docText),
    cardCode: order.sapCardCode,
    whs: order.sapWarehouseCode,
    branchCode: order.sapBranchCode,
    branchName: serviceCenter.name,
    lines: groupSerialsBySku(
      request.lines.map((line) => ({
        serialNo: line.serialNumber.serialNo,
        skuCode: line.serialNumber.model.skuCode,
        remarks: line.remarks,
      })),
    ),
    extraLine: serviceCenterSoExtra({
      serviceCenterCode: serviceCenter.sapCode,
      departmentCode: order.sapDepartmentCode,
      cogsBranchCode: order.sapCogsBranchCode,
      projectCode: order.projectCode,
      poNumber: order.poNumber,
    }).line,
  });

  const ref = await postSapDocument(creds, "RETURN", request.requestNo, body);
  await prisma.serviceCenterDeliveryReturnRequest.update({
    where: { id: returnId },
    data: {
      sapDocEntry: ref.docEntry,
      sapDocNo: ref.displayNo,
      sapDocDate: ref.docDate ? new Date(ref.docDate) : null,
      sapError: null,
    },
  });
  try {
    await completeScDeliveryReturn({ tenantId, userId, returnId, sapDocNo: ref.displayNo });
  } catch (error) {
    // SAP has the document; only the local move failed. Say so, so nobody re-posts it by hand.
    const message = error instanceof Error ? error.message : "unknown error";
    throw new Error(`SAP posted Return ${ref.displayNo}; moving units failed: ${message}`);
  }

  const sapDocRef = `RETURN-${ref.displayNo}`;
  await sapIntegrationRepository.markCompleted(job.id, sapDocRef);
  await auditService.log({
    tenantId,
    userId,
    action: "sap.sc_delivery_return_processed",
    entityType: SAP_REFERENCE_TYPES.ScDeliveryReturnRequest,
    entityId: returnId,
    metadata: { sapDocRef, sapDocEntry: ref.docEntry, adapter: "service_layer" },
  });
  return sapDocRef;
}

/** Approved reject: IT branch → source warehouse (consignment) or a standalone Return (outright). */
async function postDeliveryReturn(
  tenantId: string,
  userId: string | undefined,
  job: SapIntegrationJob,
  returnId: string,
): Promise<string> {
  const creds = await sapServiceLayerService.getCredentials(tenantId);
  if (!creds) throw new Error("SAP Service Layer is not configured");

  const request = await prisma.deliveryReturnRequest.findFirst({
    where: { id: returnId, tenantId },
    select: {
      requestNo: true,
      reason: true,
      status: true,
      sapDocNo: true,
      lines: {
        select: {
          remarks: true,
          serialNumber: { select: { serialNo: true, model: { select: { skuCode: true } } } },
        },
        orderBy: { serialNumber: { serialNo: "asc" } },
      },
      delivery: {
        select: {
          sapDocEntry: true,
          drNo: true,
          sourceWarehouse: { select: { code: true } },
          branch: { select: { name: true, sapCode: true } },
          order: { select: { sapDocType: true, sapDocNum: true, sapDocNums: true, sapCardCode: true } },
        },
      },
    },
  });
  if (!request) throw new Error("Return request not found");
  if (request.status === "COMPLETED" && request.sapDocNo) {
    // Finished on an earlier attempt that stopped before the job was marked.
    const kind = returnKind(docTypeForOrder({ sapDocType: request.delivery.order?.sapDocType ?? null }));
    const done = `${kind}-${request.sapDocNo}`;
    await sapIntegrationRepository.markCompleted(job.id, done);
    return done;
  }
  if (request.status !== "APPROVED") throw new Error("Only an approved return can be posted to SAP");
  if (request.lines.length === 0) throw new Error("This return has no units");

  const delivery = request.delivery;
  const toWhs = delivery.sourceWarehouse?.code;
  if (!toWhs) throw new Error("Delivery has no source warehouse");
  const docType = docTypeForOrder({ sapDocType: delivery.order?.sapDocType ?? null });
  const serials: SerialRow[] = request.lines.map((line) => ({
    serialNo: line.serialNumber.serialNo,
    skuCode: line.serialNumber.model.skuCode,
    remarks: line.remarks,
  }));

  const kind = returnKind(docType);
  const journalMemo = deliveryReturnJournalMemo({
    requestNo: request.requestNo,
    orderDocType: docType,
    orderDocNum: delivery.order ? orderSapDocNumberText(delivery.order) : null,
  });
  const remarks = deliveryReturnRemarks({
    requestNo: request.requestNo,
    orderDocType: docType,
    orderDocNum: delivery.order ? orderSapDocNumberText(delivery.order) : null,
    reason: request.reason,
  });
  // Standalone documents: nothing is based on the DR / ITR; the original is named in the remarks.
  const branchCode = delivery.branch.sapCode;
  if (!branchCode) throw new Error("Branch has no SAP warehouse code");
  const lines = groupSerialsBySku(serials);
  let body: Record<string, unknown>;
  if (docType === "SO") {
    // The SO's own customer, so the Return credits whoever the SO billed.
    const cardCode = delivery.order?.sapCardCode;
    if (!cardCode) throw new Error("The original SO has no SAP customer (BP Code) stored");
    body = buildReturnBody({
      ismsRef: request.requestNo,
      remarks,
      journalMemo,
      cardCode,
      whs: toWhs,
      branchCode,
      branchName: delivery.branch.name,
      lines,
    });
  } else {
    body = buildItBody({
      ismsRef: request.requestNo,
      remarks,
      journalMemo,
      fromWhs: branchCode,
      toWhs,
      lineText: orderLineText(request.requestNo, delivery.branch.name),
      lines,
    });
  }

  const ref = await postSapDocument(creds, kind, request.requestNo, body);
  await prisma.deliveryReturnRequest.update({
    where: { id: returnId },
    data: {
      sapDocEntry: ref.docEntry,
      sapDocNo: ref.displayNo,
      sapDocDate: ref.docDate ? new Date(ref.docDate) : null,
      sapError: null,
    },
  });
  try {
    await completeDeliveryReturn({ tenantId, userId, returnId, kind, sapDocNo: ref.displayNo });
  } catch (error) {
    // SAP has the document; only the local move failed. Say so, so nobody re-posts it by hand.
    const message = error instanceof Error ? error.message : "unknown error";
    throw new Error(`SAP posted ${kind} ${ref.displayNo}; moving units failed: ${message}`);
  }

  const sapDocRef = `${kind}-${ref.displayNo}`;
  await sapIntegrationRepository.markCompleted(job.id, sapDocRef);
  await auditService.log({
    tenantId,
    userId,
    action: "sap.delivery_return_processed",
    entityType: SAP_REFERENCE_TYPES.DeliveryReturnRequest,
    entityId: returnId,
    metadata: { sapDocRef, sapDocEntry: ref.docEntry, adapter: "service_layer" },
  });
  return sapDocRef;
}

/** Released units of a unit transfer: their serials grouped by item, without a base document. */
async function postDeliveryTransfer(
  tenantId: string,
  userId: string | undefined,
  job: SapIntegrationJob,
  transferId: string,
): Promise<string> {
  const creds = await sapServiceLayerService.getCredentials(tenantId);
  if (!creds) throw new Error("SAP Service Layer is not configured");

  const transfer = await prisma.deliveryTransfer.findFirst({
    where: { id: transferId, tenantId },
    select: {
      transferNo: true,
      status: true,
      sapDocEntry: true,
      sapDocNo: true,
      releaseBranch: { select: { sapCode: true } },
      releaseWarehouse: { select: { code: true } },
      receiveBranch: { select: { sapCode: true } },
      receiveWarehouse: { select: { code: true } },
      lines: {
        // RECEIVED lines were released too: a retry after a receipt still posts them.
        where: { status: { in: ["APPROVED", "RECEIVED"] } },
        select: { serialNumber: { select: { serialNo: true } }, model: { select: { skuCode: true } } },
        orderBy: { serialNumber: { serialNo: "asc" } },
      },
    },
  });
  if (!transfer) throw new Error("Unit transfer not found");
  if (transfer.sapDocEntry != null && transfer.sapDocNo) {
    // Posted on an earlier attempt that stopped before the job was marked.
    const done = `IT-${transfer.sapDocNo}`;
    await sapIntegrationRepository.markCompleted(job.id, done);
    return done;
  }
  // A cancelled (or not yet released) transfer must never reach SAP.
  if (transfer.status !== "IN_TRANSIT") throw new Error("Only a unit transfer in transit can be posted to SAP");

  const fromWhs = transfer.releaseBranch?.sapCode || transfer.releaseWarehouse?.code;
  const toWhs = transfer.receiveBranch?.sapCode || transfer.receiveWarehouse?.code;
  if (!fromWhs) throw new Error("Branch release has no SAP warehouse code");
  if (!toWhs) throw new Error("Branch receive has no SAP warehouse code");
  if (transfer.lines.length === 0) throw new Error("Unit transfer has no released units");

  const lines = groupSerialsBySku(
    transfer.lines.map((line) => ({ serialNo: line.serialNumber.serialNo, skuCode: line.model.skuCode })),
  );

  const ref = await postSapDocument(
    creds,
    "IT",
    transfer.transferNo,
    buildItBody({ ismsRef: transfer.transferNo, fromWhs, toWhs, lines }),
  );
  await prisma.deliveryTransfer.update({
    where: { id: transferId },
    data: {
      sapDocEntry: ref.docEntry,
      sapDocNo: ref.displayNo,
      sapDocDate: ref.docDate ? new Date(ref.docDate) : null,
      sapError: null,
    },
  });

  const sapDocRef = `IT-${ref.displayNo}`;
  await sapIntegrationRepository.markCompleted(job.id, sapDocRef);
  await auditService.log({
    tenantId,
    userId,
    action: "sap.delivery_transfer_processed",
    entityType: SAP_REFERENCE_TYPES.DeliveryTransfer,
    entityId: transferId,
    metadata: { sapDocRef, sapDocEntry: ref.docEntry, adapter: "service_layer" },
  });
  return sapDocRef;
}

/**
 * Live B1 create adapter: approved order (ITR or SO), dispatch (IT or DR), unit
 * transfer (IT) and delivery return (IT or Return). Pull-out stays on the mock.
 * Inventory Posting (P-Count) stays on the separate live path in sap.service.
 */
export const serviceLayerSapOutbound: SapOutboundPort = {
  async createApprovedOrderDocument({ tenantId, userId, job }) {
    const orderId = job.referenceId;
    if (!orderId) throw new Error("Missing order reference");

    const creds = await sapServiceLayerService.getCredentials(tenantId);
    if (!creds) throw new Error("SAP Service Layer is not configured");

    const order = await prisma.branchOrder.findFirst({
      where: { id: orderId, tenantId },
      include: {
        branch: { select: { name: true, sapCode: true } },
        details: {
          orderBy: { id: "asc" },
          include: { model: { select: { skuCode: true } } },
        },
      },
    });
    if (!order) throw new Error("Order not found");

    const ctx = await orderRepository.findSapRoutingContext(tenantId, order.branchId, order.id);
    if (!ctx.branch) throw new Error("Branch not found");
    const routingInput = {
      branch: ctx.branch,
      mainWarehouse: ctx.mainWarehouse,
      dealer: ctx.branch.dealer,
      orderModeOfPayment: ctx.orderModeOfPayment,
      storedCardCode: ctx.storedCardCode,
      orderSourceWarehouse: ctx.orderSourceWarehouse,
    };
    // The type stored at approval wins: a later mode-of-payment change must not
    // block or re-route the order. Orders approved before routing existed have
    // no stored type, so they take the resolved one.
    let docType: OrderSapDocType;
    let routing: OrderSapPlaces;
    if (order.sapDocType) {
      docType = order.sapDocType;
      routing = resolveStoredOrderSapPlaces(docType, routingInput);
    } else {
      const resolved = resolveOrderSapRouting(routingInput);
      if (!resolved.ok) throw new Error(resolved.error);
      docType = resolved.docType;
      routing = resolved;
    }
    if (!routing.ok) throw new Error(routing.error);

    const lines = order.details
      .map((d) => ({
        id: d.id,
        itemCode: d.model.skuCode,
        quantity: d.approvedQty ?? d.quantity,
        poNumber: d.poNumber,
        remarks: d.spRemarks,
        specialInstructions: d.specialInstructions,
      }))
      .filter((l) => l.quantity > 0);
    if (lines.length === 0) throw new Error("Order has no lines with an approved quantity");

    const cardCode = routing.cardCode;
    if (docType === "SO" && !cardCode) throw new Error("This SO has no SAP customer (BP Code)");
    const { sourceWhsCode, branchWhsCode } = routing;
    const buildBody = (part: typeof lines) => {
      const plainLines = part.map(({ itemCode, quantity, poNumber, remarks, specialInstructions }) => ({
        itemCode,
        quantity,
        poNumber,
        remarks,
        specialInstructions,
      }));
      return docType === "SO"
        ? buildSoBody({
            ismsRef: order.orderNumber,
            cardCode: cardCode!,
            whs: sourceWhsCode,
            branchCode: order.branch.sapCode,
            dueDate: isoDate(order.deliveryDueDate ?? new Date()),
            branchName: order.branch.name,
            notes: order.notes,
            lines: plainLines,
            extra: { header: customerRefNoHeader(order.customerRefNo) },
          })
        : buildItrBody({
            ismsRef: order.orderNumber,
            fromWhs: sourceWhsCode,
            toWhs: branchWhsCode,
            branchName: order.branch.name,
            notes: order.notes,
            dueDate: order.deliveryDueDate ? isoDate(order.deliveryDueDate) : null,
            lines: plainLines,
          });
    };

    const posted = await postSapOrderDocuments({ creds, kind: docType, ismsRef: order.orderNumber, lines, buildBody });
    const columns = orderSapColumns(docType, posted);
    const { sapDocRef } = columns;
    // A line split across documents keeps its line number on the first one.
    const lineNumByDetail = new Map<string, number>();
    for (const doc of posted) {
      doc.lines.forEach((line, i) => {
        if (!lineNumByDetail.has(line.id)) lineNumByDetail.set(line.id, doc.ref.lineNums[i]);
      });
    }

    // Resolved before the transaction so its body only uses `tx`.
    const statusCodeId = await reasonStatusService.requireCodeId(
      tenantId,
      "delivery_workflow",
      "approved",
    );
    let createdDelivery = false;

    const delivery = await prisma.$transaction(async (tx) => {
      await tx.branchOrder.update({
        where: { id: orderId },
        data: { sapDocType: docType, ...columns },
      });

      for (const [detailId, sapLineNum] of lineNumByDetail) {
        await tx.branchOrderDetail.update({ where: { id: detailId }, data: { sapLineNum } });
      }

      const existing = await tx.branchDelivery.findFirst({ where: { tenantId, orderId } });
      if (existing) {
        if (!existing.sourceWarehouseId) {
          return tx.branchDelivery.update({
            where: { id: existing.id },
            data: { sourceWarehouseId: routing.sourceWarehouseId },
          });
        }
        return existing;
      }
      if (!userId) return null;
      createdDelivery = true;
      return logisticsService.createDeliveryFromApprovedOrder(
        tenantId,
        userId,
        {
          id: order.id,
          branchId: order.branchId,
          branchName: order.branch.name,
          orderNumber: order.orderNumber,
        },
        { sourceWarehouseId: routing.sourceWarehouseId, tx, statusCodeId },
      );
    });

    await sapIntegrationRepository.markCompleted(job.id, sapDocRef);

    if (createdDelivery && delivery && userId) {
      await auditService.log({
        tenantId,
        userId,
        action: "delivery.created_from_order",
        entityType: "BranchDelivery",
        entityId: delivery.id,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          deliveryNo: delivery.deliveryNo,
          branchName: order.branch.name,
        },
      });
    }

    await auditService.log({
      tenantId,
      userId,
      action: "sap.order_processed",
      entityType: SAP_REFERENCE_TYPES.BranchOrder,
      entityId: orderId,
      metadata: {
        sapDocRef,
        docType,
        sapDocEntries: columns.sapDocEntries,
        deliveryId: delivery?.id,
        adapter: "service_layer",
      },
    });

    return sapDocRef;
  },

  // Live pull-out and legacy partial-return documents are out of this plan's scope: use the mock.

  createPartialDeliveryInventoryTransfer: (args) =>
    mockSapOutbound.createPartialDeliveryInventoryTransfer(args),

  async createDeliveryReturnDocument({ tenantId, userId, job }) {
    const returnId = job.referenceId;
    if (!returnId) throw new Error("Missing return request reference");
    try {
      return await postDeliveryReturn(tenantId, userId, job, returnId);
    } catch (error) {
      // The job runner records the failure; the return request shows it too.
      const message = error instanceof Error ? error.message : "SAP posting failed";
      // Never mark a completed (or cancelled) request as failed.
      await prisma.deliveryReturnRequest.updateMany({
        where: { id: returnId, tenantId, status: "APPROVED" },
        data: { sapError: message },
      });
      throw error;
    }
  },

  async createScDeliveryReturnDocument({ tenantId, userId, job }) {
    const returnId = job.referenceId;
    if (!returnId) throw new Error("Missing service center reject reference");
    try {
      return await postScDeliveryReturn(tenantId, userId, job, returnId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "SAP posting failed";
      // Never mark a completed (or cancelled) request as failed.
      await prisma.serviceCenterDeliveryReturnRequest.updateMany({
        where: { id: returnId, tenantId, status: "APPROVED" },
        data: { sapError: message },
      });
      throw error;
    }
  },

  async createDeliveryTransferDocument({ tenantId, userId, job }) {
    const transferId = job.referenceId;
    if (!transferId) throw new Error("Missing unit transfer reference");
    try {
      return await postDeliveryTransfer(tenantId, userId, job, transferId);
    } catch (error) {
      // The job runner records the failure; the transfer shows it too.
      const message = error instanceof Error ? error.message : "SAP posting failed";
      // Never mark a cancelled or completed transfer as failed.
      await prisma.deliveryTransfer.updateMany({
        where: { id: transferId, tenantId, status: "IN_TRANSIT" },
        data: { sapError: message },
      });
      throw error;
    }
  },

  async createServiceCenterOrderDocument({ tenantId, job }) {
    const orderId = job.referenceId;
    if (!orderId) throw new Error("Missing service center order reference");

    const creds = await sapServiceLayerService.getCredentials(tenantId);
    if (!creds) throw new Error("SAP Service Layer is not configured");

    const order = await prisma.serviceCenterOrder.findFirst({
      where: { id: orderId, tenantId },
      include: {
        serviceCenter: { select: { name: true, sapCode: true } },
        details: { orderBy: { id: "asc" }, include: { model: { select: { skuCode: true } } } },
      },
    });
    if (!order) throw new Error("Service center order not found");
    if (order.status !== "approved") throw new Error("Only an approved order can be posted to SAP");
    if (order.sapDocRef) {
      // Posted on an earlier attempt that stopped before the job was marked.
      await sapIntegrationRepository.markCompleted(job.id, order.sapDocRef);
      return order.sapDocRef;
    }
    if (!order.sapCardCode || !order.sapWarehouseCode) {
      throw new Error("This order has no SAP customer or warehouse. Check Settings → Ordering policy.");
    }

    const lines = order.details
      .map((d) => ({ itemCode: d.model.skuCode, quantity: d.approvedQty ?? d.quantity }))
      .filter((l) => l.quantity > 0);
    if (lines.length === 0) throw new Error("Order has no lines with an approved quantity");

    const { sapCardCode, sapWarehouseCode } = order;
    const buildBody = (part: typeof lines) =>
      buildSoBody({
        ismsRef: order.orderNumber,
        cardCode: sapCardCode,
        whs: sapWarehouseCode,
        branchCode: order.sapBranchCode,
        dueDate: isoDate(new Date()),
        branchName: order.serviceCenter.name,
        notes: order.notes,
        lines: part,
        extra: serviceCenterSoExtra({
          serviceCenterCode: order.serviceCenter.sapCode,
          departmentCode: order.sapDepartmentCode,
          cogsBranchCode: order.sapCogsBranchCode,
          projectCode: order.projectCode,
          poNumber: order.poNumber,
        }),
      });

    const posted = await postSapOrderDocuments({ creds, kind: "SO", ismsRef: order.orderNumber, lines, buildBody });
    const columns = orderSapColumns("SO", posted);
    const { sapDocRef } = columns;
    await prisma.serviceCenterOrder.update({ where: { id: orderId }, data: columns });
    await sapIntegrationRepository.markCompleted(job.id, sapDocRef);
    return sapDocRef;
  },
};

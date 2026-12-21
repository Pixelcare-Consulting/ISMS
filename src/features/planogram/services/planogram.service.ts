import { auditService } from "@/features/audit/services/audit.service";
import { masterDataRepository } from "@/features/master-data/repositories/master-data.repository";
import { formatPeriodDate } from "@/features/master-data/types/client-price-list";
import {
  BRANCH_ORDER_STATUS_LABELS,
  BRANCH_ORDER_TYPE_LABELS,
} from "@/features/orders/constants/order-status";
import {
  parseMaxQtyCalc,
  type MaxQtyCalc,
} from "@/features/planogram/lib/target-forecast-qty";
import { pickDisplayPriceListRow } from "@/features/master-data/utils/resolve-price-list";
import type {
  PlanogramIndexBranch,
  PlanogramIndexKpis,
} from "@/features/planogram/lib/planogram-index";
import { planogramRepository } from "@/features/planogram/repositories/planogram.repository";
import { reasonStatusRepository } from "@/features/reason-status/repositories/reason-status.repository";

export interface PlanogramRow {
  id: string;
  branchId: string;
  modelId: string;
  maxQty: number;
  maxQtyCalc: MaxQtyCalc | null;
  maxQtyEditedByHand: boolean;
  effectiveFrom: string | null;
  stockCount: number;
  ditCount: number;
  daysThreshold: number | null;
  model: {
    id: string;
    skuCode: string;
    name: string;
    status: string;
    srp: number | null;
    series: string | null;
    brand: { name: string } | null;
  };
}

export interface PlanogramBranchSummary {
  offPlanogramSerialCount: number;
}

export type PlanogramAddEmptyReason =
  | "no_allowed_models"
  | "no_active_skus"
  | "all_already_on_planogram";

export type ActiveModelForAdd = {
  id: string;
  skuCode: string;
  name: string;
  status: string;
};

export type ActiveModelsForAddResult = {
  models: ActiveModelForAdd[];
  emptyReason: PlanogramAddEmptyReason | null;
};

export class PlanogramModelNotAllowedError extends Error {
  readonly emptyReason = "no_allowed_models" as const;

  constructor() {
    super("Model is not on this branch's allowed-models list");
    this.name = "PlanogramModelNotAllowedError";
  }
}

const OPEN_ORDERS_SHOWN = 3;

/**
 * Names the blocking orders. The person removing the SKU may not see them in their own
 * order lists (another type, another creator, or a step they do not act on).
 */
function describeOpenOrders(
  orders: Awaited<ReturnType<typeof planogramRepository.listOpenOrdersForModel>>,
): string {
  const shown = orders
    .slice(0, OPEN_ORDERS_SHOWN)
    .map(
      (order) =>
        `${order.orderNumber} (${BRANCH_ORDER_TYPE_LABELS[order.orderType]}, ${BRANCH_ORDER_STATUS_LABELS[order.status]})`,
    )
    .join(", ");
  const more = orders.length - OPEN_ORDERS_SHOWN;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

function formatSrp(value: { toNumber?: () => number } | number | null | undefined) {
  if (value == null) return null;
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : null;
}

type PriceListPeriodRow = {
  amount: { toNumber?: () => number } | number;
  periodStart: Date | string;
  periodEnd: Date | string;
  packageTypeId: string | null;
};

function resolveDisplayPriceList(priceLists: PriceListPeriodRow[] | undefined) {
  const rows = (priceLists ?? []).map((row) => ({
    amount: formatSrp(row.amount),
    periodStart: formatPeriodDate(row.periodStart),
    periodEnd: formatPeriodDate(row.periodEnd),
    packageTypeId: row.packageTypeId,
  }));
  const selected = pickDisplayPriceListRow(rows, (row) => row);
  return {
    srp: selected?.amount ?? null,
    effectiveFrom: selected?.periodStart ?? null,
  };
}

export const planogramService = {
  async getBranchSummary(
    tenantId: string,
    branchId: string,
  ): Promise<PlanogramBranchSummary> {
    const offPlanogramSerialCount =
      await planogramRepository.countOffPlanogramSerials(tenantId, branchId);
    return { offPlanogramSerialCount };
  },

  async listPlanogram(tenantId: string, branchId: string): Promise<PlanogramRow[]> {
    const [entries, milSettings, ditCode] = await Promise.all([
      planogramRepository.listByBranch(tenantId, branchId),
      planogramRepository.listMilByBranch(tenantId, branchId),
      reasonStatusRepository.findCodeId(tenantId, "inventory_system", "DIT"),
    ]);

    const milByModel = new Map(
      milSettings.map((m: { modelId: string; daysThreshold: number }) => [
        m.modelId,
        m.daysThreshold,
      ]),
    );

    const modelIds = entries.map((entry: { modelId: string }) => entry.modelId);
    const stockByModel = await planogramRepository.countStockByBranchModels(
      tenantId,
      branchId,
      modelIds,
    );

    const ditByModel =
      ditCode && modelIds.length > 0
        ? await planogramRepository.countInventoryByStatusForModels(
            tenantId,
            branchId,
            modelIds,
            ditCode.id,
          )
        : new Map<string, number>();

    return entries.map(
      (entry: {
        id: string;
        branchId: string;
        modelId: string;
        maxQty: number;
        maxQtyCalc: unknown;
        maxQtyEditedAt: Date | null;
        model: {
          id: string;
          skuCode: string;
          name: string;
          status: string;
          brand: { name: string } | null;
          series: { name: string } | null;
          priceLists?: PriceListPeriodRow[];
        };
      }) => {
        const price = resolveDisplayPriceList(entry.model.priceLists);
        return {
          id: entry.id,
          branchId: entry.branchId,
          modelId: entry.modelId,
          maxQty: entry.maxQty,
          maxQtyCalc: parseMaxQtyCalc(entry.maxQtyCalc),
          maxQtyEditedByHand: entry.maxQtyEditedAt != null,
          effectiveFrom: price.effectiveFrom,
          stockCount: stockByModel.get(entry.modelId) ?? 0,
          ditCount: ditByModel.get(entry.modelId) ?? 0,
          daysThreshold: milByModel.get(entry.modelId) ?? null,
          model: {
            id: entry.model.id,
            skuCode: entry.model.skuCode,
            name: entry.model.name,
            status: entry.model.status,
            srp: price.srp,
            series: entry.model.series?.name ?? null,
            brand: entry.model.brand,
          },
        };
      },
    );
  },

  async addModel(input: {
    tenantId: string;
    actorUserId: string;
    branchId: string;
    modelId: string;
    daysThreshold?: number;
  }) {
    const model = await masterDataRepository.findModel(input.tenantId, input.modelId);
    if (!model) throw new Error(`Model not found: ${input.modelId} (tenant: ${input.tenantId})`);
    if (model.status !== "active") throw new Error("Only active SKUs can be added to a planogram");

    const allowed = await planogramRepository.isModelAllowedForBranch(
      input.tenantId,
      input.branchId,
      input.modelId,
    );
    if (!allowed) {
      throw new PlanogramModelNotAllowedError();
    }

    const existing = await planogramRepository.findPlanogramEntry(
      input.tenantId,
      input.branchId,
      input.modelId,
    );
    if (existing) throw new Error("Model is already on this branch planogram");

    const entry = await planogramRepository.createEntry(input.tenantId, {
      branchId: input.branchId,
      modelId: input.modelId,
    });

    const milDays = input.daysThreshold ?? 30;
    if (milDays >= 1) {
      await planogramRepository.upsertMil(input.tenantId, {
        branchId: input.branchId,
        modelId: input.modelId,
        daysThreshold: milDays,
      });
    }

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "planogram.model_added",
      entityType: "BranchPlanogram",
      entityId: entry.id,
      metadata: { branchId: input.branchId, modelId: input.modelId },
    });

    return entry;
  },

  async addModels(input: {
    tenantId: string;
    actorUserId: string;
    branchId: string;
    modelIds: string[];
    daysThreshold?: number;
  }): Promise<{
    added: number;
    errors: { modelId: string; error: string; emptyReason?: PlanogramAddEmptyReason }[];
  }> {
    if (input.modelIds.length === 0) {
      throw new Error("Select at least one model");
    }

    let added = 0;
    const errors: {
      modelId: string;
      error: string;
      emptyReason?: PlanogramAddEmptyReason;
    }[] = [];

    for (const modelId of input.modelIds) {
      try {
        await planogramService.addModel({
          tenantId: input.tenantId,
          actorUserId: input.actorUserId,
          branchId: input.branchId,
          modelId,
          daysThreshold: input.daysThreshold,
        });
        added += 1;
      } catch (e) {
        if (e instanceof PlanogramModelNotAllowedError) {
          errors.push({
            modelId,
            error: e.message,
            emptyReason: e.emptyReason,
          });
        } else {
          errors.push({
            modelId,
            error: e instanceof Error ? e.message : "Failed to add model",
          });
        }
      }
    }

    return { added, errors };
  },

  async updateMaxQty(input: {
    tenantId: string;
    actorUserId: string;
    planogramId: string;
    maxQty: number;
  }) {
    if (input.maxQty < 1) throw new Error("Max Qty must be at least 1");

    const entry = await planogramRepository.findPlanogramEntryById(
      input.tenantId,
      input.planogramId,
    );
    if (!entry) throw new Error("Planogram entry not found");

    await planogramRepository.updateMaxQty(input.tenantId, input.planogramId, input.maxQty);

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "planogram.max_qty_updated",
      entityType: "BranchPlanogram",
      entityId: input.planogramId,
      metadata: { maxQty: input.maxQty },
    });
  },

  async updateMilDays(input: {
    tenantId: string;
    actorUserId: string;
    branchId: string;
    modelId: string;
    daysThreshold: number;
  }) {
    if (input.daysThreshold < 1) {
      throw new Error("MIL days threshold must be at least 1");
    }

    const entry = await planogramRepository.findPlanogramEntry(
      input.tenantId,
      input.branchId,
      input.modelId,
    );
    if (!entry) throw new Error("Model must be on planogram before setting MIL");

    await planogramRepository.upsertMil(input.tenantId, {
      branchId: input.branchId,
      modelId: input.modelId,
      daysThreshold: input.daysThreshold,
    });

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "planogram.mil_updated",
      entityType: "BranchMilSetting",
      entityId: `${input.branchId}:${input.modelId}`,
      metadata: { daysThreshold: input.daysThreshold },
    });
  },

  async removeModel(input: {
    tenantId: string;
    actorUserId: string;
    planogramId: string;
  }) {
    const entry = await planogramRepository.findPlanogramEntryById(
      input.tenantId,
      input.planogramId,
    );
    if (!entry) throw new Error("Planogram entry not found");

    const openOrders = await planogramRepository.listOpenOrdersForModel(
      input.tenantId,
      entry.branchId,
      entry.modelId,
    );
    if (openOrders.length > 0) {
      throw new Error(`Cannot remove model with open pending orders: ${describeOpenOrders(openOrders)}`);
    }

    await planogramRepository.deleteMil(input.tenantId, entry.branchId, entry.modelId);
    await planogramRepository.deleteEntry(input.tenantId, input.planogramId);

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "planogram.model_removed",
      entityType: "BranchPlanogram",
      entityId: input.planogramId,
      metadata: { branchId: entry.branchId, modelId: entry.modelId },
    });
  },

  /**
   * Remove several entries from one branch's planogram. Entries with open
   * pending orders (or not on this branch) are skipped and reported back; the
   * rest are removed.
   */
  async removeModels(input: {
    tenantId: string;
    actorUserId: string;
    branchId: string;
    planogramIds: string[];
  }): Promise<{ removed: number; errors: { planogramId: string; message: string }[] }> {
    const ids = [...new Set(input.planogramIds)];
    const errors: { planogramId: string; message: string }[] = [];
    let removed = 0;

    for (const planogramId of ids) {
      const entry = await planogramRepository.findPlanogramEntryById(input.tenantId, planogramId);
      if (!entry || entry.branchId !== input.branchId) {
        errors.push({ planogramId, message: "Planogram entry not found" });
        continue;
      }
      const openOrders = await planogramRepository.listOpenOrdersForModel(
        input.tenantId,
        entry.branchId,
        entry.modelId,
      );
      if (openOrders.length > 0) {
        errors.push({ planogramId, message: `Has open pending orders: ${describeOpenOrders(openOrders)}` });
        continue;
      }

      await planogramRepository.deleteMil(input.tenantId, entry.branchId, entry.modelId);
      await planogramRepository.deleteEntry(input.tenantId, planogramId);
      removed += 1;

      await auditService.log({
        tenantId: input.tenantId,
        userId: input.actorUserId,
        action: "planogram.model_removed",
        entityType: "BranchPlanogram",
        entityId: planogramId,
        metadata: { branchId: entry.branchId, modelId: entry.modelId, source: "bulk-remove" },
      });
    }

    return { removed, errors };
  },

  async listActiveModelsForAdd(
    tenantId: string,
    branchId: string,
  ): Promise<ActiveModelsForAddResult> {
    const [models, entries, allowedModelIds] = await Promise.all([
      masterDataRepository.listModels(tenantId) as Promise<
        { id: string; skuCode: string; name: string; status: string }[]
      >,
      planogramRepository.listByBranch(tenantId, branchId) as Promise<
        { modelId: string }[]
      >,
      planogramRepository.listAllowedModelIds(tenantId, branchId),
    ]);

    const onPlanogram = new Set(entries.map((e) => e.modelId));
    const activeModels = models.filter((m) => m.status === "active");
    const allowedActive = activeModels.filter((m) => allowedModelIds.has(m.id));
    const available = allowedActive.filter((m) => !onPlanogram.has(m.id));

    if (available.length > 0) {
      return {
        models: available.map((m) => ({
          id: m.id,
          skuCode: m.skuCode,
          name: m.name,
          status: m.status,
        })),
        emptyReason: null,
      };
    }

    if (allowedModelIds.size === 0) {
      return { models: [], emptyReason: "no_allowed_models" };
    }

    if (activeModels.length === 0) {
      return { models: [], emptyReason: "no_active_skus" };
    }

    if (allowedActive.length === 0) {
      return { models: [], emptyReason: "no_allowed_models" };
    }

    return { models: [], emptyReason: "all_already_on_planogram" };
  },

  async listModelCandidatesForAllowedList(tenantId: string, branchId: string) {
    const [models, allowedModelIds] = await Promise.all([
      masterDataRepository.listModels(tenantId) as Promise<
        { id: string; skuCode: string; name: string; status: string }[]
      >,
      planogramRepository.listAllowedModelIds(tenantId, branchId),
    ]);

    return models
      .filter((m) => m.status === "active" && !allowedModelIds.has(m.id))
      .map((m) => ({ id: m.id, skuCode: m.skuCode, name: m.name, status: m.status }));
  },

  async listAllowedModelsForBranch(tenantId: string, branchId: string) {
    const rows = await planogramRepository.listAllowedModelsForBranch(tenantId, branchId);
    return rows.map((r) => {
      const price = resolveDisplayPriceList(r.model.priceLists);
      return {
        id: r.id,
        modelId: r.modelId,
        effectiveFrom: price.effectiveFrom,
        model: {
          id: r.model.id,
          skuCode: r.model.skuCode,
          name: r.model.name,
          status: r.model.status,
          srp: price.srp,
          series: r.model.series?.name ?? null,
          brand: r.model.brand,
        },
      };
    });
  },

  async addAllowedModel(input: {
    tenantId: string;
    actorUserId: string;
    branchId: string;
    modelId: string;
  }) {
    const model = await masterDataRepository.findModel(input.tenantId, input.modelId);
    if (!model) throw new Error(`Model not found: ${input.modelId} (tenant: ${input.tenantId})`);

    const entry = await planogramRepository.addAllowedModel(
      input.tenantId,
      input.branchId,
      input.modelId,
    );

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "planogram.allowed_model_added",
      entityType: "BranchAllowedModel",
      entityId: entry.id,
      metadata: { branchId: input.branchId, modelId: input.modelId },
    });

    return entry;
  },

  async removeAllowedModel(input: {
    tenantId: string;
    actorUserId: string;
    branchId: string;
    modelId: string;
  }) {
    const onPlanogram = await planogramRepository.isModelOnBranchPlanogram(
      input.tenantId,
      input.branchId,
      input.modelId,
    );
    if (onPlanogram) {
      throw new Error("Cannot remove a model that is still on the branch planogram");
    }

    const openOrders = await planogramRepository.listOpenOrdersForModel(
      input.tenantId,
      input.branchId,
      input.modelId,
    );
    if (openOrders.length > 0) {
      throw new Error(`Cannot remove model with open pending orders: ${describeOpenOrders(openOrders)}`);
    }

    await planogramRepository.removeAllowedModel(input.tenantId, input.branchId, input.modelId);

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "planogram.allowed_model_removed",
      entityType: "BranchAllowedModel",
      entityId: `${input.branchId}:${input.modelId}`,
      metadata: { branchId: input.branchId, modelId: input.modelId },
    });
  },

  async setAllowedModelsForBranch(input: {
    tenantId: string;
    actorUserId: string;
    branchId: string;
    modelIds: string[];
  }) {
    const currentIds = await planogramRepository.listAllowedModelIds(
      input.tenantId,
      input.branchId,
    );
    const nextIds = new Set(input.modelIds);
    const removedIds = [...currentIds].filter((id) => !nextIds.has(id));

    for (const modelId of removedIds) {
      const onPlanogram = await planogramRepository.isModelOnBranchPlanogram(
        input.tenantId,
        input.branchId,
        modelId,
      );
      if (onPlanogram) {
        throw new Error("Cannot remove a model that is still on the branch planogram");
      }
      const openOrders = await planogramRepository.listOpenOrdersForModel(
        input.tenantId,
        input.branchId,
        modelId,
      );
      if (openOrders.length > 0) {
        throw new Error(`Cannot remove model with open pending orders: ${describeOpenOrders(openOrders)}`);
      }
    }

    await planogramRepository.bulkSetAllowedModels(
      input.tenantId,
      input.branchId,
      input.modelIds,
    );

    await auditService.log({
      tenantId: input.tenantId,
      userId: input.actorUserId,
      action: "planogram.allowed_model_added",
      entityType: "BranchAllowedModel",
      entityId: input.branchId,
      metadata: { branchId: input.branchId, modelIds: input.modelIds },
    });
  },

  async getMilAndCapacityAlertDetails(
    tenantId: string,
    branchIds: string[] | null,
  ) {
    if (branchIds && branchIds.length === 0) {
      return {
        belowCapacity: 0,
        milBreaches: 0,
        belowCapacityByBranch: new Map<string, number>(),
        milBreachesByBranch: new Map<string, number>(),
      };
    }

    const entries = await planogramRepository.listBelowCapacityAndMilBreaches(
      tenantId,
      branchIds,
    );

    const stkCode = await reasonStatusRepository.findCodeId(
      tenantId,
      "inventory_system",
      "STK",
    );

    const pairs = entries.map((entry) => ({
      branchId: entry.branchId,
      modelId: entry.modelId,
    }));
    const entryBranchIds = [...new Set(entries.map((entry) => entry.branchId))];

    const [stockByPair, milSettings, oldestByPair] = await Promise.all([
      stkCode
        ? planogramRepository.countStockByBranchModelPairs(
            tenantId,
            stkCode.id,
            pairs,
          )
        : Promise.resolve(new Map<string, number>()),
      planogramRepository.listMilByBranches(tenantId, entryBranchIds),
      stkCode
        ? planogramRepository.findOldestStockByBranchModelPairs(
            tenantId,
            stkCode.id,
            pairs,
          )
        : Promise.resolve(new Map<string, { updatedAt: Date }>()),
    ]);

    const milByPair = new Map(
      milSettings.map((mil) => [`${mil.branchId}:${mil.modelId}`, mil.daysThreshold]),
    );

    let belowCapacity = 0;
    let milBreaches = 0;
    const belowCapacityByBranch = new Map<string, number>();
    const milBreachesByBranch = new Map<string, number>();
    const now = Date.now();

    for (const entry of entries) {
      const pairKey = `${entry.branchId}:${entry.modelId}`;
      const stockCount = stockByPair.get(pairKey) ?? 0;
      if (stockCount < entry.maxQty) {
        belowCapacity += 1;
        belowCapacityByBranch.set(
          entry.branchId,
          (belowCapacityByBranch.get(entry.branchId) ?? 0) + 1,
        );
      }

      const milDays = milByPair.get(pairKey);
      const oldestStock = oldestByPair.get(pairKey);
      if (milDays != null && oldestStock) {
        const ageDays =
          (now - oldestStock.updatedAt.getTime()) / (1000 * 60 * 60 * 24);
        if (ageDays > milDays) {
          milBreaches += 1;
          milBreachesByBranch.set(
            entry.branchId,
            (milBreachesByBranch.get(entry.branchId) ?? 0) + 1,
          );
        }
      }
    }

    return {
      belowCapacity,
      milBreaches,
      belowCapacityByBranch,
      milBreachesByBranch,
    };
  },

  async getMilAndCapacityAlerts(tenantId: string, branchIds: string[] | null) {
    const details = await planogramService.getMilAndCapacityAlertDetails(
      tenantId,
      branchIds,
    );
    return {
      belowCapacity: details.belowCapacity,
      milBreaches: details.milBreaches,
    };
  },

  async getPlanogramIndex(
    tenantId: string,
    branches: { id: string; name: string; sapCode: string }[],
  ): Promise<{ branches: PlanogramIndexBranch[]; kpis: PlanogramIndexKpis }> {
    const branchIds = branches.map((branch) => branch.id);
    const [skuCounts, allowedByBranch] = await Promise.all([
      planogramRepository.countPlanogramRowsByBranch(tenantId, branchIds),
      planogramRepository.listAllowedSkuCodesByBranch(tenantId, branchIds),
    ]);

    const indexBranches = branches.map((branch) => ({
      id: branch.id,
      name: branch.name,
      sapCode: branch.sapCode,
      skuCount: skuCounts.get(branch.id) ?? 0,
      allowedSkuCodes: allowedByBranch.get(branch.id) ?? [],
    }));

    const withPlanogram = indexBranches.filter((branch) => branch.skuCount > 0).length;
    const skuRows = indexBranches.reduce((sum, branch) => sum + branch.skuCount, 0);

    return {
      branches: indexBranches,
      kpis: {
        totalBranches: indexBranches.length,
        withPlanogram,
        noPlanogram: indexBranches.length - withPlanogram,
        skuRows,
      },
    };
  },

  listModelsForOrder(tenantId: string, branchId: string, orderType: string) {
    if (orderType === "special") {
      return masterDataRepository.listModels(tenantId).then((models: { id: string; skuCode: string; name: string; status: string }[]) =>
        models
          .filter((m: { status: string }) => m.status === "active")
          .map((m: { id: string; skuCode: string; name: string }) => ({ id: m.id, sku: m.skuCode, name: m.name })),
      );
    }
    return planogramRepository.listPlanogramModelsForOrder(tenantId, branchId).then((rows: { model: { id: string; skuCode: string; name: string } }[]) =>
      rows.map((r: { model: { id: string; skuCode: string; name: string } }) => ({
        id: r.model.id,
        sku: r.model.skuCode,
        name: r.model.name,
      })),
    );
  },

  async validateOrderLines(
    tenantId: string,
    branchId: string,
    orderType: string,
    details: { modelId: string; quantity: number }[],
  ) {
    if (details.length === 0) {
      throw new Error("Order must include at least one line");
    }

    for (const line of details) {
      if (line.quantity < 1) {
        throw new Error("Quantity must be at least 1");
      }

      const model = await masterDataRepository.findModel(tenantId, line.modelId);
      if (!model) throw new Error("Model not found");
      if (model.status !== "active") {
        throw new Error(`SKU ${model.skuCode} is not active (${model.status})`);
      }

      if (orderType === "special") continue;

      const entry = await planogramRepository.findPlanogramEntry(
        tenantId,
        branchId,
        line.modelId,
      );
      if (!entry) {
        throw new Error(
          `SKU ${model.skuCode} is not on the branch planogram. Use a special order for off-planogram SKUs.`,
        );
      }

      const stockCount = await planogramRepository.countStockForModel(
        tenantId,
        branchId,
        line.modelId,
      );
      const remainingCapacity = Math.max(0, entry.maxQty - stockCount);
      if (line.quantity > remainingCapacity) {
        throw new Error(
          `Quantity for ${model.skuCode} exceeds Max Qty (${remainingCapacity} remaining of ${entry.maxQty})`,
        );
      }
    }
  },
};

"use client";

import { Plus, Trash2 } from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useState, useTransition } from "react";
import { toast } from "sonner";

import { LogisticsHistoryBody } from "@/app/(app)/logistics/_components/logistics-detail-ui";
import { printSlips } from "@/app/(app)/logistics/_components/slip-print";
import { transferSlipDocuments } from "@/app/(app)/logistics/_components/transfer-print";
import { transferAuditLabel, TransferTracker } from "@/app/(app)/logistics/_components/transfer-tracker";
import {
  CompactLineTable,
  CompactModelCell,
  type CompactLineColumn,
} from "@/components/compact-line-table";
import { DocumentAttachmentPicker } from "@/components/document-attachment-picker";
import { RecordFieldGrid, RecordReadout, RecordSection, RecordSheet } from "@/components/record-section";

import {
  approveTransferAction,
  executeTransferAction,
  listTransferBranchesAction,
  listTransferModelsAction,
  listTransferSerialsAction,
  receiveTransferAction,
  rejectTransferAction,
  rejectTransferSerialAction,
  uploadTransferAttachmentAction,
} from "@/features/logistics/actions/logistics.actions";
import type { LogisticsActionCapabilities } from "@/features/logistics/constants/logistics-permissions";
import {
  asWorkflowCode,
  TRANSFER_WORKFLOW_CODE,
  workflowStatusLabel,
  type WorkflowStatusOption,
} from "@/features/logistics/constants/workflow-codes";
import {
  DIFFERENT_DEALER_GROUP_MESSAGE,
  sameDealerGroup,
} from "@/features/logistics/lib/transfer-dealer-group";
import {
  TRANSFER_LINE_REMARKS_MAX,
  type TransferLineRemarks,
} from "@/features/logistics/lib/transfer-line-remarks";
import { canApproveTransferAt } from "@/features/logistics/lib/transfer-approver";
import { nextTransferNo } from "@/features/logistics/lib/transfer-number";
import {
  TRANSFER_LINE_STATUS,
  TRANSFER_LINE_STATUS_COLOR,
  TRANSFER_LINE_STATUS_LABEL,
  transferLineStatus,
} from "@/features/logistics/lib/transfer-line-status";
import { loadPrintLetterhead } from "@/features/settings/lib/load-print-letterhead";
import type {
  TransferDetail,
  TransferInventoryStatus,
} from "@/features/logistics/services/transfer-posting.service";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";

export interface TransferCreateInput {
  fromBranchId: string;
  toBranchId: string;
  quantity: number;
  serialNumberIds: string[];
  lineRemarks?: TransferLineRemarks;
  transferNo?: string;
}

export interface TransferCreateState {
  pending: boolean;
  ready: boolean;
}

export type TransferDocumentAction = "approve" | "reject" | "release";

export interface TransferDocumentActions {
  canApprove: boolean;
  canReject: boolean;
  canRelease: boolean;
  pending: boolean;
}

export interface TransferFormHandle {
  openDocumentAction: (action: TransferDocumentAction) => void;
}

export const TRANSFER_CREATE_FORM_ID = "transfer-create-form";

interface TransferFormProps {
  mode: "create" | "view";
  currentUserName?: string;
  capabilities?: LogisticsActionCapabilities;
  branchScope?: string[] | null;
  /** From `transferApprovalBranchIds`: the branches this person approves for, `null` for all. */
  approvalBranchIds?: string[] | null;
  detail?: TransferDetail | null;
  onSubmit?: (
    input: TransferCreateInput,
  ) => Promise<{ error?: string; id?: string; transferNo?: string }>;
  onCreated?: () => void;
  onUpdated?: () => void;
  onCreateStateChange?: (state: TransferCreateState) => void;
  actionsPlacement?: "inline" | "external";
  onDocumentActionsChange?: (state: TransferDocumentActions) => void;
  /** Page detail hides the number and status, and puts each section on a card. */
  layout?: "form" | "page";
  workflowStatuses?: readonly WorkflowStatusOption[];
}

interface DraftRow {
  key: string;
  modelId: string;
  serialNumberId: string;
  remarks: string;
}

interface ModelOption {
  id: string;
  skuCode: string;
  name: string;
}

interface FreeSerial {
  serialNumberId: string;
  serialNo: string;
  inventoryCode: string;
  inventoryStatus: TransferInventoryStatus;
}

/** Free serials per model, loaded on demand for the releasing branch a row's model is chosen on. */
interface SerialCache {
  branchId: string;
  byModel: Record<string, FreeSerial[]>;
}

const NO_SERIALS: FreeSerial[] = [];

type PendingConfirm =
  | { type: "approve" }
  | { type: "reject" }
  | { type: "release" }
  | { type: "receive"; serialNumberId: string; serialNo: string }
  | { type: "reject-serial"; serialNumberId: string; serialNo: string };

const APPROVE_NOTE =
  "Approval sends these units in transit to the receiving branch. They leave the releasing branch's stock, and the receiving branch's stock does not increase until each serial is accepted.";
const REJECT_NOTE = "Rejected requests release only the units reserved on this transfer.";
/** Only transfers approved before approval sent units in transit still need a release. */
const RELEASE_NOTE =
  "Release sends these units in transit. Stock at the receiving branch does not increase until they are accepted.";
const RECEIVE_NOTE =
  "This serial moves to the receiving branch as stock. Its delivery receipt number updates. The original delivery date stays the same.";
const REJECT_SERIAL_NOTE =
  "This serial stays at the releasing branch as stock. Say why it was rejected.";

const TRANSFER_DATE = new Intl.DateTimeFormat("en-PH", {
  year: "numeric",
  month: "short",
  day: "2-digit",
  timeZone: "Asia/Manila",
});

const POPOVER_CLASS = "z-[100]";
const SERIAL_POPOVER_CLASS = "z-[100] min-w-72";

let draftRowSeq = 0;

function nextDraftKey(): string {
  draftRowSeq += 1;
  return `draft-${draftRowSeq}`;
}

function emptyDraftRow(modelId = ""): DraftRow {
  return { key: nextDraftKey(), modelId, serialNumberId: "", remarks: "" };
}

function formatTransferDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return TRANSFER_DATE.format(date);
}

function inScope(scope: string[] | null, branchId: string): boolean {
  return scope === null || scope.includes(branchId);
}

function confirmTitle(confirm: PendingConfirm, transferNo: string): string {
  switch (confirm.type) {
    case "approve":
      return "Approve transfer?";
    case "reject":
      return "Reject transfer?";
    case "release":
      return "Release transfer?";
    case "receive":
      return `Accept ${confirm.serialNo} on ${transferNo}`;
    case "reject-serial":
      return `Reject ${confirm.serialNo} on ${transferNo}`;
    default: {
      const unreachable: never = confirm;
      return unreachable;
    }
  }
}

function confirmNote(type: PendingConfirm["type"]): string {
  switch (type) {
    case "approve":
      return APPROVE_NOTE;
    case "reject":
      return REJECT_NOTE;
    case "release":
      return RELEASE_NOTE;
    case "receive":
      return RECEIVE_NOTE;
    case "reject-serial":
      return REJECT_SERIAL_NOTE;
    default: {
      const unreachable: never = type;
      return unreachable;
    }
  }
}

function successMessage(confirm: PendingConfirm): string {
  switch (confirm.type) {
    case "approve":
      return "Transfer approved. Units are in transit";
    case "reject":
      return "Transfer rejected";
    case "release":
      return "Transfer released — units are in transit";
    case "receive":
      return "Serial accepted";
    case "reject-serial":
      return "Serial rejected";
    default: {
      const unreachable: never = confirm;
      return unreachable;
    }
  }
}

function modelLabel(model: { skuCode: string; name: string } | null | undefined): string {
  if (!model) return "—";
  return `${model.skuCode} — ${model.name}`;
}

function modelsLabel(models: readonly { skuCode: string; name: string }[]): string {
  return models.length > 0 ? models.map(modelLabel).join(", ") : "—";
}

type TransferLineRow = TransferDetail["lines"][number];

function InventoryStatusCell({ status }: { status: TransferInventoryStatus | null | undefined }) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  return <StatusCodeBadge code={status.code} name={status.name} color={status.color} />;
}

/** Received, rejected (with the receiving branch's reason), cancelled or still pending. */
function LineDecisionCell({ line, headerCode }: { line: TransferLineRow; headerCode: string }) {
  const status = transferLineStatus(line.decision, headerCode);
  const reason = status === TRANSFER_LINE_STATUS.REJECTED ? line.remarks : null;
  return (
    <div className="space-y-1">
      <StatusCodeBadge
        code={status}
        name={TRANSFER_LINE_STATUS_LABEL[status]}
        color={TRANSFER_LINE_STATUS_COLOR[status]}
      />
      {reason ? (
        <p className="text-xs break-words text-muted-foreground">Reason: {reason}</p>
      ) : null}
    </div>
  );
}

function transferLineColumns(
  headerCode: string,
  canReceive: boolean,
  pending: boolean,
  onAccept: (line: TransferLineRow) => void,
  onReject: (line: TransferLineRow) => void,
): CompactLineColumn<TransferLineRow>[] {
  const columns: CompactLineColumn<TransferLineRow>[] = [
    {
      id: "model",
      header: "Model",
      cell: (line) => <CompactModelCell code={line.skuCode} name={line.modelName} />,
    },
    {
      id: "serial",
      header: "Serial number",
      className: "w-48 font-mono",
      cell: (line) => line.serialNo,
    },
    {
      id: "status",
      header: "Unit status",
      className: "w-36",
      cell: (line) => <InventoryStatusCell status={line.inventoryStatus} />,
    },
    {
      id: "decision",
      header: "Request status",
      className: "w-40",
      cell: (line) => <LineDecisionCell line={line} headerCode={headerCode} />,
    },
    {
      id: "remarks",
      header: "Remarks",
      className: "w-56 break-words",
      cell: (line) => line.requestRemarks ?? "—",
    },
  ];
  if (!canReceive) return columns;
  columns.push({
    id: "action",
    header: "Action",
    align: "right",
    className: "w-44",
    cell: (line) => {
      if (!line.awaitingReceipt) return null;
      return (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="sm"
            disabled={pending}
            className="bg-emerald-600 text-white hover:bg-emerald-700"
            onClick={() => onAccept(line)}
          >
            Accept
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => onReject(line)}
          >
            Reject
          </Button>
        </div>
      );
    },
  });
  return columns;
}

function TransferLinesTable({
  lines,
  headerCode,
  canReceive,
  pending,
  onAccept,
  onReject,
  showHeading = true,
}: {
  lines: TransferLineRow[];
  /** Transfer header workflow code, so undecided serials on a rejected or cancelled request read that way. */
  headerCode: string;
  canReceive: boolean;
  pending: boolean;
  onAccept: (line: TransferLineRow) => void;
  onReject: (line: TransferLineRow) => void;
  showHeading?: boolean;
}) {
  return (
    <div>
      {showHeading ? (
        <div className="min-w-0">
          <p className="font-medium">Transfer details</p>
          <p className="text-xs text-muted-foreground">
            {lines.length} serial{lines.length === 1 ? "" : "s"}
          </p>
        </div>
      ) : null}
      <CompactLineTable
        rows={lines}
        getRowId={(line) => line.serialNumberId}
        columns={transferLineColumns(headerCode, canReceive, pending, onAccept, onReject)}
        searchText={(line) => [line.skuCode, line.modelName, line.serialNo, line.requestRemarks]}
        searchPlaceholder="Search serials…"
        itemLabel="serial"
        emptyMessage="No serials on this transfer."
        noMatchMessage="No matching serials."
        paginationInset={!showHeading}
      />
    </div>
  );
}

export function hasTransferDocumentAction(actions: TransferDocumentActions): boolean {
  return actions.canApprove || actions.canReject || actions.canRelease;
}

export function TransferDocumentActionButtons({
  actions,
  onAction,
}: {
  actions: TransferDocumentActions;
  onAction: (action: TransferDocumentAction) => void;
}) {
  const showRelease = actions.canRelease && !actions.canApprove;
  const showReject = actions.canReject && !showRelease;
  if (!actions.canApprove && !showRelease && !showReject) return null;
  return (
    <>
      {actions.canApprove ? (
        <Button type="button" disabled={actions.pending} onClick={() => onAction("approve")}>
          Approve
        </Button>
      ) : null}
      {showReject ? (
        <Button
          type="button"
          variant="outline"
          disabled={actions.pending}
          onClick={() => onAction("reject")}
        >
          Reject
        </Button>
      ) : null}
      {showRelease ? (
        <Button type="button" disabled={actions.pending} onClick={() => onAction("release")}>
          Release
        </Button>
      ) : null}
    </>
  );
}

type TransferWorkspaceKind =
  | "waiting"
  | "release"
  | "transit"
  | "accepted"
  | "stopped"
  | "recorded";

function transferWorkspaceKind(code: string): TransferWorkspaceKind {
  const known = asWorkflowCode(TRANSFER_WORKFLOW_CODE, code);
  if (!known) return "recorded";
  switch (known) {
    case TRANSFER_WORKFLOW_CODE.pending_tl:
    case TRANSFER_WORKFLOW_CODE.requested:
      return "waiting";
    case TRANSFER_WORKFLOW_CODE.for_transfer:
    case TRANSFER_WORKFLOW_CODE.approved:
      return "release";
    case TRANSFER_WORKFLOW_CODE.in_transit:
      return "transit";
    case TRANSFER_WORKFLOW_CODE.accepted:
      return "accepted";
    case TRANSFER_WORKFLOW_CODE.rejected:
    case TRANSFER_WORKFLOW_CODE.cancelled:
      return "stopped";
    case TRANSFER_WORKFLOW_CODE.draft:
    case TRANSFER_WORKFLOW_CODE.completed:
      return "recorded";
    default: {
      const unreachable: never = known;
      return unreachable;
    }
  }
}

function workspaceDescription(kind: TransferWorkspaceKind): string {
  switch (kind) {
    case "waiting":
      return "Review the releasing branch, receiving branch, models, and serials.";
    case "release":
      return "These units are approved and ready to leave the releasing branch.";
    case "transit":
      return "Accept each serial that has arrived.";
    case "accepted":
      return "These units were accepted at the receiving branch.";
    case "stopped":
      return "This transfer is closed. The branches, models, and serials stay here for reference.";
    case "recorded":
      return "Releasing branch, receiving branch, models, and serials.";
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

function showsBranches(kind: TransferWorkspaceKind): boolean {
  switch (kind) {
    case "waiting":
    case "release":
    case "accepted":
    case "stopped":
    case "recorded":
      return true;
    case "transit":
      return false;
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

function showsModel(kind: TransferWorkspaceKind): boolean {
  switch (kind) {
    case "waiting":
    case "release":
    case "stopped":
    case "recorded":
      return true;
    case "transit":
    case "accepted":
      return false;
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

function showsOnTheWay(kind: TransferWorkspaceKind): boolean {
  switch (kind) {
    case "transit":
      return true;
    case "waiting":
    case "release":
    case "accepted":
    case "stopped":
    case "recorded":
      return false;
    default: {
      const unreachable: never = kind;
      return unreachable;
    }
  }
}

function serialsStillOnTheWay(detail: TransferDetail): number {
  return detail.lines.filter((line) => line.awaitingReceipt && line.inventoryCode === "DIT").length;
}

function onTheWayLine(count: number): string {
  if (count === 1) return "1 serial is still on the way.";
  return `${count} serials are still on the way.`;
}

function transferAttachmentHref(attachmentId: string): string {
  return `/api/logistics/transfer-attachments/${encodeURIComponent(attachmentId)}`;
}

/** Uploads one file at a time after the transfer exists. Returns the first failure, if any. */
async function uploadTransferAttachments(transferId: string, files: readonly File[]): Promise<string | null> {
  for (const file of files) {
    const formData = new FormData();
    formData.set("transferId", transferId);
    formData.set("file", file);
    const result = await uploadTransferAttachmentAction(formData);
    if ("error" in result) return `${file.name}: ${result.error}`;
  }
  return null;
}

function TransferAttachmentLinks({ attachments }: { attachments: TransferDetail["attachments"] }) {
  if (attachments.length === 0) return <span className="text-muted-foreground">No files attached.</span>;
  return (
    <ul className="space-y-1">
      {attachments.map((attachment) => (
        <li key={attachment.id}>
          <a
            href={transferAttachmentHref(attachment.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all underline underline-offset-2 hover:text-primary"
          >
            {attachment.fileName}
          </a>
        </li>
      ))}
    </ul>
  );
}

function TransferPageWorkspace({
  detail,
  canReceive,
  pending,
  workflowStatuses,
  onAccept,
  onReject,
  onPrintSlips,
}: {
  detail: TransferDetail;
  canReceive: boolean;
  pending: boolean;
  workflowStatuses: readonly WorkflowStatusOption[];
  onAccept: (line: TransferLineRow) => void;
  onReject: (line: TransferLineRow) => void;
  onPrintSlips: (() => void) | null;
}) {
  const kind = transferWorkspaceKind(detail.status.code);
  const remarks = detail.notes?.trim() ?? "";

  return (
    <RecordSheet>
      <RecordSection title="Progress">
        <TransferTracker
          status={detail.status}
          history={detail.history}
          catalog={workflowStatuses}
        />
      </RecordSection>
      <RecordSection
        title={workflowStatusLabel(detail.status)}
        description={workspaceDescription(kind)}
        divided
      >
        {showsBranches(kind) ? (
          <RecordFieldGrid>
            <RecordReadout label="Releasing branch" value={detail.fromBranch.name} />
            <RecordReadout label="Receiving branch" value={detail.toBranch.name} />
            {showsModel(kind) ? (
              <RecordReadout
                label={detail.models.length > 1 ? "Models" : "Model"}
                value={modelsLabel(detail.models)}
                wide
              />
            ) : null}
            {remarks ? <RecordReadout label="Remarks" value={remarks} wide multiline /> : null}
          </RecordFieldGrid>
        ) : remarks ? (
          <RecordReadout label="Remarks" value={remarks} wide multiline />
        ) : null}
        {detail.attachments.length > 0 ? (
          <RecordReadout
            label="Attachments"
            value={<TransferAttachmentLinks attachments={detail.attachments} />}
            wide
          />
        ) : null}
        {showsOnTheWay(kind) ? (
          <p className="text-sm">{onTheWayLine(serialsStillOnTheWay(detail))}</p>
        ) : null}
      </RecordSection>
      <RecordSection title="Units" description="Serials on this transfer." divided>
        {onPrintSlips ? (
          <div className="mb-3 flex justify-end">
            <Button type="button" size="sm" variant="outline" onClick={onPrintSlips}>
              Print release slip and delivery receipt
            </Button>
          </div>
        ) : null}
        <TransferLinesTable
          lines={detail.lines}
          headerCode={detail.status.code}
          canReceive={canReceive}
          pending={pending}
          onAccept={onAccept}
          onReject={onReject}
          showHeading={false}
        />
      </RecordSection>
      <RecordSection title="History" divided>
        <LogisticsHistoryBody
          items={detail.history.map((row) => ({
            id: row.id,
            label: transferAuditLabel(row.action),
            actor: row.userName,
            at: row.at,
          }))}
        />
      </RecordSection>
    </RecordSheet>
  );
}

export const TransferForm = forwardRef<TransferFormHandle, TransferFormProps>(
  function TransferForm(
    {
      mode,
      currentUserName = "",
      capabilities,
      branchScope = null,
      approvalBranchIds = [],
      detail = null,
      onSubmit,
      onCreated,
      onUpdated,
      onCreateStateChange,
      actionsPlacement = "inline",
      onDocumentActionsChange,
      layout = "form",
      workflowStatuses = [],
    },
    ref,
  ) {
  const [pending, startTransition] = useTransition();
  const [branches, setBranches] = useState<
    { id: string; name: string; dealerId: string | null; releasable: boolean }[]
  >([]);
  const [rejectRemarks, setRejectRemarks] = useState("");
  const [modelSnapshot, setModelSnapshot] = useState<{ source: string; models: ModelOption[] }>({
    source: "",
    models: [],
  });
  const [serialCache, setSerialCache] = useState<SerialCache>({ branchId: "", byModel: {} });
  const [fromBranchId, setFromBranchId] = useState("");
  const [toBranchId, setToBranchId] = useState("");
  const [rows, setRows] = useState<DraftRow[]>(() => [emptyDraftRow()]);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [createdOn] = useState(() => formatTransferDate(new Date()));
  const [draftTransferNo] = useState(() => (mode === "create" ? nextTransferNo() : ""));
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);

  const models = modelSnapshot.source === fromBranchId ? modelSnapshot.models : [];
  const modelsLoading = mode === "create" && Boolean(fromBranchId) && modelSnapshot.source !== fromBranchId;
  const serialsByModel = serialCache.branchId === fromBranchId ? serialCache.byModel : {};
  const isModelLoaded = (modelId: string) => Object.hasOwn(serialsByModel, modelId);
  const serialsFor = (modelId: string) => serialsByModel[modelId] ?? NO_SERIALS;
  // Sorted, comma-joined so the fetch effect re-runs only when the set of unloaded models changes.
  const unloadedModelKey =
    mode === "create" && fromBranchId
      ? [...new Set(rows.map((row) => row.modelId).filter((id) => id && !isModelLoaded(id)))]
          .sort()
          .join(",")
      : "";
  const serialsLoading = unloadedModelKey !== "";

  useEffect(() => {
    if (mode !== "create") return;
    let cancelled = false;
    void listTransferBranchesAction().then((branchRows) => {
      if (cancelled) return;
      setBranches(branchRows);
      const preferredFrom = branchRows.find(
        (branch) => branch.releasable && inScope(branchScope, branch.id),
      );
      const sameDealer = branchRows.find(
        (branch) =>
          branch.id !== preferredFrom?.id &&
          sameDealerGroup(preferredFrom?.dealerId, branch.dealerId),
      );
      setFromBranchId((current) => current || preferredFrom?.id || "");
      setToBranchId((current) => current || sameDealer?.id || "");
    });
    return () => {
      cancelled = true;
    };
  }, [mode, branchScope]);

  useEffect(() => {
    if (mode !== "create" || !fromBranchId) return;
    const source = fromBranchId;
    let cancelled = false;
    void listTransferModelsAction(fromBranchId).then((result) => {
      if (cancelled) return;
      if ("error" in result && result.error) {
        setModelSnapshot({ source, models: [] });
        toast.error(result.error);
        return;
      }
      if (!("models" in result)) return;
      setModelSnapshot({ source, models: result.models });
    });
    return () => {
      cancelled = true;
    };
  }, [mode, fromBranchId]);

  useEffect(() => {
    if (!unloadedModelKey) return;
    const branchId = fromBranchId;
    let cancelled = false;
    const store = (modelId: string, serials: FreeSerial[]) => {
      setSerialCache((current) => ({
        branchId,
        byModel: { ...(current.branchId === branchId ? current.byModel : {}), [modelId]: serials },
      }));
      setRows((current) =>
        current.map((row) =>
          row.modelId === modelId &&
          row.serialNumberId &&
          !serials.some((serial) => serial.serialNumberId === row.serialNumberId)
            ? { ...row, serialNumberId: "" }
            : row,
        ),
      );
    };
    for (const modelId of unloadedModelKey.split(",")) {
      void listTransferSerialsAction(branchId, modelId).then((result) => {
        if (cancelled) return;
        if ("error" in result && result.error) {
          store(modelId, []);
          toast.error(result.error);
          return;
        }
        if (!("serials" in result)) return;
        store(modelId, result.serials);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [fromBranchId, unloadedModelKey]);

  const hasLines = Boolean(detail && detail.lines.length > 0);
  const waiting =
    detail?.status.code === TRANSFER_WORKFLOW_CODE.pending_tl ||
    detail?.status.code === TRANSFER_WORKFLOW_CODE.requested;
  const releasable =
    detail?.status.code === TRANSFER_WORKFLOW_CODE.for_transfer ||
    detail?.status.code === TRANSFER_WORKFLOW_CODE.approved;
  const canApprove = Boolean(
    hasLines &&
      waiting &&
      detail &&
      capabilities?.canApproveTl &&
      canApproveTransferAt(approvalBranchIds, detail.fromBranch.id),
  );
  const canReject = Boolean(
    waiting &&
      detail &&
      capabilities?.canRejectTransfer &&
      canApproveTransferAt(approvalBranchIds, detail.fromBranch.id),
  );
  const canRelease = Boolean(
    hasLines &&
      detail &&
      releasable &&
      capabilities?.canExecuteTransfer &&
      inScope(branchScope, detail.fromBranch.id),
  );
  const receivable = detail?.status.code === TRANSFER_WORKFLOW_CODE.in_transit;
  const canReceive = Boolean(
    hasLines &&
      detail &&
      receivable &&
      (capabilities?.canReceiveTransfer || capabilities?.canApproveTl) &&
      inScope(branchScope, detail.toBranch.id),
  );
  const dealersMatch = sameDealerGroup(
    branches.find((branch) => branch.id === fromBranchId)?.dealerId,
    branches.find((branch) => branch.id === toBranchId)?.dealerId,
  );
  const documentActions: TransferDocumentActions = {
    canApprove,
    canReject,
    canRelease,
    pending,
  };
  const selectedCount = rows.filter((row) => selectedKeys.has(row.key)).length;
  const allRowsSelected = rows.length > 0 && selectedCount === rows.length;
  const selectedIds = rows.map((row) => row.serialNumberId).filter(Boolean);
  const ready =
    mode === "create" &&
    Boolean(onSubmit) &&
    Boolean(fromBranchId) &&
    Boolean(toBranchId) &&
    fromBranchId !== toBranchId &&
    dealersMatch &&
    rows.length > 0 &&
    rows.every((row) => row.modelId && row.serialNumberId) &&
    new Set(selectedIds).size === selectedIds.length &&
    !serialsLoading;
  const canAddRow =
    mode === "create" &&
    models.length > 0 &&
    !serialsLoading &&
    rows.every((row) => row.serialNumberId);
  const emptyModelChosen = rows.some(
    (row) => row.modelId && isModelLoaded(row.modelId) && serialsFor(row.modelId).length === 0,
  );

  function warnIfDifferentDealer(fromId: string, toId: string) {
    const from = branches.find((branch) => branch.id === fromId);
    const to = branches.find((branch) => branch.id === toId);
    if (!from || !to || from.id === to.id) return;
    if (!sameDealerGroup(from.dealerId, to.dealerId)) {
      toast.error(DIFFERENT_DEALER_GROUP_MESSAGE);
    }
  }

  function resetDraft(nextFrom = "") {
    setFromBranchId(nextFrom);
    setModelSnapshot({ source: "", models: [] });
    setSerialCache({ branchId: "", byModel: {} });
    setRows([emptyDraftRow()]);
    setSelectedKeys(new Set());
    warnIfDifferentDealer(nextFrom, toBranchId);
  }

  function chooseReceiveBranch(nextTo: string) {
    setToBranchId(nextTo);
    warnIfDifferentDealer(fromBranchId, nextTo);
  }

  function setRowModel(key: string, modelId: string) {
    setRows((current) =>
      current.map((row) =>
        row.key === key && row.modelId !== modelId ? { ...row, modelId, serialNumberId: "" } : row,
      ),
    );
  }

  function setRowSerial(key: string, serialNumberId: string) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, serialNumberId } : row)),
    );
  }

  function setRowRemarks(key: string, remarks: string) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, remarks } : row)));
  }

  function addRow() {
    if (!canAddRow) return;
    setRows((current) => {
      // Carry the last row's model while it still has a free serial, since most requests repeat one.
      const lastModelId = current[current.length - 1]?.modelId ?? "";
      const taken = new Set(current.map((row) => row.serialNumberId));
      const hasFree = serialsFor(lastModelId).some((serial) => !taken.has(serial.serialNumberId));
      return [...current, emptyDraftRow(hasFree ? lastModelId : "")];
    });
  }

  function toggleAll(on: boolean) {
    setSelectedKeys(on ? new Set(rows.map((row) => row.key)) : new Set());
  }

  function toggleRow(key: string, on: boolean) {
    setSelectedKeys((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function removeKeys(keys: Set<string>) {
    if (keys.size === 0) return;
    setSelectedKeys((current) => {
      const next = new Set(current);
      keys.forEach((key) => next.delete(key));
      return next;
    });
    setRows((current) => {
      const next = current.filter((row) => !keys.has(row.key));
      return next.length === 0 ? [emptyDraftRow()] : next;
    });
  }

  function removeRow(key: string) {
    removeKeys(new Set([key]));
  }

  function removeSelected() {
    removeKeys(new Set(rows.filter((row) => selectedKeys.has(row.key)).map((row) => row.key)));
  }

  function requestSubmit() {
    if (mode !== "create" || !ready || !onSubmit || pending) return;
    setSubmitConfirmOpen(true);
  }

  function submit() {
    if (!ready || !onSubmit || pending) return;
    setSubmitConfirmOpen(false);
    const serialNumberIds = rows.map((row) => row.serialNumberId);
    const lineRemarks = Object.fromEntries(
      rows.map((row) => [row.serialNumberId, row.remarks]),
    );
    startTransition(async () => {
      const result = await onSubmit({
        fromBranchId,
        toBranchId,
        quantity: rows.length,
        serialNumberIds,
        lineRemarks,
        transferNo: draftTransferNo,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.transferNo ? `Transfer ${result.transferNo} submitted` : "Transfer submitted",
      );
      const attachError = result.id ? await uploadTransferAttachments(result.id, files) : null;
      if (attachError) {
        toast.error(`The transfer was saved, but a file was not attached. ${attachError}`);
      }
      onCreated?.();
    });
  }

  function runConfirmed() {
    if (!pendingConfirm || mode !== "view" || !detail) return;
    const action = pendingConfirm;
    startTransition(async () => {
      const result = await runTransferAction(detail.id, action, rejectRemarks);
      if ("error" in result && result.error) {
        toast.error(result.error);
        return;
      }
      const slip = action.type === "approve" ? approvedSlip(result) : null;
      if (slip) {
        printSlips(transferSlipDocuments(detail, slip), await loadPrintLetterhead("TRANSFER_SLIPS"));
      }
      toast.success(successMessage(action));
      setPendingConfirm(null);
      onUpdated?.();
    });
  }

  const transferNo = mode === "view" ? (detail?.transferNo ?? "") : draftTransferNo;

  const openDocumentAction = useCallback(
    (action: TransferDocumentAction) => {
      switch (action) {
        case "approve":
          if (!canApprove) return;
          setPendingConfirm({ type: "approve" });
          return;
        case "reject":
          if (!canReject) return;
          setPendingConfirm({ type: "reject" });
          return;
        case "release":
          if (!canRelease) return;
          setPendingConfirm({ type: "release" });
          return;
        default: {
          const unreachable: never = action;
          return unreachable;
        }
      }
    },
    [canApprove, canReject, canRelease],
  );

  useImperativeHandle(ref, () => ({ openDocumentAction }), [openDocumentAction]);

  useEffect(() => {
    if (mode !== "create") return;
    onCreateStateChange?.({ pending, ready });
  }, [mode, onCreateStateChange, pending, ready]);

  useEffect(() => {
    if (mode !== "view") return;
    onDocumentActionsChange?.({ canApprove, canReject, canRelease, pending });
  }, [mode, onDocumentActionsChange, canApprove, canReject, canRelease, pending]);

  const createdBy = mode === "view" ? (detail?.createdBy ?? "—") : currentUserName || "—";
  const createdDate =
    mode === "view" && detail?.createdAt ? formatTransferDate(detail.createdAt) : createdOn;
  const route =
    detail ? `${detail.fromBranch.name} → ${detail.toBranch.name}` : "";
  const pageLayout = layout === "page" && mode === "view";
  const branchFields = (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {pageLayout ? null : (
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Transfer No.</dt>
          <dd className="mt-1 text-sm font-medium">{transferNo || "—"}</dd>
        </div>
      )}
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">
          {mode === "create" ? (
            <label htmlFor="transfer-from-branch">Branch Release</label>
          ) : (
            "Branch Release"
          )}
        </dt>
        <dd className="mt-1 text-sm font-medium">
          {mode === "create" ? (
            <SearchableSelect
              id="transfer-from-branch"
              options={branches
                .filter((branch) => branch.releasable && inScope(branchScope, branch.id))
                .map((branch) => ({ id: branch.id, label: branch.name }))}
              value={fromBranchId}
              onChange={(next) => resetDraft(next)}
              placeholder="Select branch…"
              searchPlaceholder="Search branches…"
              disabled={pending}
              popoverClassName={POPOVER_CLASS}
            />
          ) : (
            (detail?.fromBranch.name ?? "—")
          )}
        </dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Created By</dt>
        <dd className="mt-1 text-sm font-medium">{createdBy}</dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">
          {mode === "create" ? (
            <label htmlFor="transfer-to-branch">Branch Receive</label>
          ) : (
            "Branch Receive"
          )}
        </dt>
        <dd className="mt-1 text-sm font-medium">
          {mode === "create" ? (
            <SearchableSelect
              id="transfer-to-branch"
              options={branches.map((branch) => ({ id: branch.id, label: branch.name }))}
              value={toBranchId}
              onChange={chooseReceiveBranch}
              placeholder="Select branch…"
              searchPlaceholder="Search branches…"
              disabled={pending}
              popoverClassName={POPOVER_CLASS}
            />
          ) : (
            (detail?.toBranch.name ?? "—")
          )}
          {mode === "create" && fromBranchId && toBranchId && !dealersMatch ? (
            <p className="mt-1 text-xs text-destructive">{DIFFERENT_DEALER_GROUP_MESSAGE}</p>
          ) : null}
        </dd>
      </div>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">Created Date</dt>
        <dd className="mt-1 text-sm font-medium">{createdDate || "—"}</dd>
      </div>
      {pageLayout ? null : (
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Transfer Status</dt>
          <dd className="mt-1 text-sm font-medium">
            {mode === "view" && detail ? (
              <StatusCodeBadge
                code={detail.status.code}
                name={detail.status.name}
                color={detail.status.color}
              />
            ) : (
              "New"
            )}
          </dd>
        </div>
      )}
      {mode === "create" ? (
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs text-muted-foreground">
            <label htmlFor="transfer-attachments">Attachments</label>
          </dt>
          <dd className="mt-1 text-sm">
            <DocumentAttachmentPicker
              id="transfer-attachments"
              files={files}
              onFilesChange={setFiles}
              disabled={pending}
            />
          </dd>
        </div>
      ) : detail ? (
        <div className="min-w-0 sm:col-span-2">
          <dt className="text-xs text-muted-foreground">Attachments</dt>
          <dd className="mt-1 text-sm">
            <TransferAttachmentLinks attachments={detail.attachments} />
          </dd>
        </div>
      ) : null}
    </dl>
  );

  return (
    <form
      id={mode === "create" ? TRANSFER_CREATE_FORM_ID : undefined}
      className={pageLayout ? "space-y-6" : "space-y-4"}
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === "create") requestSubmit();
      }}
    >
      {pageLayout && detail ? (
        <TransferPageWorkspace
          detail={detail}
          canReceive={canReceive}
          pending={pending}
          workflowStatuses={workflowStatuses}
          onPrintSlips={detail.rsNo && detail.drNo ? () => void printCurrentSlips(detail) : null}
          onAccept={(line) =>
            setPendingConfirm({
              type: "receive",
              serialNumberId: line.serialNumberId,
              serialNo: line.serialNo,
            })
          }
          onReject={(line) => {
            setRejectRemarks("");
            setPendingConfirm({
              type: "reject-serial",
              serialNumberId: line.serialNumberId,
              serialNo: line.serialNo,
            });
          }}
        />
      ) : (
        <>
        <section>{branchFields}</section>

      <section className="space-y-2">
        {mode === "create" ? <h3 className="font-medium">Transfer details</h3> : null}
        {mode === "view" ? (
          <TransferLinesTable
            lines={detail?.lines ?? []}
            headerCode={detail?.status.code ?? ""}
            canReceive={canReceive}
            pending={pending}
            onAccept={(line) =>
              setPendingConfirm({
                type: "receive",
                serialNumberId: line.serialNumberId,
                serialNo: line.serialNo,
              })
            }
            onReject={(line) => {
              setRejectRemarks("");
              setPendingConfirm({
                type: "reject-serial",
                serialNumberId: line.serialNumberId,
                serialNo: line.serialNo,
              });
            }}
          />
        ) : (
        <div className="min-w-0 overflow-x-auto rounded-md border">
          <table className="w-full min-w-[50rem] table-fixed text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th
                  className="w-10 px-2 py-2 align-middle font-medium text-muted-foreground"
                  scope="col"
                >
                  #
                </th>
                <th className="w-10 px-2 py-2 align-middle" scope="col">
                  <Checkbox
                    checked={allRowsSelected || (selectedCount > 0 ? "indeterminate" : false)}
                    onCheckedChange={(checked) => toggleAll(checked === true)}
                    disabled={pending}
                    aria-label="Select all serials"
                  />
                </th>
                <th className="px-2 py-2 align-middle font-medium text-muted-foreground" scope="col">
                  Model
                </th>
                <th className="px-2 py-2 align-middle font-medium text-muted-foreground" scope="col">
                  Serial number
                </th>
                <th
                  className="w-32 px-2 py-2 align-middle font-medium text-muted-foreground"
                  scope="col"
                >
                  Status
                </th>
                <th className="px-2 py-2 align-middle font-medium text-muted-foreground" scope="col">
                  Remarks
                </th>
                <th
                  className="w-32 px-2 py-2 align-middle font-medium text-muted-foreground"
                  scope="col"
                >
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    <span>Action</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="size-8 shrink-0 p-0"
                      disabled={pending || !canAddRow}
                      onClick={addRow}
                      aria-label="Add serial"
                      title="Add serial"
                    >
                      <Plus />
                    </Button>
                    {allRowsSelected ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 text-destructive hover:text-destructive"
                        disabled={pending}
                        onClick={removeSelected}
                        aria-label="Delete selected serials"
                        title="Delete selected serials"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    ) : null}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
            {rows.map((row, index) => {
                  const rowSerials = serialsFor(row.modelId);
                  const rowSerialsLoading = Boolean(row.modelId) && !isModelLoaded(row.modelId);
                  const taken = new Set(
                    rows
                      .filter((other) => other.key !== row.key && other.serialNumberId)
                      .map((other) => other.serialNumberId),
                  );
                  const serialOptions = rowSerials
                    .filter(
                      (serial) =>
                        serial.serialNumberId === row.serialNumberId ||
                        !taken.has(serial.serialNumberId),
                    )
                    .map((serial) => ({
                      id: serial.serialNumberId,
                      label: serial.serialNo,
                      description: serial.inventoryStatus.name,
                    }));
                  return (
                    <tr key={row.key} className="border-t">
                      <td className="px-2 py-2 align-middle tabular-nums text-muted-foreground">
                        {index + 1}
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <Checkbox
                          checked={selectedKeys.has(row.key)}
                          onCheckedChange={(checked) => toggleRow(row.key, checked === true)}
                          disabled={pending}
                          aria-label={`Select serial ${index + 1}`}
                        />
                      </td>
                      <td className="min-w-0 overflow-hidden px-2 py-2 align-middle">
                        <SearchableSelect
                          options={models.map((model) => ({
                            id: model.id,
                            label: modelLabel(model),
                          }))}
                          ariaLabel={`Model for row ${index + 1}`}
                          value={row.modelId}
                          onChange={(next) => setRowModel(row.key, next)}
                          placeholder={modelsLoading ? "Loading models…" : "Select model…"}
                          searchPlaceholder="Search models…"
                          emptyMessage="No free serials for a model at this branch."
                          disabled={pending || modelsLoading || models.length === 0}
                          popoverClassName={POPOVER_CLASS}
                        />
                      </td>
                      <td className="min-w-0 overflow-hidden px-2 py-2 align-middle">
                        <SearchableSelect
                          options={serialOptions}
                          ariaLabel={`Serial for row ${index + 1}`}
                          value={row.serialNumberId}
                          onChange={(next) => setRowSerial(row.key, next)}
                          placeholder={
                            !row.modelId
                              ? "Select a model first…"
                              : rowSerialsLoading
                                ? "Loading serials…"
                                : "Select serial…"
                          }
                          searchPlaceholder="Search serials…"
                          emptyMessage="No stock or defective serials are free for this model."
                          disabled={
                            pending || !row.modelId || rowSerialsLoading || rowSerials.length === 0
                          }
                          popoverClassName={SERIAL_POPOVER_CLASS}
                        />
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <InventoryStatusCell
                          status={
                            rowSerials.find((serial) => serial.serialNumberId === row.serialNumberId)
                              ?.inventoryStatus
                          }
                        />
                      </td>
                      <td className="min-w-0 px-2 py-2 align-middle">
                        <Input
                          value={row.remarks}
                          onChange={(event) => setRowRemarks(row.key, event.target.value)}
                          disabled={pending}
                          maxLength={TRANSFER_LINE_REMARKS_MAX}
                          aria-label={`Remarks for row ${index + 1}`}
                        />
                      </td>
                      <td className="px-2 py-2 align-middle">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8 text-destructive hover:text-destructive"
                          disabled={pending}
                          onClick={() => removeRow(row.key)}
                          aria-label={`Remove serial row ${index + 1}`}
                          title="Delete"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
        )}

        {mode === "view" && actionsPlacement === "inline" && hasTransferDocumentAction(documentActions) ? (
          <div className="flex justify-end gap-2">
            <TransferDocumentActionButtons actions={documentActions} onAction={openDocumentAction} />
          </div>
        ) : null}

        {mode === "create" && fromBranchId && toBranchId && fromBranchId === toBranchId ? (
          <p className="text-sm text-muted-foreground">
            Releasing and receiving branches must be different.
          </p>
        ) : null}
        {mode === "create" && fromBranchId && !modelsLoading && models.length === 0 ? (
          <p
            role="status"
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          >
            No stock or defective serials are free at this branch.
          </p>
        ) : null}
        {mode === "create" && emptyModelChosen ? (
          <p
            role="status"
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
          >
            No stock or defective serials are free for a chosen model.
          </p>
        ) : null}
        {!pageLayout && detail?.notes?.trim() ? (
          <div className="space-y-1.5">
            <p className="text-sm text-muted-foreground">Remarks</p>
            <p className="text-sm whitespace-pre-wrap">{detail.notes}</p>
          </div>
        ) : null}
      </section>

      {mode === "view" && detail ? (
          <section className="space-y-2">
            <h3 className="font-medium">History</h3>
            {detail.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">No history yet.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {detail.history.map((row) => (
                  <li key={row.id}>
                    {transferAuditLabel(row.action)}
                    {row.userName ? ` · ${row.userName}` : ""} ·{" "}
                    {new Date(row.at).toLocaleString()}
                  </li>
                ))}
              </ul>
            )}
          </section>
      ) : null}
        </>
      )}

      <AlertDialog
        open={submitConfirmOpen}
        onOpenChange={(open) => {
          if (!open && !pending) setSubmitConfirmOpen(false);
        }}
      >
        <AlertDialogContent className="z-[80]" overlayClassName="z-[70]">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure you want to submit this transfer?</AlertDialogTitle>
            <AlertDialogDescription>
              The selected serials are reserved until this transfer is approved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={pending}>
              No
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              Yes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingConfirm !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setPendingConfirm(null);
        }}
      >
        <AlertDialogContent className="z-[80]" overlayClassName="z-[70]">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingConfirm ? confirmTitle(pendingConfirm, transferNo) : "Confirm"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingConfirm?.type === "receive" ? (
                <>
                  Serial{" "}
                  <span className="font-mono text-foreground">{pendingConfirm.serialNo}</span>.{" "}
                  {RECEIVE_NOTE}
                </>
              ) : pendingConfirm ? (
                <>
                  Transfer <span className="font-medium text-foreground">{transferNo}</span>
                  {route ? ` (${route}). ` : ". "}
                  {confirmNote(pendingConfirm.type)}
                </>
              ) : (
                "Confirm this transfer action."
              )}
            </AlertDialogDescription>
            {pendingConfirm?.type === "reject-serial" ? (
              <Textarea
                value={rejectRemarks}
                onChange={(event) => setRejectRemarks(event.target.value)}
                placeholder="Why was this serial rejected?"
                maxLength={500}
                className="mt-3"
              />
            ) : null}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={
                pending ||
                (pendingConfirm?.type === "reject-serial" && rejectRemarks.trim().length === 0)
              }
              onClick={(event) => {
                event.preventDefault();
                runConfirmed();
              }}
            >
              {pendingConfirm?.type === "receive"
                ? "Accept"
                : pendingConfirm?.type === "reject-serial"
                  ? "Reject"
                  : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
  },
);

function approvedSlip(result: object): { rsNo: string; drNo: string } | null {
  const row = result as { rsNo?: unknown; drNo?: unknown };
  if (typeof row.rsNo !== "string" || typeof row.drNo !== "string") return null;
  return { rsNo: row.rsNo, drNo: row.drNo };
}

async function printCurrentSlips(detail: TransferDetail) {
  if (!detail.rsNo || !detail.drNo) return;
  printSlips(transferSlipDocuments(detail), await loadPrintLetterhead("TRANSFER_SLIPS"));
}

function runTransferAction(id: string, action: PendingConfirm, remarks: string) {
  switch (action.type) {
    case "approve":
      return approveTransferAction(id);
    case "reject":
      return rejectTransferAction(id);
    case "release":
      return executeTransferAction(id);
    case "receive":
      return receiveTransferAction(id, { serialNumberIds: [action.serialNumberId] });
    case "reject-serial":
      return rejectTransferSerialAction(id, {
        serialNumberId: action.serialNumberId,
        remarks,
      });
    default: {
      const unreachable: never = action;
      throw unreachable;
    }
  }
}

"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import { toast } from "sonner";

import {
  addServiceCenterLocationAction,
  createServiceCenterAction,
  deleteServiceCenterLocationAction,
  setServiceCenterDefaultLocationAction,
  listServiceCenterFormOptionsAction,
  syncServiceCentersFromSapAction,
} from "@/features/service-centers/actions/service-center.actions";
import { SapSyncButton } from "@/features/sap/components/sap-sync-button";
import {
  DeleteConfirmDialog,
  uniqueSearchSuggestions,
  useClientTablePagination,
} from "@/components/data-table";
import {
  DataTable,
  useClientTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { LocationsDialog, type LocationRow } from "@/components/locations-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { matchesTableSearch } from "@/utils/match-table-search";

const centerColumn = createColumnHelper<DataTableFeatures, CenterRow>();

interface CenterRow {
  id: string;
  sapCode: string;
  name: string;
  status: string;
  area: { name: string } | null;
  locations: LocationRow[];
}

export function ServiceCentersTable({
  centers,
  canSync,
}: {
  centers: CenterRow[];
  canSync: boolean;
}) {
  const router = useRouter();
  /**
   * Local copy of the server rows so edits can show immediately, re-seeded whenever the
   * server sends a new list. Adjusted during render rather than in an effect: an effect
   * would paint the stale list for a frame first, and React re-runs this render before
   * committing anything to the DOM.
   */
  const [rows, setRows] = useState(centers);
  const [seeded, setSeeded] = useState(centers);
  if (seeded !== centers) {
    setSeeded(centers);
    setRows(centers);
  }
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();
  const [deletingLocation, setDeletingLocation] = useState<{
    centerId: string;
    location: LocationRow;
  } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [sapCode, setSapCode] = useState("");
  const [name, setName] = useState("");
  const [areaId, setAreaId] = useState("");
  const [areas, setAreas] = useState<{ id: string; name: string }[]>([]);
  const [locationsCenterId, setLocationsCenterId] = useState<string | null>(null);
  const locationsCenter = useMemo(() => {
    const center = rows.find((row) => row.id === locationsCenterId);
    return center ? { ...center, code: center.sapCode } : null;
  }, [rows, locationsCenterId]);

  const filtered = useMemo(
    () =>
      rows.filter((row) =>
        matchesTableSearch(query, [
          row.sapCode,
          row.name,
          row.area?.name ?? "",
          ...row.locations.map((l) => l.code),
        ]),
      ),
    [rows, query],
  );

  const suggestions = useMemo(
    () =>
      uniqueSearchSuggestions(
        rows.map((row) => row.sapCode),
        rows.map((row) => row.name),
        rows.map((row) => row.area?.name),
        rows.flatMap((row) => row.locations.map((l) => l.code)),
      ),
    [rows],
  );

  const sort = useClientTableSort(filtered, {
    sapCode: (row) => row.sapCode,
    name: (row) => row.name,
    area: (row) => row.area?.name,
  });
  const {
    page,
    setPage,
    pageSize,
    setPageSize,
    total,
    totalPages,
    pageItems,
  } = useClientTablePagination(sort.sorted, {
    resetKey: `${query}:${sort.sortKey}:${sort.sortDir}`,
  });

  async function loadAreas() {
    if (areas.length) return;
    const opts = await listServiceCenterFormOptionsAction();
    setAreas(opts.areas);
  }

  function resetAddForm() {
    setSapCode("");
    setName("");
    setAreaId("");
  }

  function onAddOpenChange(open: boolean) {
    setAddOpen(open);
    if (open) {
      void loadAreas();
    } else {
      resetAddForm();
    }
  }

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await createServiceCenterAction({
        sapCode,
        name,
        areaId: areaId || null,
      });
      if (result.error) {
        toast.error(String(result.error));
        return;
      }
      toast.success("Service center created");
      onAddOpenChange(false);
      router.refresh();
    });
  }

  const addLocation = useCallback(
    (serviceCenterId: string, code: string, name: string, onAdded: () => void) => {
      startTransition(async () => {
        const result = await addServiceCenterLocationAction({ serviceCenterId, code, name });
        if (result.error) {
          toast.error(String(result.error));
          return;
        }
        toast.success("Location added");
        if (result.location) {
          const location = result.location;
          setRows((currentRows) =>
            currentRows.map((center) =>
              center.id === serviceCenterId
                ? { ...center, locations: [...center.locations, location] }
                : center,
            ),
          );
        }
        onAdded();
        router.refresh();
      });
    },
    [router],
  );

  function setDefaultLocation(serviceCenterId: string, locationId: string, isDefault: boolean) {
    startTransition(async () => {
      const result = await setServiceCenterDefaultLocationAction({
        serviceCenterId,
        locationId,
        isDefault,
      });
      if (result.error) {
        toast.error(String(result.error));
        return;
      }
      toast.success(isDefault ? "Default location set" : "Default location cleared");
      setRows((currentRows) =>
        currentRows.map((center) =>
          center.id === serviceCenterId
            ? {
                ...center,
                locations: center.locations.map((location) => ({
                  ...location,
                  isDefault: isDefault && location.id === locationId,
                })),
              }
            : center,
        ),
      );
      router.refresh();
    });
  }

  function removeLocation() {
    if (!deletingLocation) return;
    const { centerId, location } = deletingLocation;

    startTransition(async () => {
      const result = await deleteServiceCenterLocationAction(location.id);
      if (result.error) {
        toast.error(String(result.error));
        return;
      }
      toast.success("Location removed");
      setRows((currentRows) =>
        currentRows.map((center) =>
          center.id === centerId
            ? {
                ...center,
                locations: center.locations.filter((loc) => loc.id !== location.id),
              }
            : center,
        ),
      );
      setDeletingLocation(null);
      router.refresh();
    });
  }

  const emptyMessage =
    rows.length === 0
      ? "No service centers yet."
      : "No service centers match your search.";

  const columns = useMemo(() => {
    const cols: DataTableColumn<CenterRow>[] = [
      centerColumn.display({
        id: "sapCode",
        header: "SAP",
        enableSorting: true,
        cell: ({ row }) => row.original.sapCode,
      }),
      centerColumn.display({
        id: "name",
        header: "Name",
        enableSorting: true,
        cell: ({ row }) => row.original.name,
      }),
      centerColumn.display({
        id: "area",
        header: "Area",
        enableSorting: true,
        cell: ({ row }) => row.original.area?.name ?? "—",
      }),
      centerColumn.display({
        id: "locations",
        header: "Locations",
        enableSorting: false,
        cell: ({ row }) => (
          <Button size="sm" variant="ghost" onClick={() => setLocationsCenterId(row.original.id)}>
            <MapPin className="mr-1 h-3.5 w-3.5" />
            {row.original.locations.length} location
            {row.original.locations.length === 1 ? "" : "s"}
          </Button>
        ),
      }),
    ];
    return cols;
  }, []);

  return (
    <div className="space-y-4">
      <DataTable
        data={pageItems}
        columns={columns}
        getRowId={(row) => row.id}
        manualSorting
        manualPagination
        enableSorting
        sorting={{
          sortKey: sort.sortKey,
          sortDir: sort.sortDir,
          onSort: sort.toggleSort,
        }}
        stickyHeader
        search={{
          value: query,
          onChange: setQuery,
          placeholder: "Search service centers…",
          suggestions,
        }}
        toolbarActions={
          <>
            {canSync ? (
              <SapSyncButton
                syncKey="service-center"
                noun={{ one: "service centre", many: "service centres" }}
                onSync={syncServiceCentersFromSapAction}
              />
            ) : null}
            {/* DO NOT DELETE - SAP is the source of truth for service centers, so they
                are created only by the sync above. Restoring this also needs the `Plus`
                icon import (lucide-react).
            <Button type="button" size="sm" onClick={() => onAddOpenChange(true)}>
              <Plus className="size-3.5" />
              Add center
            </Button> */}
          </>
        }
        empty={pageItems.length === 0}
        emptyMessage={emptyMessage}
        pageSize={{ value: pageSize, onChange: setPageSize }}
        pagination={{
          total,
          page,
          totalPages,
          itemLabel: "service center",
          onPageChange: setPage,
        }}
      />

      <Sheet open={addOpen} onOpenChange={onAddOpenChange}>
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md"
        >
          <SheetHeader className="border-b border-border/60 px-4 py-4 text-left">
            <SheetTitle>Add service center</SheetTitle>
            <SheetDescription>
              Create a service center with SAP code, name, and optional area.
            </SheetDescription>
          </SheetHeader>
          <form onSubmit={handleCreate} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="sc-sap">SAP code</Label>
                <Input
                  id="sc-sap"
                  value={sapCode}
                  onChange={(e) => setSapCode(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sc-name">Name</Label>
                <Input
                  id="sc-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <SearchableSelect
                label="Area"
                id="sc-area"
                options={areas.map((a) => ({ id: a.id, label: a.name }))}
                value={areaId}
                onChange={setAreaId}
                allowClear
                placeholder="—"
                searchPlaceholder="Search areas…"
                disabled={pending}
              />
            </div>
            <SheetFooter className="border-t border-border/60">
              <Button
                type="button"
                variant="outline"
                onClick={() => onAddOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !sapCode || !name}>
                Add center
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <LocationsDialog
        owner={locationsCenter}
        ownerNoun="service center"
        descriptionLead="Stock locations inside"
        pending={pending}
        onOpenChange={(open) => {
          if (!open) setLocationsCenterId(null);
        }}
        onAdd={addLocation}
        onSetDefault={(centerId, location, isDefault) =>
          setDefaultLocation(centerId, location.id, isDefault)
        }
        onRemove={(centerId, location) => setDeletingLocation({ centerId, location })}
      />

      <DeleteConfirmDialog
        open={Boolean(deletingLocation)}
        onOpenChange={(open) => !open && setDeletingLocation(null)}
        title="Remove location?"
        description={
          deletingLocation
            ? `Remove location ${deletingLocation.location.code}?`
            : "Remove this location?"
        }
        confirmLabel="Remove"
        onConfirm={removeLocation}
        pending={pending}
      />
    </div>
  );
}

import {
  Barcode,
  Building2,
  CalendarClock,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  Clock,
  History,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LayoutTemplate,
  MapPin,
  Network,
  Plug,
  ScrollText,
  Settings,
  Shield,
  Store,
  Tags,
  Truck,
  Users,
} from "lucide-react";

import type { NavEntry } from "@/config/app-navigation";
import { BRANCH_QUOTA_ACCESS } from "@/features/branch-quotas/constants/branch-quota-permissions";
import { CUSTOM_DASHBOARD_ACCESS } from "@/features/custom-dashboards/constants/custom-dashboard-permissions";

/**
 * Sidebar for a customer-tenant Super Admin.
 * Same permission fields as the matching links in app navigation, with no queue counts.
 * Overview, P-Count Dashboard, and Market Survey stay visible without
 * inventory, reports, or competitor permissions. Operations and Sales are omitted.
 */
export const setupNavigation: NavEntry[] = [
  {
    type: "group",
    label: "Setup",
    icon: Settings,
    defaultOpen: true,
    items: [
      {
        href: "/setup",
        label: "Home",
        icon: LayoutDashboard,
        exact: true,
      },
    ],
  },
  {
    type: "group",
    label: "Dashboard",
    icon: LayoutDashboard,
    defaultOpen: true,
    items: [
      {
        label: "Dashboard",
        icon: LayoutDashboard,
        items: [
          {
            href: "/dashboard",
            label: "Overview",
            icon: LayoutDashboard,
            exact: true,
          },
          {
            href: "/dashboard/pcount",
            label: "P-Count Dashboard",
            icon: ClipboardList,
           // badge: "new",
          },
          {
            href: "/dashboard/site-traffic",
            label: "Site Traffic",
            icon: Users,
            anyPermissions: ["users.manage", "audit_logs.view"],
          },
          {
            href: "/competitors",
            label: "Market Survey",
            icon: ChartColumn,
          },
          {
            href: "/dashboard/custom",
            label: "Custom Dashboards",
            icon: LayoutTemplate,
            anyPermissions: CUSTOM_DASHBOARD_ACCESS,
          },
        ],
      },
    ],
  },
  {
    type: "group",
    label: "Organization",
    icon: Building2,
    defaultOpen: true,
    items: [
      {
        label: "Organization",
        icon: Building2,
        items: [
          {
            href: "/settings/company",
            label: "Company",
            icon: Building2,
            permission: "company.view",
          },
          {
            href: "/settings/departments",
            label: "Departments",
            icon: Network,
            permission: "departments.manage",
          },
          {
            href: "/settings/status",
            label: "Status",
            icon: Clock,
            permission: "status_settings.manage",
          },
        ],
      },
    ],
  },
  {
    type: "group",
    label: "People",
    icon: Users,
    defaultOpen: true,
    items: [
      {
        label: "People",
        icon: Users,
        items: [
          {
            href: "/settings/users",
            label: "Users",
            icon: Users,
            permission: "users.manage",
          },
          {
            href: "/settings/roles",
            label: "Roles",
            icon: Shield,
            permission: "roles.manage",
          },
          {
            href: "/settings/permissions",
            label: "Permissions",
            icon: KeyRound,
            permission: "roles.manage",
          },
        ],
      },
    ],
  },
  {
    type: "group",
    label: "Places",
    icon: MapPin,
    defaultOpen: true,
    items: [
      {
        label: "Places",
        icon: MapPin,
        items: [
          {
            href: "/settings/aors",
            label: "AORs",
            icon: Network,
            anyPermissions: ["aors.view", "aors.manage"],
          },
          {
            href: "/settings/branches",
            label: "Branches",
            icon: MapPin,
            permission: "branches.manage",
          },
          {
            href: "/settings/warehouses",
            label: "Warehouses",
            icon: Building2,
            permission: "warehouses.manage",
          },
          {
            href: "/settings/service-centers",
            label: "Service centers",
            icon: Building2,
            permission: "service_centers.manage",
          },
          {
            href: "/settings/dealers",
            label: "Dealers",
            icon: Store,
            permission: "dealers.manage",
          },
        ],
      },
    ],
  },
  {
    type: "group",
    label: "Catalog and lookups",
    icon: Tags,
    defaultOpen: true,
    items: [
      {
        href: "/settings/master-data",
        label: "Master data",
        icon: Tags,
        permission: "master_data.manage",
      },
    ],
  },
  {
    type: "group",
    label: "Rules",
    icon: CalendarClock,
    defaultOpen: true,
    items: [
      {
        label: "Rules",
        icon: CalendarClock,
        items: [
          {
            href: "/settings/branch-quotas",
            label: "Branch quotas",
            icon: ChartColumn,
            anyPermissions: BRANCH_QUOTA_ACCESS,
          },
          {
            href: "/settings/planning",
            label: "Planning & Forecast",
            icon: LayoutGrid,
            anyPermissions: ["forecast.manage", "planogram.manage"],
            exact: true,
          },
          {
            href: "/settings/ordering",
            label: "Ordering policy",
            icon: CalendarClock,
            anyPermissions: ["ordering_settings.view", "ordering_settings.manage"],
          },
          {
            href: "/settings/planogram",
            label: "Planogram",
            icon: LayoutGrid,
            anyPermissions: ["planogram.view", "planogram.manage"],
          },
        ],
      },
    ],
  },
  {
    type: "group",
    label: "Audit Logs",
    icon: History,
    defaultOpen: true,
    items: [
      {
        label: "Logs",
        icon: History,
        items: [
          {
            href: "/audit-logs/system",
            label: "System logs",
            icon: ClipboardList,
            permission: "audit_logs.view",
          },
          {
            href: "/audit-logs/serial-numbers",
            label: "Serial number logs",
            icon: Barcode,
            permission: "serial_logs.view",
          },
          {
            href: "/audit-logs/inventory-approvals",
            label: "Inventory approvals",
            icon: ClipboardCheck,
            permission: "inventory_approvals.view",
          },
        ],
      },
    ],
  },
  {
    type: "link",
    href: "/policies",
    label: "Policies",
    icon: ScrollText,
    anyPermissions: ["policies.view", "policies.create", "policies.approve"],
  },
  {
    type: "group",
    label: "Integrations",
    icon: Plug,
    defaultOpen: true,
    items: [
      {
        label: "Integrations",
        icon: Plug,
        items: [
          {
            href: "/settings/sap-integration",
            label: "SAP integration",
            icon: Truck,
            // SAP_INTEGRATION_PAGE_PERMISSIONS (that module imports server-only auth code).
            anyPermissions: ["sap.manage", "sap.schedule"],
          },
        ],
      },
    ],
  },
];

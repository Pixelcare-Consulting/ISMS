import { PageHeader } from "@/app/(app)/_components/page-header";
import type { PageTutorialContent } from "@/components/page-tutorial/types";
import {
  GroupedRouteTabs,
  RouteTabs,
  type RouteTabGroup,
  type RouteTabItem,
} from "@/components/navigation/route-tabs";

interface SectionLayoutProps {
  title: string;
  description?: string;
  tutorial?: PageTutorialContent;
  /** Omit when the top nav dropdown already lists the same routes. */
  tabs?: RouteTabItem[];
  /** Grouped, horizontally scrollable tab bar (takes precedence over `tabs`). */
  tabGroups?: RouteTabGroup[];
  actions?: React.ReactNode;
  /** Sits on the title row, after the heading. */
  titleAside?: React.ReactNode;
  children: React.ReactNode;
  tabVariant?: "pill" | "underline";
  tabsAriaLabel?: string;
}

/**
 * Shared layout for multi-route sections: page header, optional route tabs, content.
 * Tab definitions live in `src/config/section-tabs.ts` (use only when not in header nav).
 */
export function SectionLayout({
  title,
  description,
  tutorial,
  tabs,
  tabGroups,
  actions,
  titleAside,
  children,
  tabVariant = "pill",
  tabsAriaLabel,
}: SectionLayoutProps) {
  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title={title}
        description={description}
        tutorial={tutorial}
        actions={actions}
        titleAside={titleAside}
        sticky={false}
      />
      {tabGroups && tabGroups.length > 0 ? (
        <GroupedRouteTabs
          groups={tabGroups}
          aria-label={tabsAriaLabel ?? `${title} sections`}
        />
      ) : tabs && tabs.length > 0 ? (
        <RouteTabs
          items={tabs}
          variant={tabVariant}
          aria-label={tabsAriaLabel ?? `${title} sections`}
        />
      ) : null}
      {children}
    </div>
  );
}

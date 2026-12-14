/**
 * Sales & Returns → My sales (branch sales PDF for a period).
 * Its own checkbox in Roles; Sales create and Reports view no longer open it.
 * Keep in sync with prisma/migrations/20261214170000_my_sales_permission.
 */
export const MY_SALES_VIEW_SLUG = "sales.my_sales.view";

/** Page, menu link and PDF download all check this list. */
export const MY_SALES_ACCESS = [MY_SALES_VIEW_SLUG] as const;

export const MY_SALES_PERMISSION_CATALOG = [
  { slug: MY_SALES_VIEW_SLUG, name: "View My sales" },
] as const;

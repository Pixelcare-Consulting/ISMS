import { redirect } from "next/navigation";

/** My sales moved to Sales & Returns. Old links and bookmarks land on the new page. */
export default function MySalesReportRedirectPage() {
  redirect("/sales/my-sales");
}

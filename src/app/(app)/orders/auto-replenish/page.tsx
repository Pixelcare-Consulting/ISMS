import { OrdersTypePage } from "@/app/(app)/orders/_components/orders-type-page";

interface PageProps {
    searchParams: Promise<{
    tab?: string;
    page?: string;
    limit?: string;
    sort?: string;
    dir?: string;
    q?: string;
  }>;
}

export default function AutoReplenishOrdersPage({ searchParams }: PageProps) {
  return <OrdersTypePage orderType="auto_replenish" searchParams={searchParams} />;
}

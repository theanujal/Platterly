import Link from "next/link";
import { useTranslations } from "next-intl";
import { TableCell } from "@/components/ui/table";
import { RecallOrderButton } from "./recall-order-button";

/** One deleted order, worded by the page: only what this person may see reaches it (`amount` is null without the order-prices right). */
export interface DeletedOrderRow {
  id: string;
  orderNumber: string | null;
  customerName: string;
  eventDate: string;
  eventType: string | null;
  guests: number | null;
  amount: string | null;
  deletedOn: string;
  deletedByName: string | null;
  severalDays: boolean;
}

const label = (order: DeletedOrderRow) => order.orderNumber ?? order.customerName;

function DeletedBy({ order }: { order: DeletedOrderRow }) {
  const t = useTranslations("orders.deleted");
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-sm whitespace-nowrap">{order.deletedOn}</span>
      {order.deletedByName && <span className="max-w-40 truncate text-xs">{t("by", { name: order.deletedByName })}</span>}
    </div>
  );
}

/** The list view's cells: grey, because nothing here is live; only the link and Recall can be used. */
export function DeletedOrderCells({ order }: { order: DeletedOrderRow }) {
  const cell = "px-3 py-3 text-muted-foreground";
  return (
    <>
      <TableCell className={`${cell} text-sm font-semibold whitespace-nowrap`}>{order.orderNumber ?? "—"}</TableCell>
      <TableCell className={cell}>
        <Link href={`/orders/deleted/${order.id}`} className="block max-w-44 truncate font-semibold hover:underline">
          {order.customerName}
        </Link>
      </TableCell>
      <TableCell className={cell}>
        <div className="flex flex-col gap-0.5">
          <span className="text-sm whitespace-nowrap">{order.eventDate}</span>
          {order.eventType && <span className="max-w-40 truncate text-xs">{order.eventType}</span>}
        </div>
      </TableCell>
      <TableCell className={`${cell} text-sm`}>{order.guests ?? "—"}</TableCell>
      {order.amount !== null && <TableCell className={`${cell} text-sm whitespace-nowrap`}>{order.amount}</TableCell>}
      <TableCell className={cell}>
        <DeletedBy order={order} />
      </TableCell>
      <TableCell className="px-3 py-3 text-right">
        <RecallOrderButton orderId={order.id} orderLabel={label(order)} severalDays={order.severalDays} />
      </TableCell>
    </>
  );
}

export function DeletedOrderCard({ order }: { order: DeletedOrderRow }) {
  const t = useTranslations("orders");
  return (
    <div className="flex flex-1 flex-col gap-3 p-5 text-sm text-muted-foreground" data-testid="deleted-order-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{order.orderNumber ?? "—"}</p>
          <Link href={`/orders/deleted/${order.id}`} className="block truncate text-base font-semibold hover:underline">
            {order.customerName}
          </Link>
        </div>
        <RecallOrderButton orderId={order.id} orderLabel={label(order)} severalDays={order.severalDays} />
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs">{t("list.columns.event")}</dt>
          <dd>{order.eventDate}</dd>
          {order.eventType && <dd className="truncate text-xs">{order.eventType}</dd>}
        </div>
        <div>
          <dt className="text-xs">{t("deleted.deleted")}</dt>
          <dd>
            <DeletedBy order={order} />
          </dd>
        </div>
        <div>
          <dt className="text-xs">{t("list.columns.guests")}</dt>
          <dd>{order.guests ?? "—"}</dd>
        </div>
        {order.amount !== null && (
          <div>
            <dt className="text-xs">{t("list.columns.amount")}</dt>
            <dd>{order.amount}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

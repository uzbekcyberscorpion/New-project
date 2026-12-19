import { Empty, TableWrap } from "./ui";
import { dt, money } from "@/lib/format";

const REF_LABELS: Record<string, string> = {
  sale: "Sotuv",
  sale_cancel: "Sotuv bekor",
  payment: "To'lov",
  payment_cancel: "To'lov bekor",
  shipment: "Partiya",
};

export function LedgerTable({ rows, positiveLabel, negativeLabel }: { rows: { id: string; createdAt: Date; refType: string; description: string | null; amount: string; currency: string }[]; positiveLabel: string; negativeLabel: string }) {
  return (
    <TableWrap>
      {rows.length ? (
        <table className="table">
          <thead><tr><th>Sana</th><th>Hujjat</th><th>Izoh</th><th className="num">{positiveLabel}</th><th className="num">{negativeLabel}</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const neg = r.amount.startsWith("-");
              return (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{dt(r.createdAt)}</td>
                  <td>{REF_LABELS[r.refType] ?? r.refType}</td>
                  <td>{r.description}</td>
                  <td className="num">{neg ? "" : money(r.amount, r.currency)}</td>
                  <td className="num">{neg ? money(r.amount.slice(1), r.currency) : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : <Empty>Hisob-kitob yozuvlari yo'q</Empty>}
    </TableWrap>
  );
}

import { useState } from "react";
import { Download } from "lucide-react";
import { transactionsService } from "../../services/transactions.service";
import { downloadBillPdf } from "../../utils/bill-pdf";
import { formatDate } from "../../utils/format";

export const BillPdfButton = ({
  transactionId,
  compact = false,
}: {
  transactionId: string;
  compact?: boolean;
}) => {
  const [busy, setBusy] = useState(false);

  const generateBill = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const transaction = await transactionsService.getTransactionById(transactionId);
      downloadBillPdf({
        billNo: transaction.bill_no,
        date: transaction.date ? formatDate(transaction.date) : "—",
        memberName: transaction.member_name,
        memberCode: transaction.member_code,
        technicianName: transaction.technician_name,
        paymentType: transaction.payment_type,
        deliveryMode: transaction.delivery_status?.replaceAll("_", " "),
        items: transaction.items.map((item) => ({
          batchCode: item.batch_code ?? "",
          productName: item.product_name ?? "",
          quantity: item.quantity,
          unitPrice: item.unit_price,
          total: item.total,
        })),
        grandTotal: transaction.total,
      });
    } catch (error) {
      alert(`Could not generate the bill. ${(error as Error).message || ""}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      aria-label={busy ? "Generating bill PDF" : "Generate bill PDF"}
      title="Generate bill PDF"
      className={compact ? "rounded-md p-1 text-text-secondary hover:bg-background" : "btn-secondary flex items-center gap-2"}
      onClick={generateBill}
      disabled={busy}
    >
      <Download size={compact ? 15 : 16} />
      {!compact && (busy ? "Generating…" : "Generate bill PDF")}
    </button>
  );
};

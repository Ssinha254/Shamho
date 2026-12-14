type BillItem = {
  batchCode: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
};

type BillPdfData = {
  billNo: string;
  date: string;
  memberName: string;
  memberCode?: string;
  technicianName: string;
  paymentType: string;
  items: BillItem[];
  grandTotal: number;
  deliveryMode?: string;
  driverName?: string;
  locationCode?: string;
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const width = 595;
const height = 842;
const margin = 42;

// The browser shapes names and currency symbols before embedding each page in the PDF.
const renderPages = (bill: BillPdfData) => {
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser could not render a bill.");

  context.scale(2, 2);
  const pages: { image: string; text: string }[] = [];
  let pageText: string[] = [];
  let y = margin;

  const text = (value: string, size = 12, bold = false, indent = 0) => {
    context.font = `${bold ? "bold " : ""}${size}px sans-serif`;
    context.fillText(value, margin + indent, y, width - margin * 2 - indent);
    // Preserve searchable text and reading order alongside the canvas rendering.
    const unicode = value.split("").map((character) =>
      character.charCodeAt(0).toString(16).padStart(4, "0"),
    ).join("");
    pageText.push(
      `/Span << /ActualText <FEFF${unicode}> >> BDC BT /F1 ${size} Tf 3 Tr 1 0 0 1 ${margin + indent} ${height - y} Tm (Bill text) Tj ET EMC`,
    );
    y += size + 8;
  };

  const savePage = () => {
    pages.push({
      image: atob(canvas.toDataURL("image/jpeg", 0.94).split(",")[1]),
      text: pageText.join("\n"),
    });
  };

  const startPage = () => {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#15271f";
    pageText = [];
    y = margin + 20;
    text("SHAMHO Bill", 22, true);
    text(`Bill ${bill.billNo}  |  ${bill.date}`);
  };

  startPage();
  text(`Member: ${bill.memberName}${bill.memberCode ? ` (${bill.memberCode})` : ""}`);
  text(`Technician: ${bill.technicianName}`);
  text(`Payment: ${bill.paymentType}`);
  if (bill.deliveryMode) text(`Delivery: ${bill.deliveryMode}`);
  if (bill.driverName) text(`Driver: ${bill.driverName}`);
  if (bill.locationCode) text(`Location: ${bill.locationCode}`);
  y += 12;
  text("Items", 14, true);

  bill.items.forEach((item, index) => {
    if (y + 45 > height - margin) {
      savePage();
      startPage();
      text("Items (continued)", 14, true);
    }
    text(`${index + 1}. ${item.productName}  |  Batch ${item.batchCode}`, 12, true);
    text(`Qty ${item.quantity}    Rate ${money.format(item.unitPrice)}    Total ${money.format(item.total)}`, 12, false, 18);
    y += 5;
  });

  if (y + 35 > height - margin) {
    savePage();
    startPage();
  }
  y += 12;
  text(`Grand total: ${money.format(bill.grandTotal)}`, 16, true);
  savePage();
  return pages;
};

const createBillPdf = (bill: BillPdfData) => {
  const pages = renderPages(bill);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${index * 3 + 4} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  for (const { image, text } of pages) {
    const page = objects.length + 1;
    const content = `q ${width} 0 0 ${height} 0 0 cm /BillPage Do Q\n${text}`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> /XObject << /BillPage ${page + 1} 0 R >> >> /Contents ${page + 2} 0 R >>`,
      `<< /Type /XObject /Subtype /Image /Width ${width * 2} /Height ${height * 2} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>\nstream\n${image}\nendstream`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return new Blob([Uint8Array.from(pdf, (byte) => byte.charCodeAt(0))], { type: "application/pdf" });
};

export const downloadBillPdf = (bill: BillPdfData) => {
  const url = URL.createObjectURL(createBillPdf(bill));
  const link = document.createElement("a");
  link.href = url;
  link.download = `bill-${bill.billNo.replace(/[<>:"/\\|?*]/g, "-")}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

export const openBillPdf = (bill: BillPdfData) => {
  const url = URL.createObjectURL(createBillPdf(bill));
  if (!window.open(url, "_blank")) window.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 20000);
};

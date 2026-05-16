import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { fmtDate, inr } from "./format";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 100);
}

export function exportCSV(rows: Record<string, any>[], filename: string) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: any) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => escape(r[h])).join(","))].join("\n");
  downloadBlob(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }), filename);
}

export function exportXLSX(sheets: { name: string; rows: Record<string, any>[] }[], filename: string) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{}]);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

export type InvoiceData = {
  invoice_no: string;
  created_at: string;
  customer?: { name?: string; phone?: string; address?: string } | null;
  items: { name: string; quantity: number; unit?: string; unit_price: number; gst_rate?: number }[];
  subtotal: number; discount: number; gst_amount: number; total: number;
  paid_amount: number; due_amount: number; payment_mode: string;
};

export function generateInvoicePDF(d: InvoiceData) {
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const W = doc.internal.pageSize.getWidth();

  // Header
  doc.setFont("helvetica", "bold"); doc.setFontSize(16);
  doc.text("Gruhlaxmi Gruhudyog", W / 2, 14, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(9);
  doc.text("Smart Store / Tax Invoice", W / 2, 19, { align: "center" });
  doc.setLineWidth(0.3); doc.line(8, 22, W - 8, 22);

  // Meta
  doc.setFontSize(9);
  const date = new Date(d.created_at).toLocaleString("en-IN");
  doc.text(`Invoice: ${d.invoice_no}`, 8, 28);
  doc.text(`Date: ${date}`, W - 8, 28, { align: "right" });
  doc.text(`Customer: ${d.customer?.name ?? "Walk-in"}`, 8, 33);
  if (d.customer?.phone) doc.text(`Phone: ${d.customer.phone}`, W - 8, 33, { align: "right" });
  doc.text(`Payment: ${d.payment_mode.toUpperCase()}`, 8, 38);

  // Items table
  autoTable(doc, {
    startY: 42,
    head: [["#", "Item", "Qty", "Rate", "GST%", "Amount"]],
    body: d.items.map((it, i) => [
      String(i + 1),
      it.name,
      `${it.quantity} ${it.unit ?? ""}`.trim(),
      inr(it.unit_price),
      `${Number(it.gst_rate ?? 0)}%`,
      inr(it.quantity * it.unit_price),
    ]),
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255 },
    columnStyles: { 0: { cellWidth: 8 }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
    margin: { left: 8, right: 8 },
  });

  // Totals
  const y = (doc as any).lastAutoTable.finalY + 4;
  const rightX = W - 8;
  const labelX = W - 50;
  doc.setFontSize(9);
  const row = (label: string, val: string, dy: number, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.text(label, labelX, y + dy);
    doc.text(val, rightX, y + dy, { align: "right" });
  };
  row("Subtotal", inr(d.subtotal), 0);
  row("GST", inr(d.gst_amount), 5);
  row("Discount", `- ${inr(d.discount)}`, 10);
  doc.setLineWidth(0.2); doc.line(labelX, y + 12, rightX, y + 12);
  row("Total", inr(d.total), 17, true);
  row("Paid", inr(d.paid_amount), 22);
  if (d.due_amount > 0) row("Due (Udhar)", inr(d.due_amount), 27, true);

  // Footer
  const footY = y + 38;
  doc.setFont("helvetica", "normal"); doc.setFontSize(8);
  doc.text("Thank you for your business! / धन्यवाद!", W / 2, footY, { align: "center" });
  doc.text("Built by Nebula In", W / 2, footY + 4, { align: "center" });
  doc.setFontSize(7); doc.setTextColor(120);
  doc.text("This is a computer-generated invoice.", W / 2, footY + 8, { align: "center" });

  doc.save(`${d.invoice_no}.pdf`);
}

export type BalanceSheetPdfData = {
  businessName: string;
  asOfDate: string;
  assets: {
    cash: number;
    receivables: number;
    inventory: number;
    savings: number;
    rd: number;
    fd: number;
    investment: number;
  };
  liabilities: {
    payables: number;
  };
  equity: {
    openingCapital: number;
    retainedEarnings: number;
    total: number;
  };
  totals: {
    currentAssets: number;
    nonCurrentAssets: number;
    assets: number;
    liabilitiesAndEquity: number;
  };
};

export function generateBalanceSheetPDF(data: BalanceSheetPdfData) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const topY = 34;
  const bottomY = pageHeight - 14;
  const splitX = pageWidth / 2;
  const amountColWidth = 26;
  const leftAmountDividerX = splitX - amountColWidth;
  const leftAmountX = splitX - 5;
  const rightAmountDividerX = pageWidth - margin - amountColWidth;
  const rightAmountX = pageWidth - margin - 5;

  const currency = (value: number) =>
    new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));

  doc.setDrawColor(60, 60, 60);
  doc.setTextColor(20, 20, 20);
  doc.setLineWidth(0.35);
  doc.rect(margin, topY, pageWidth - margin * 2, bottomY - topY);
  doc.line(splitX, topY, splitX, bottomY);
  doc.line(margin, topY + 10, pageWidth - margin, topY + 10);
  doc.line(leftAmountDividerX, topY, leftAmountDividerX, bottomY);
  doc.line(rightAmountDividerX, topY, rightAmountDividerX, bottomY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.text(data.businessName.toUpperCase(), pageWidth / 2, 10, { align: "center" });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("BALANCE SHEET", pageWidth / 2, 17, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`As at ${fmtDate(data.asOfDate)}`, pageWidth / 2, 24, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Assets", (margin + leftAmountDividerX) / 2, topY + 7, { align: "center" });
  doc.text("Rs.", (leftAmountDividerX + splitX) / 2, topY + 7, { align: "center" });
  doc.text("Liabilities & Owner's Equity", splitX + (rightAmountDividerX - splitX) / 2, topY + 7, { align: "center" });
  doc.text("Rs.", (rightAmountDividerX + (pageWidth - margin)) / 2, topY + 7, { align: "center" });

  const drawText = (text: string, x: number, y: number, opts?: { bold?: boolean; underline?: boolean; align?: "left" | "right" | "center" }) => {
    doc.setFont("helvetica", opts?.bold ? "bold" : "normal");
    doc.text(text, x, y, { align: opts?.align });
    if (opts?.underline) {
      const width = doc.getTextWidth(text);
      const startX = opts.align === "center" ? x - width / 2 : opts.align === "right" ? x - width : x;
      doc.line(startX, y + 0.8, startX + width, y + 0.8);
    }
  };

  const drawAmount = (value: number, x: number, y: number, bold = false) => {
    drawText(currency(value), x, y, { bold, align: "right" });
  };

  const amountLineStartLeft = leftAmountDividerX + 1;
  const amountLineEndLeft = splitX - 4;
  const amountLineStartRight = rightAmountDividerX + 1;
  const amountLineEndRight = pageWidth - margin - 4;

  const sectionLabelGap = 6;
  const rowGap = 5.5;
  const totalGap = 7;
  const sectionGap = 8;
  const baseY = topY + 18;

  const drawSide = (
    xLabel: number,
    xAmount: number,
    lineStart: number,
    lineEnd: number,
    sections: Array<{ title: string; rows: Array<{ label: string; amount: number }>; totalLabel: string; totalAmount: number }>,
    grandLabel: string,
    grandTotal: number,
  ) => {
    let y = baseY;
    for (const section of sections) {
      drawText(section.title, xLabel, y, { underline: true });
      y += sectionLabelGap;
      for (const row of section.rows) {
        drawText(row.label, xLabel, y);
        drawAmount(row.amount, xAmount, y);
        y += rowGap;
      }
      doc.line(lineStart, y - 2.8, lineEnd, y - 2.8);
      drawText(section.totalLabel, xLabel, y + 1.2, { bold: true });
      drawAmount(section.totalAmount, xAmount, y + 1.2, true);
      y += totalGap + sectionGap;
    }

    const totalY = bottomY - 6;
    doc.line(lineStart, totalY - 2.8, lineEnd, totalY - 2.8);
    drawText(grandLabel, xLabel, totalY + 1.2, { bold: true });
    drawAmount(grandTotal, xAmount, totalY + 1.2, true);
  };

  drawSide(
    margin + 2,
    leftAmountX,
    amountLineStartLeft,
    amountLineEndLeft,
    [
      {
        title: "Current assets:",
        rows: [
          { label: "Cash", amount: data.assets.cash },
          { label: "Accounts receivable", amount: data.assets.receivables },
          { label: "Inventory", amount: data.assets.inventory },
        ],
        totalLabel: "Total current assets",
        totalAmount: data.totals.currentAssets,
      },
      {
        title: "Non-current assets:",
        rows: [
          { label: "Savings", amount: data.assets.savings },
          { label: "RD", amount: data.assets.rd },
          { label: "FD", amount: data.assets.fd },
          { label: "Investments", amount: data.assets.investment },
        ],
        totalLabel: "Total non-current assets",
        totalAmount: data.totals.nonCurrentAssets,
      },
    ],
    "Total assets",
    data.totals.assets,
  );

  drawSide(
    splitX + 2,
    rightAmountX,
    amountLineStartRight,
    amountLineEndRight,
    [
      {
        title: "Current liabilities:",
        rows: [{ label: "Accounts payable", amount: data.liabilities.payables }],
        totalLabel: "Total liabilities",
        totalAmount: data.liabilities.payables,
      },
      {
        title: "Owner's equity:",
        rows: [
          { label: "Opening capital", amount: data.equity.openingCapital },
          { label: "Retained earnings", amount: data.equity.retainedEarnings },
        ],
        totalLabel: "Total owner's equity",
        totalAmount: data.equity.total,
      },
    ],
    "Total liabilities & owner's equity",
    data.totals.liabilitiesAndEquity,
  );

  doc.save(`balance-sheet-${data.asOfDate}.pdf`);
}

export type SupplierLedgerPdfData = {
  businessName: string;
  supplierName: string;
  startDate: string;
  endDate: string;
  openingBalance: number;
  closingBalance: number;
  debitRows: Array<{ date: string; particulars: string; amount: number }>;
  creditRows: Array<{ date: string; particulars: string; amount: number }>;
};

export function generateSupplierLedgerPDF(data: SupplierLedgerPdfData) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  const currency = (value: number) =>
    new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));

  const debitBase = data.debitRows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const creditBase = data.creditRows.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const balancedDebitRows = [...data.debitRows];
  const balancedCreditRows = [...data.creditRows];

  if (creditBase >= debitBase) {
    const difference = creditBase - debitBase;
    if (difference > 0) balancedDebitRows.push({ date: data.endDate, particulars: "To Balance c/d", amount: difference });
  } else {
    const difference = debitBase - creditBase;
    if (difference > 0) balancedCreditRows.push({ date: data.endDate, particulars: "By Balance c/d", amount: difference });
  }

  const maxRows = Math.max(balancedDebitRows.length, balancedCreditRows.length);
  const body = Array.from({ length: maxRows }, (_, index) => {
    const debit = balancedDebitRows[index];
    const credit = balancedCreditRows[index];
    return [
      debit ? fmtDate(debit.date) : "",
      debit?.particulars ?? "",
      debit ? currency(debit.amount) : "",
      credit ? fmtDate(credit.date) : "",
      credit?.particulars ?? "",
      credit ? currency(credit.amount) : "",
    ];
  });

  const balancedTotal = Math.max(debitBase, creditBase);
  body.push([
    "",
    "Total",
    currency(balancedTotal),
    "",
    "Total",
    currency(balancedTotal),
  ]);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text(data.businessName.toUpperCase(), pageWidth / 2, 14, { align: "center" });
  doc.setFontSize(12);
  doc.text("Supplier Ledger Statement", pageWidth / 2, 21, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Name of the Account: ${data.supplierName}`, pageWidth / 2, 28, { align: "center" });
  doc.text(`Period: ${fmtDate(data.startDate)} to ${fmtDate(data.endDate)}`, pageWidth / 2, 34, { align: "center" });

  autoTable(doc, {
    startY: 40,
    theme: "grid",
    tableWidth: "wrap",
    head: [["Dr. Date", "Particulars", "Amount", "Cr. Date", "Particulars", "Amount"]],
    body,
    styles: {
      font: "helvetica",
      fontSize: 8,
      cellPadding: 1.8,
      lineColor: [110, 110, 110],
      lineWidth: 0.1,
      overflow: "linebreak",
      valign: "middle",
    },
    headStyles: {
      fillColor: [245, 245, 245],
      textColor: [20, 20, 20],
      fontStyle: "bold",
      halign: "center",
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 76 },
      2: { cellWidth: 26, halign: "right" },
      3: { cellWidth: 28 },
      4: { cellWidth: 76 },
      5: { cellWidth: 26, halign: "right" },
    },
    margin: { left: 14, right: 14 },
    didParseCell: (hook) => {
      const isLastRow = hook.row.index === body.length - 1;
      if (isLastRow) {
        hook.cell.styles.fontStyle = "bold";
        hook.cell.styles.fillColor = [250, 250, 250];
      }
    },
  });

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 8,
    theme: "grid",
    head: [["Summary", "Amount"]],
    body: [
      ["Opening balance", currency(data.openingBalance)],
      ["Closing balance", currency(data.closingBalance)],
    ],
    styles: {
      font: "helvetica",
      fontSize: 9,
      cellPadding: 2,
      lineColor: [110, 110, 110],
      lineWidth: 0.1,
    },
    headStyles: {
      fillColor: [245, 245, 245],
      textColor: [20, 20, 20],
      fontStyle: "bold",
    },
    columnStyles: {
      0: { cellWidth: 70 },
      1: { cellWidth: 35, halign: "right" },
    },
    margin: { left: 14 },
  });

  doc.save(`supplier-ledger-${data.supplierName.replace(/\s+/g, "-").toLowerCase()}-${data.startDate}-to-${data.endDate}.pdf`);
}

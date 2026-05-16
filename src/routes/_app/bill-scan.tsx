import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { scanBillImage } from "@/lib/bill.functions";
import { supabase } from "@/integrations/supabase/client";
import { inr } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/bill-scan")({ component: BillScanPage });

function BillScanPage() {
  const scanFn = useServerFn(scanBillImage);

  const [imageDataUrl, setImageDataUrl] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<any>(null);

  const onPickImage = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Please select an image file");
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(String(reader.result ?? ""));
    reader.readAsDataURL(file);
  };

  const onScan = async () => {
    if (!imageDataUrl) return toast.error("Please upload bill image first");
    setBusy(true);
    setResult(null);
    try {
      const res = await scanFn({ data: { imageDataUrl } });
      if (!(res as any).ok) return toast.error((res as any).error ?? "Scan failed");
      setResult((res as any).result);
      toast.success("Bill scanned successfully");
    } catch (e: any) {
      toast.error(e?.message ?? "Scan failed");
    } finally {
      setBusy(false);
    }
  };

  const toIsoDate = (d?: string | null) => {
    if (!d) return new Date().toISOString().slice(0, 10);
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return new Date().toISOString().slice(0, 10);
    return dt.toISOString().slice(0, 10);
  };

  const saveAsExpense = async () => {
    if (!result?.total_amount) return toast.error("Total amount not found in scan");
    setSaving(true);
    try {
      const { error } = await supabase.from("expenses").insert({
        category: result.classification === "purchase_bill" ? "Stock" : "Misc",
        amount: Number(result.total_amount),
        note: `OCR ${result.vendor_name ?? "bill"} | ${result.bill_number ?? ""}`.trim(),
        expense_date: toIsoDate(result.bill_date),
      });
      if (error) throw error;
      toast.success("Expense added from bill");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save expense");
    } finally {
      setSaving(false);
    }
  };

  const saveAsSale = async () => {
    if (!result?.total_amount) return toast.error("Total amount not found in scan");
    setSaving(true);
    try {
      const total = Number(result.total_amount || 0);
      const paymentMode = ["cash", "upi", "card", "credit"].includes(result.payment_mode) ? result.payment_mode : "cash";
      const paid = paymentMode === "credit" ? 0 : total;
      const due = paymentMode === "credit" ? total : 0;
      const invoiceNo = `OCR-${Date.now()}`;

      const { error } = await supabase.from("sales").insert({
        invoice_no: invoiceNo,
        subtotal: total,
        gst_amount: Number(result.tax_amount || 0),
        discount: 0,
        total,
        profit: 0,
        payment_mode: paymentMode,
        paid_amount: paid,
        due_amount: due,
      });
      if (error) throw error;
      toast.success("Sale added from scanned bill");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save sale");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-8 max-w-5xl mx-auto">
      <section className="bg-white p-5 lg:p-6 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div>
          <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Automation</p>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight mt-1">Bill OCR & Classification</h1>
          <p className="text-sm text-gray-600 mt-2">Upload bill photo → scan details → save as expense or sale</p>
        </div>
      </section>

      <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => onPickImage(e.target.files?.[0])}
            className="text-sm px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-gray-900"
          />
          <button onClick={onScan} disabled={busy || !imageDataUrl} className="px-4 py-2.5 rounded-lg bg-[#2563eb] text-white font-semibold disabled:opacity-50 shadow-md hover:bg-blue-700">
            {busy ? "Scanning..." : "📸 Scan Bill"}
          </button>
        </div>
      </div>

      {imageDataUrl && (
        <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
          <h3 className="font-semibold text-gray-900 mb-3">Uploaded Image</h3>
          <img src={imageDataUrl} alt="bill" className="max-h-[420px] rounded-lg border border-[#e5e7eb] object-contain w-full" />
        </div>
      )}

      {result && (
        <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-[#f9fafb] border border-[#e5e7eb]">
              <div className="text-xs text-gray-600 font-semibold">Classification</div>
              <div className="font-semibold text-gray-900 mt-1">{result.classification ?? "—"}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#f9fafb] border border-[#e5e7eb]">
              <div className="text-xs text-gray-600 font-semibold">Vendor</div>
              <div className="font-semibold text-gray-900 mt-1">{result.vendor_name ?? "—"}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#f9fafb] border border-[#e5e7eb]">
              <div className="text-xs text-gray-600 font-semibold">Date</div>
              <div className="font-semibold text-gray-900 mt-1">{result.bill_date ?? "—"}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#f9fafb] border border-[#e5e7eb]">
              <div className="text-xs text-gray-600 font-semibold">Total</div>
              <div className="font-semibold text-gray-900 mt-1">₹{Number(result.total_amount ?? 0).toLocaleString('en-IN')}</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button onClick={saveAsExpense} disabled={saving} className="px-4 py-2 rounded-lg border border-[#d1d5db] text-gray-700 font-semibold bg-white hover:bg-gray-50 disabled:opacity-50">
              💾 Save as Expense
            </button>
            <button onClick={saveAsSale} disabled={saving} className="px-4 py-2 rounded-lg bg-[#2563eb] text-white font-semibold disabled:opacity-50 shadow-md">
              💾 Save as Sale
            </button>
          </div>

          <div>
            <h4 className="font-semibold text-gray-900 mb-3">Detected Items</h4>
            <div className="overflow-x-auto rounded-lg border border-[#e5e7eb]">
              <table className="w-full text-sm">
                <thead className="bg-[#f9fafb] border-b border-[#e5e7eb]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold text-gray-700">Name</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-700">Qty</th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-700">Rate</th>
                    <th className="px-4 py-3 text-right font-semibold text-gray-700">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e7eb]">
                  {(result.items ?? []).map((it: any, i: number) => (
                    <tr key={i} className="hover:bg-[#f9fafb]">
                      <td className="px-4 py-3 text-gray-900">{it.name ?? "—"}</td>
                      <td className="px-4 py-3 text-gray-600">{Number(it.quantity ?? 0)}</td>
                      <td className="px-4 py-3 text-gray-600">₹{Number(it.unit_price ?? 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right text-gray-900 font-semibold">₹{Number(it.line_total ?? 0).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h4 className="font-semibold text-gray-900 mb-3">Raw OCR Text</h4>
            <pre className="text-xs whitespace-pre-wrap rounded-lg border border-[#e5e7eb] p-3 bg-[#f9fafb] max-h-72 overflow-auto text-gray-700">{result.ocr_text ?? "—"}</pre>
          </div>
        </div>
      )}
    </div>
  );
}

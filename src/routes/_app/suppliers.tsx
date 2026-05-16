import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fmtDateTime, inr } from "@/lib/format";
import { generateSupplierLedgerPDF } from "@/lib/export";
import { Download, Landmark, Plus, Wallet } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/suppliers")({ component: Suppliers });

function Suppliers() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<any | null>(null);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => (await supabase.from("suppliers").select("*").order("name")).data ?? [],
  });

  const totalPending = suppliers.reduce((sum: number, supplier: any) => sum + Number(supplier.pending_amount || 0), 0);
  const withPending = suppliers.filter((supplier: any) => Number(supplier.pending_amount || 0) > 0).length;

  return (
    <div className="space-y-6 pb-8">
      <section className="bg-white p-5 lg:p-6 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Procurement</p>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight mt-1">Supplier Management</h1>
            <p className="text-sm text-gray-600 mt-2">Manage supplier brands and track payable amounts</p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Suppliers Count</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{String(suppliers.length)}</div>
        </div>
        <div className="bg-[#fef3c7] p-4 rounded-lg border border-[#fcd34d] shadow-sm">
          <div className="text-xs font-semibold text-[#92400e] uppercase tracking-wider">Accounts Payable</div>
          <div className="text-2xl font-bold text-[#d97706] mt-2">₹{totalPending.toLocaleString('en-IN')}</div>
          <div className="text-xs text-[#b45309] mt-2">Amount pending to suppliers</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Pending Suppliers</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{String(withPending)}</div>
          <div className="text-xs text-gray-600 mt-2">Waiting for payment</div>
        </div>
      </div>

      <div className="flex justify-end">
        <button onClick={() => setOpen(true)} className="px-4 py-2.5 rounded-lg bg-[#1f2937] text-white font-semibold text-sm flex items-center gap-2 shadow-md hover:bg-gray-800">
          ➕ Add Supplier / Brand
        </button>
      </div>

      <div className="bg-white rounded-lg border border-[#e5e7eb] shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#f9fafb] border-b border-[#e5e7eb]">
            <tr>
              <th className="px-4 py-3 font-semibold text-gray-700 text-left">Supplier Name</th>
              <th className="px-4 py-3 font-semibold text-gray-700 text-left">Phone</th>
              <th className="px-4 py-3 font-semibold text-gray-700 text-left">Address</th>
              <th className="px-4 py-3 font-semibold text-gray-700 text-right">Pending To Pay</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5e7eb]">
            {suppliers.map((supplier: any) => (
              <tr key={supplier.id} className="hover:bg-[#f9fafb] cursor-pointer transition-colors" onClick={() => setActive(supplier)}>
                <td className="px-4 py-3 font-semibold text-gray-900">{supplier.name}</td>
                <td className="px-4 py-3 text-gray-600">{supplier.phone ?? "—"}</td>
                <td className="px-4 py-3 text-gray-600">{supplier.address ?? "—"}</td>
                <td className="px-4 py-3 text-right">
                  <span className={`inline-block px-2 py-1 rounded text-xs font-semibold tabular-nums ${Number(supplier.pending_amount || 0) > 0 ? 'bg-[#fef3c7] text-[#92400e]' : 'bg-[#dbeafe] text-[#1e40af]'}`}>
                    ₹{(supplier.pending_amount || 0).toLocaleString('en-IN')}
                  </span>
                </td>
                <td className="px-4 py-3 text-right text-xs text-[#2563eb] font-semibold">View →</td>
              </tr>
            ))}
            {suppliers.length === 0 && <tr><td colSpan={5} className="text-center py-12 text-gray-500">No suppliers yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {open && (
        <AddDialog
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            qc.invalidateQueries({ queryKey: ["suppliers"] });
          }}
        />
      )}
      {active && (
        <SupplierDrawer
          supplier={active}
          onClose={() => setActive(null)}
          onChanged={() => {
            qc.invalidateQueries({ queryKey: ["suppliers"] });
            qc.invalidateQueries({ queryKey: ["dashboard"] });
          }}
        />
      )}
    </div>
  );
}

function AddDialog({ onClose, onSaved }: any) {
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    address: "",
    pending_amount: "",
    note: "Opening pending balance",
    date: new Date().toISOString().slice(0, 10),
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const openingPending = Number(form.pending_amount || 0);

    const { data: supplier, error } = await supabase
      .from("suppliers")
      .insert({
        name: form.name,
        phone: form.phone || null,
        address: form.address || null,
        pending_amount: openingPending,
      })
      .select()
      .single();

    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }

    if (openingPending > 0) {
      const { error: ledgerError } = await supabase.from("supplier_ledger_entries").insert({
        supplier_id: supplier.id,
        entry_type: "credit",
        amount: openingPending,
        note: form.note || "Opening pending balance",
        created_at: new Date(`${form.date}T12:00:00`).toISOString(),
      });
      if (ledgerError) {
        setBusy(false);
        return toast.error(ledgerError.message);
      }
    }

    setBusy(false);
    toast.success("Supplier saved");
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4">
      <form onSubmit={submit} className="section-card w-full max-w-md p-6 space-y-3">
        <h3 className="text-lg font-semibold">Add Supplier / Brand</h3>
        <input required placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
        <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
        <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
        <input type="number" step="0.01" placeholder="Opening pending ₹" value={form.pending_amount} onChange={(e) => setForm({ ...form, pending_amount: e.target.value })} className={inputCls} />
        <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
        <input placeholder="Opening note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border text-sm">Cancel</button>
          <button disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm shadow-sm">{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

function SupplierDrawer({ supplier, onClose, onChanged }: any) {
  const [busy, setBusy] = useState(false);
  const [entryType, setEntryType] = useState<"credit" | "payment">("payment");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [range, setRange] = useState({
    start: (() => {
      const value = new Date();
      value.setMonth(value.getMonth() - 1);
      return value.toISOString().slice(0, 10);
    })(),
    end: new Date().toISOString().slice(0, 10),
  });

  const { data: payments = [], refetch: refetchPayments } = useQuery({
    queryKey: ["supplier-payments", supplier.id],
    queryFn: async () => (await supabase.from("supplier_payments").select("*").eq("supplier_id", supplier.id).order("created_at", { ascending: false })).data ?? [],
  });

  const { data: credits = [], refetch: refetchCredits } = useQuery({
    queryKey: ["supplier-ledger", supplier.id],
    queryFn: async () => (await supabase.from("supplier_ledger_entries").select("*").eq("supplier_id", supplier.id).order("created_at", { ascending: false })).data ?? [],
  });

  const history = useMemo(() => {
    const paymentRows = payments.map((row: any) => ({
      id: `payment-${row.id}`,
      kind: "payment",
      amount: Number(row.amount || 0),
      note: row.note || "Payment to supplier",
      created_at: row.created_at,
    }));
    const creditRows = credits.map((row: any) => ({
      id: `credit-${row.id}`,
      kind: "credit",
      amount: Number(row.amount || 0),
      note: row.note || "Pending added",
      created_at: row.created_at,
    }));
    return [...paymentRows, ...creditRows].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [credits, payments]);

  const filteredHistory = useMemo(() => {
    const start = new Date(`${range.start}T00:00:00`);
    const end = new Date(`${range.end}T23:59:59`);
    return history.filter((entry) => {
      const createdAt = new Date(entry.created_at);
      return createdAt >= start && createdAt <= end;
    });
  }, [history, range.end, range.start]);

  const openingBalance = useMemo(() => {
    const start = new Date(`${range.start}T00:00:00`);
    return history.reduce((sum, entry) => {
      const createdAt = new Date(entry.created_at);
      if (createdAt >= start) return sum;
      return sum + (entry.kind === "credit" ? entry.amount : -entry.amount);
    }, 0);
  }, [history, range.start]);

  const periodCredit = filteredHistory.reduce((sum, entry) => sum + (entry.kind === "credit" ? entry.amount : 0), 0);
  const periodDebit = filteredHistory.reduce((sum, entry) => sum + (entry.kind === "payment" ? entry.amount : 0), 0);
  const closingBalance = openingBalance + periodCredit - periodDebit;

  const submitEntry = async () => {
    const numericAmount = Number(amount || 0);
    if (numericAmount <= 0) return toast.error("Enter amount");

    setBusy(true);
    const createdAt = new Date(`${date}T12:00:00`).toISOString();

    if (entryType === "payment") {
      const { error } = await supabase.from("supplier_payments").insert({
        supplier_id: supplier.id,
        amount: numericAmount,
        note: note || "Payment to supplier",
        created_at: createdAt,
      });
      if (error) {
        setBusy(false);
        return toast.error(error.message);
      }
      const newPending = Math.max(0, Number(supplier.pending_amount || 0) - numericAmount);
      const { error: updateError } = await supabase.from("suppliers").update({ pending_amount: newPending }).eq("id", supplier.id);
      if (updateError) {
        setBusy(false);
        return toast.error(updateError.message);
      }
      supplier.pending_amount = newPending;
    } else {
      const { error } = await supabase.from("supplier_ledger_entries").insert({
        supplier_id: supplier.id,
        entry_type: "credit",
        amount: numericAmount,
        note: note || "Manual pending added",
        created_at: createdAt,
      });
      if (error) {
        setBusy(false);
        return toast.error(error.message);
      }
      const newPending = Number(supplier.pending_amount || 0) + numericAmount;
      const { error: updateError } = await supabase.from("suppliers").update({ pending_amount: newPending }).eq("id", supplier.id);
      if (updateError) {
        setBusy(false);
        return toast.error(updateError.message);
      }
      supplier.pending_amount = newPending;
    }

    setBusy(false);
    setAmount("");
    setNote("");
    toast.success(entryType === "payment" ? "Supplier payment recorded" : "Pending added");
    refetchPayments();
    refetchCredits();
    onChanged();
  };

  const downloadLedgerPDF = () => {
    const debitRows = filteredHistory
      .filter((entry) => entry.kind === "payment")
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((entry) => ({
        date: entry.created_at,
        particulars: `To ${entry.note}`,
        amount: entry.amount,
      }));

    const creditRows = [
      ...(openingBalance > 0 ? [{ date: range.start, particulars: "By Balance b/d", amount: openingBalance }] : []),
      ...filteredHistory
        .filter((entry) => entry.kind === "credit")
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        .map((entry) => ({
          date: entry.created_at,
          particulars: `By ${entry.note}`,
          amount: entry.amount,
        })),
    ];

    generateSupplierLedgerPDF({
      businessName: "Gruhlaxmi Gruhudyog",
      supplierName: supplier.name,
      startDate: range.start,
      endDate: range.end,
      openingBalance,
      closingBalance,
      debitRows,
      creditRows,
    });
    toast.success("Supplier ledger PDF downloaded");
  };

  const deleteSupplier = async () => {
    const hasPending = Number(supplier.pending_amount || 0) > 0;
    const confirmed = window.confirm(
      hasPending
        ? `Supplier ${supplier.name} par abhi ${inr(supplier.pending_amount)} pending hai. Phir bhi delete karna hai?`
        : `Supplier ${supplier.name} ko delete karna hai?`,
    );
    if (!confirmed) return;

    setBusy(true);
    const { error } = await supabase.from("suppliers").delete().eq("id", supplier.id);
    setBusy(false);

    if (error) return toast.error(error.message);

    toast.success("Supplier deleted");
    onChanged();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex justify-end" onClick={onClose}>
      <div className="section-card w-full max-w-md h-full overflow-auto rounded-none" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b sticky top-0 bg-card">
          <div className="text-sm text-muted-foreground">{supplier.phone ?? ""}</div>
          <h3 className="text-xl font-semibold">{supplier.name}</h3>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Pending To Pay</span>
            <span className="text-2xl font-bold tabular-nums text-warning-foreground">{inr(supplier.pending_amount)}</span>
          </div>
        </div>

        <div className="p-5 border-b bg-muted/30 space-y-3">
          <div className="text-sm font-medium flex items-center gap-2"><Wallet className="w-4 h-4" /> Supplier Ledger Entry</div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setEntryType("payment")} className={`px-3 py-2 rounded-md text-sm border ${entryType === "payment" ? "bg-success text-success-foreground border-success" : ""}`}>
              Record Payment
            </button>
            <button onClick={() => setEntryType("credit")} className={`px-3 py-2 rounded-md text-sm border ${entryType === "credit" ? "bg-warning text-warning-foreground border-warning" : ""}`}>
              Add Pending
            </button>
          </div>
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount ₹" className={inputCls} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={entryType === "payment" ? "Payment note" : "Why pending was added"} className={inputCls} />
          <button onClick={submitEntry} disabled={busy} className={`w-full px-4 py-2 rounded-lg text-sm font-medium ${entryType === "payment" ? "bg-success text-success-foreground" : "bg-warning text-warning-foreground"}`}>
            {busy ? "Saving..." : entryType === "payment" ? "Save Payment" : "Save Pending"}
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-lg border p-4 space-y-3">
            <div className="font-semibold text-sm">Supplier Ledger PDF</div>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={range.start} onChange={(e) => setRange((current) => ({ ...current, start: e.target.value }))} className={inputCls} />
              <input type="date" value={range.end} onChange={(e) => setRange((current) => ({ ...current, end: e.target.value }))} className={inputCls} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded border p-2">
                <div className="text-muted-foreground">Opening</div>
                <div className="font-semibold tabular-nums">{inr(openingBalance)}</div>
              </div>
              <div className="rounded border p-2">
                <div className="text-muted-foreground">Period Credit</div>
                <div className="font-semibold tabular-nums">{inr(periodCredit)}</div>
              </div>
              <div className="rounded border p-2">
                <div className="text-muted-foreground">Closing</div>
                <div className="font-semibold tabular-nums">{inr(closingBalance)}</div>
              </div>
            </div>
            <button onClick={downloadLedgerPDF} className="w-full px-4 py-2 rounded-lg border text-sm font-medium flex items-center justify-center gap-2">
              <Download className="w-4 h-4" /> Download Ledger PDF
            </button>
          </div>

          <h4 className="font-semibold text-sm mb-3 flex items-center gap-2"><Landmark className="w-4 h-4" /> Payable History</h4>
          <div className="divide-y">
            {filteredHistory.map((entry) => (
              <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{entry.note}</div>
                  <div className="text-xs text-muted-foreground">{fmtDateTime(entry.created_at)}</div>
                </div>
                <div className={`text-sm font-semibold tabular-nums ${entry.kind === "credit" ? "text-warning-foreground" : "text-success"}`}>
                  {entry.kind === "credit" ? "+" : "−"}{inr(entry.amount)}
                </div>
              </div>
            ))}
            {filteredHistory.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">No supplier ledger entries in selected period</p>}
          </div>

          <div className="pt-5 mt-5 border-t">
            <button
              onClick={deleteSupplier}
              disabled={busy}
              className="w-full px-4 py-2 rounded-lg bg-destructive text-destructive-foreground text-sm font-medium disabled:opacity-50"
            >
              {busy ? "Working..." : "Delete Supplier"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, sub, tone = "default" }: { label: string; value: string; sub?: string; tone?: "default" | "warning" }) {
  return (
    <div className={`p-4 ${tone === "warning" ? "card-professional border-warning/35 bg-warning/5" : "card-professional"}`}>
      <div className="panel-title">{label}</div>
      <div className="metric-value mt-1">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
    </div>
  );
}

const inputCls = "input-professional";
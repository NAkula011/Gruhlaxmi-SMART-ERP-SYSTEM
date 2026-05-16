import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { exportCSV } from "@/lib/export";
import { fmtDateTime, inr } from "@/lib/format";
import { Download, Plus, Receipt, Search, Wallet } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/customers")({ component: Customers });

function Customers() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<any | null>(null);

  const { data: customers = [] } = useQuery({
    queryKey: ["customers"],
    queryFn: async () => (await supabase.from("customers").select("*").order("name")).data ?? [],
  });

  const filtered = customers.filter((customer: any) => !q || customer.name.toLowerCase().includes(q.toLowerCase()) || (customer.phone ?? "").includes(q));
  const totalDues = customers.reduce((sum: number, customer: any) => sum + Number(customer.total_due || 0), 0);
  const customersWithDue = customers.filter((customer: any) => Number(customer.total_due || 0) > 0).length;

  return (
    <div className="space-y-6 pb-8">
      <section className="bg-white p-5 lg:p-6 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">CRM</p>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight mt-1">Customer Management</h1>
            <p className="text-sm text-gray-600 mt-2">Manage Udhar ledger and track receivables</p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Customers</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{String(customers.length)}</div>
          <div className="text-xs text-gray-600 mt-2">Registered accounts</div>
        </div>
        <div className="bg-[#1f2937] p-4 rounded-lg border border-[#374151] shadow-sm">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Total Receivables</div>
          <div className="text-2xl font-bold text-white mt-2">₹{totalDues.toLocaleString('en-IN')}</div>
          <div className="text-xs text-gray-400 mt-2">Across {customers.length} accounts</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Overdue (&gt;30 Days)</div>
          <div className="text-2xl font-bold text-[#dc2626] mt-2">{String(customersWithDue)}</div>
          <div className="text-xs text-gray-600 mt-2">Potential exposure: {inr(totalDues)}</div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="flex items-center gap-3 justify-between flex-wrap">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customers, phones, or balances…" className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900" />
          </div>
          <button onClick={() => exportCSV(filtered.map((customer: any) => ({ name: customer.name, phone: customer.phone, address: customer.address, total_due: customer.total_due })), "customers.csv")} className="px-3 py-2.5 rounded-lg border border-[#d1d5db] text-sm flex items-center gap-2 text-gray-700 bg-white hover:bg-gray-50">
            Export
          </button>
          <button onClick={() => setOpen(true)} className="px-4 py-2.5 rounded-lg bg-[#1f2937] text-white font-semibold text-sm flex items-center gap-2 shadow-md hover:bg-gray-800">
            Add Customer
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-[#e5e7eb] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f9fafb] border-b border-[#e5e7eb]">
              <tr>
                <th className="px-4 py-3 font-semibold text-gray-700 text-left">Customer Name</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-left">Contact</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-left">Address</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-right">Current Balance</th>
                <th className="px-4 py-3 font-semibold text-gray-700">Status</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5e7eb]">
              {filtered.map((customer: any) => (
                <tr key={customer.id} className="hover:bg-[#f9fafb] cursor-pointer transition-colors" onClick={() => setActive(customer)}>
                  <td className="px-4 py-3 font-semibold text-gray-900">{customer.name}</td>
                  <td className="px-4 py-3 text-gray-600">{customer.phone ?? "—"}</td>
                  <td className="px-4 py-3 text-gray-600 truncate max-w-[220px]">{customer.address ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">₹{(customer.total_due || 0).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block px-2 py-1 text-xs font-semibold rounded ${Number(customer.total_due || 0) > 0 ? 'bg-[#fee2e2] text-[#991b1b]' : 'bg-[#dbeafe] text-[#1e40af]'}`}>
                      {Number(customer.total_due || 0) > 0 ? 'OVERDUE' : 'ACTIVE'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-[#2563eb] font-semibold">View</td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={6} className="text-center py-12 text-gray-500">No customers found.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <AddDialog
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            qc.invalidateQueries({ queryKey: ["customers"] });
          }}
        />
      )}
      {active && (
        <LedgerDrawer
          customer={active}
          onClose={() => setActive(null)}
          onChanged={() => {
            qc.invalidateQueries({ queryKey: ["customers"] });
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
    opening_due: "",
    note: "Opening due balance",
    date: new Date().toISOString().slice(0, 10),
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const openingDue = Number(form.opening_due || 0);

    const { data: customer, error } = await supabase
      .from("customers")
      .insert({
        name: form.name,
        phone: form.phone || null,
        address: form.address || null,
        total_due: openingDue,
      })
      .select()
      .single();

    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }

    if (openingDue > 0) {
      const { error: ledgerError } = await supabase.from("ledger_entries").insert({
        customer_id: customer.id,
        entry_type: "credit",
        amount: openingDue,
        note: form.note || "Opening due balance",
        created_at: new Date(`${form.date}T12:00:00`).toISOString(),
      });
      if (ledgerError) {
        setBusy(false);
        return toast.error(ledgerError.message);
      }
    }

    setBusy(false);
    toast.success("Customer saved");
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4">
      <form onSubmit={submit} className="bg-white w-full max-w-md p-6 rounded-lg space-y-3 shadow-lg">
        <h3 className="text-lg font-bold text-gray-900">Add Customer</h3>
        <input required placeholder="Customer Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
        <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
        <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
        <input type="number" step="0.01" placeholder="Opening outstanding ₹" value={form.opening_due} onChange={(e) => setForm({ ...form, opening_due: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
        <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900" />
        <input placeholder="Opening note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-[#d1d5db] text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
          <button disabled={busy} className="px-4 py-2 rounded-lg bg-[#1f2937] text-white text-sm font-medium shadow-sm">{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

function LedgerDrawer({ customer, onClose, onChanged }: any) {
  const [busy, setBusy] = useState(false);
  const [entryType, setEntryType] = useState<"credit" | "payment">("payment");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const { data: entries = [], refetch } = useQuery({
    queryKey: ["ledger", customer.id],
    queryFn: async () => (await supabase.from("ledger_entries").select("*").eq("customer_id", customer.id).order("created_at", { ascending: false })).data ?? [],
  });

  const summary = useMemo(() => {
    return entries.reduce(
      (acc: { credit: number; payment: number }, entry: any) => {
        const amountValue = Number(entry.amount || 0);
        if (entry.entry_type === "payment") acc.payment += amountValue;
        else acc.credit += amountValue;
        return acc;
      },
      { credit: 0, payment: 0 },
    );
  }, [entries]);

  const submitEntry = async () => {
    const numericAmount = Number(amount || 0);
    if (numericAmount <= 0) return toast.error("Enter amount");

    setBusy(true);
    const createdAt = new Date(`${date}T12:00:00`).toISOString();
    const nextDue =
      entryType === "credit"
        ? Number(customer.total_due || 0) + numericAmount
        : Math.max(0, Number(customer.total_due || 0) - numericAmount);

    const { error: ledgerError } = await supabase.from("ledger_entries").insert({
      customer_id: customer.id,
      entry_type: entryType,
      amount: numericAmount,
      note: note || (entryType === "credit" ? "Manual credit / cash given" : "Payment received"),
      created_at: createdAt,
    });
    if (ledgerError) {
      setBusy(false);
      return toast.error(ledgerError.message);
    }

    const { error: updateError } = await supabase.from("customers").update({ total_due: nextDue }).eq("id", customer.id);
    if (updateError) {
      setBusy(false);
      return toast.error(updateError.message);
    }

    customer.total_due = nextDue;
    setBusy(false);
    setAmount("");
    setNote("");
    toast.success(entryType === "credit" ? "Customer credit added" : "Payment recorded");
    refetch();
    onChanged();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex justify-end" onClick={onClose}>
      <div className="section-card w-full max-w-md h-full overflow-auto rounded-none" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b sticky top-0 bg-card">
          <div className="text-sm text-muted-foreground">{customer.phone ?? ""}</div>
          <h3 className="text-xl font-semibold">{customer.name}</h3>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Outstanding</span>
            <span className="text-2xl font-bold tabular-nums text-destructive">{inr(customer.total_due)}</span>
          </div>
        </div>

        <div className="p-5 border-b bg-muted/30 space-y-3">
          <div className="text-sm font-medium flex items-center gap-2"><Wallet className="w-4 h-4" /> Customer Ledger Entry</div>
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setEntryType("payment")} className={`px-3 py-2 rounded-md text-sm border ${entryType === "payment" ? "bg-success text-success-foreground border-success" : ""}`}>
              Receive Payment
            </button>
            <button onClick={() => setEntryType("credit")} className={`px-3 py-2 rounded-md text-sm border ${entryType === "credit" ? "bg-destructive text-destructive-foreground border-destructive" : ""}`}>
              Give Credit
            </button>
          </div>
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount ₹" className={inputCls} />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={entryType === "credit" ? "Why you gave credit / cash" : "Payment note"} className={inputCls} />
          <button onClick={submitEntry} disabled={busy} className={`w-full px-4 py-2 rounded-lg text-sm font-medium ${entryType === "payment" ? "bg-success text-success-foreground" : "bg-destructive text-destructive-foreground"}`}>
            {busy ? "Saving..." : entryType === "payment" ? "Save Payment" : "Save Credit"}
          </button>
        </div>

        <div className="p-5 border-b">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Total Credit Given</div>
              <div className="text-lg font-semibold mt-1">{inr(summary.credit)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">Total Received</div>
              <div className="text-lg font-semibold mt-1">{inr(summary.payment)}</div>
            </div>
          </div>
        </div>

        <div className="p-5">
          <h4 className="font-semibold text-sm mb-3 flex items-center gap-2"><Receipt className="w-4 h-4" /> Ledger History</h4>
          <div className="divide-y">
            {entries.map((entry: any) => (
              <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{entry.note ?? entry.entry_type}</div>
                  <div className="text-xs text-muted-foreground">{fmtDateTime(entry.created_at)}</div>
                </div>
                <div className={`text-sm font-semibold tabular-nums ${entry.entry_type === "credit" ? "text-destructive" : "text-success"}`}>
                  {entry.entry_type === "credit" ? "+" : "−"}{inr(entry.amount)}
                </div>
              </div>
            ))}
            {entries.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">No entries yet</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, sub, tone = "default" }: { label: string; value: string; sub?: string; tone?: "default" | "danger" }) {
  return (
    <div className={`p-4 ${tone === "danger" ? "card-professional border-destructive/35 bg-destructive/5" : "card-professional"}`}>
      <div className="panel-title">{label}</div>
      <div className="metric-value mt-1 tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
    </div>
  );
}

const inputCls = "input-professional";

import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { inr, fmtDate } from "@/lib/format";
import { Plus, Trash2, Download } from "lucide-react";
import { toast } from "sonner";
import { exportCSV } from "@/lib/export";

const CATEGORIES = ["Electricity", "Rent", "Salary", "Transportation", "Misc"];

export const Route = createFileRoute("/_app/expenses")({ component: Expenses });

function Expenses() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses"],
    queryFn: async () => (await supabase.from("expenses").select("*").order("expense_date", { ascending: false }).limit(200)).data ?? [],
  });
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);
  const monthExp = expenses.filter((e: any) => new Date(e.expense_date) >= monthStart);
  const total = expenses.reduce((s: number, e: any) => s + Number(e.amount), 0);
  const monthTotal = monthExp.reduce((s: number, e: any) => s + Number(e.amount), 0);
  const byCat = CATEGORIES.map((c) => ({ name: c, total: monthExp.filter((e: any) => e.category === c).reduce((s: number, e: any) => s + Number(e.amount), 0) }));

  const del = async (id: string) => {
    if (!confirm("Delete this expense?")) return;
    const { error } = await supabase.from("expenses").delete().eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["expenses"] }); toast.success("Deleted");
  };

  return (
    <div className="space-y-6 pb-8">
      <section className="bg-white p-5 lg:p-6 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Finance</p>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight mt-1">Expense Management</h1>
            <p className="text-sm text-gray-600 mt-2">Track and analyze operational expenses by category</p>
          </div>
        </div>
      </section>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">This Month</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">₹{monthTotal.toLocaleString('en-IN')}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">All Time</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">₹{total.toLocaleString('en-IN')}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Entries</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{expenses.length}</div>
        </div>
      </div>

      <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
        <h3 className="font-semibold text-gray-900 mb-4">By Category (This Month)</h3>
        <div className="space-y-3">
          {byCat.map((c) => {
            const pct = monthTotal ? (c.total / monthTotal) * 100 : 0;
            return (
              <div key={c.name}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-700 font-medium">{c.name}</span>
                  <span className="text-gray-900 font-semibold tabular-nums">₹{c.total.toLocaleString('en-IN')}</span>
                </div>
                <div className="h-2 rounded-full bg-[#e5e7eb] overflow-hidden">
                  <div className="h-full bg-[#2563eb] transition-all" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button onClick={() => exportCSV(expenses.map((e: any) => ({ date: e.expense_date, category: e.category, amount: e.amount, note: e.note })), "expenses.csv")} className="px-3 py-2.5 rounded-lg border border-[#d1d5db] text-sm flex items-center gap-2 text-gray-700 bg-white hover:bg-gray-50">
          📥 CSV
        </button>
        <button onClick={() => setOpen(true)} className="px-4 py-2.5 rounded-lg bg-[#1f2937] text-white font-semibold text-sm flex items-center gap-2 shadow-md hover:bg-gray-800">
          ➕ Add Expense
        </button>
      </div>

      <div className="bg-white rounded-lg border border-[#e5e7eb] shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#f9fafb] border-b border-[#e5e7eb]">
            <tr>
              <th className="px-4 py-3 font-semibold text-gray-700 text-left">Date</th>
              <th className="px-4 py-3 font-semibold text-gray-700 text-left">Category</th>
              <th className="px-4 py-3 font-semibold text-gray-700 text-left">Note</th>
              <th className="px-4 py-3 font-semibold text-gray-700 text-right">Amount</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e5e7eb]">
            {expenses.map((e: any) => (
              <tr key={e.id} className="hover:bg-[#f9fafb] transition-colors">
                <td className="px-4 py-3 text-gray-900">{fmtDate(e.expense_date)}</td>
                <td className="px-4 py-3"><span className="inline-block px-2 py-1 bg-[#dbeafe] text-[#1e40af] text-xs font-semibold rounded">{e.category}</span></td>
                <td className="px-4 py-3 text-gray-600">{e.note ?? "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">₹{(e.amount || 0).toLocaleString('en-IN')}</td>
                <td className="px-4 py-3 text-right"><button onClick={() => del(e.id)} className="p-1.5 hover:bg-[#fee2e2] text-[#dc2626] rounded transition-colors"><Trash2 className="w-4 h-4" /></button></td>
              </tr>
            ))}
            {expenses.length === 0 && <tr><td colSpan={5} className="text-center py-12 text-gray-500">No expenses yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {open && <AddDialog onClose={() => setOpen(false)} onSaved={() => { setOpen(false); qc.invalidateQueries({ queryKey: ["expenses"] }); }} />}
    </div>
  );
}

function AddDialog({ onClose, onSaved }: any) {
  const [form, setForm] = useState({ category: CATEGORIES[0], amount: "", note: "", expense_date: new Date().toISOString().slice(0, 10) });
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase.from("expenses").insert({ ...form, amount: Number(form.amount) });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Saved"); onSaved();
  };
  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4">
      <form onSubmit={submit} className="bg-white w-full max-w-md p-6 rounded-lg space-y-3 shadow-lg">
        <h3 className="text-lg font-bold text-gray-900">Add Expense</h3>
        <select value={form.category} onChange={(e) => setForm({...form, category: e.target.value})} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900">
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <input type="number" step="0.01" placeholder="Amount ₹" value={form.amount} onChange={(e) => setForm({...form, amount: e.target.value})} required className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
        <input type="date" value={form.expense_date} onChange={(e) => setForm({...form, expense_date: e.target.value})} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900" />
        <input placeholder="Note / Description" value={form.note} onChange={(e) => setForm({...form, note: e.target.value})} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-[#d1d5db] text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
          <button disabled={busy} className="px-4 py-2 rounded-lg bg-[#1f2937] text-white text-sm font-medium shadow-sm">{busy ? "Saving..." : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

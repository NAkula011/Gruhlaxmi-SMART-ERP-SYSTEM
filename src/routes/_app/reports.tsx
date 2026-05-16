import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getStructuredInsights } from "@/lib/assistant.functions";
import { getFinancialReport, updateCashBalance } from "@/lib/reports.functions";
import { fmtDate, inr } from "@/lib/format";
import { exportCSV, exportXLSX, generateBalanceSheetPDF } from "@/lib/export";
import { Sparkles, Download, FileSpreadsheet, TrendingUp, Package, Receipt, Target } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, CartesianGrid } from "recharts";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/reports")({ component: Reports });

const assetTypeLabels = {
  savings: "Savings",
  rd: "RD",
  fd: "FD",
  investment: "Investment",
} as const;

function Reports() {
  const qc = useQueryClient();
  const aiFn = useServerFn(getStructuredInsights);
  const [ai, setAi] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const { data: chart } = useQuery({
    queryKey: ["report-chart"],
    queryFn: async () => {
      const since = new Date(); since.setDate(since.getDate() - 29);
      const { data: sales } = await supabase.from("sales").select("total,profit,created_at").gte("created_at", since.toISOString());
      const { data: items } = await supabase.from("sale_items").select("quantity,line_total,product:products(name)");
      const days: Record<string, { d: string; sales: number; profit: number }> = {};
      for (let i = 0; i < 30; i++) {
        const d = new Date(); d.setDate(d.getDate() - (29 - i));
        const k = d.toISOString().slice(0, 10);
        days[k] = { d: k.slice(5), sales: 0, profit: 0 };
      }
      for (const s of (sales ?? []) as any[]) {
        const k = s.created_at.slice(0, 10);
        if (days[k]) { days[k].sales += Number(s.total); days[k].profit += Number(s.profit); }
      }
      const m = new Map<string, { name: string; revenue: number }>();
      for (const it of (items ?? []) as any[]) {
        const n = it.product?.name ?? "—";
        const cur = m.get(n) ?? { name: n, revenue: 0 };
        cur.revenue += Number(it.line_total); m.set(n, cur);
      }
      const top = [...m.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 8);
      return { series: Object.values(days), top };
    },
  });

  const [range, setRange] = useState<{ start: string; end: string }>({ start: (() => { const d = new Date(); d.setDate(d.getDate() - 29); return d.toISOString().slice(0,10); })(), end: new Date().toISOString().slice(0,10) });
  const reportFn = useServerFn(getFinancialReport);
  const cashFn = useServerFn(updateCashBalance);
  const [report, setReport] = useState<any>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [cashAmount, setCashAmount] = useState<string>("");
  const [cashMode, setCashMode] = useState<"set" | "add" | "subtract">("set");
  const [cashLoading, setCashLoading] = useState(false);
  const [savingBusy, setSavingBusy] = useState(false);
  const [savingForm, setSavingForm] = useState({
    asset_type: "savings",
    asset_name: "",
    entry_type: "deposit",
    amount: "",
    note: "",
    date: new Date().toISOString().slice(0, 10),
  });

  const { data: savingsEntries = [] } = useQuery({
    queryKey: ["savings-entries"],
    queryFn: async () => (await supabase.from("savings_entries").select("*").order("created_at", { ascending: false })).data ?? [],
  });

  // quick derived metrics for the UI
  const series = chart?.series ?? [];
  const totalSales30 = series.reduce((s: number, r: any) => s + Number(r.sales || 0), 0);
  const totalProfit30 = series.reduce((s: number, r: any) => s + Number(r.profit || 0), 0);
  const topProductsCount = (chart?.top ?? []).length;

  const savingsSummary = savingsEntries.reduce((acc: Record<string, number>, entry: any) => {
    const factor = entry.entry_type === "withdraw" ? -1 : 1;
    acc[entry.asset_type] = (acc[entry.asset_type] ?? 0) + Number(entry.amount || 0) * factor;
    return acc;
  }, { savings: 0, rd: 0, fd: 0, investment: 0 });

  const generateInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await aiFn({});
      setAi(res);
      if (!(res as any)?.insights && !(res as any)?.summary) setAiError("Insights not available");
    } catch (e: any) {
      setAi(null);
      setAiError(e?.message ?? "Could not generate insights");
    } finally {
      setAiLoading(false);
    }
  };

  const generateReport = async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      const res = await reportFn({ data: { startDate: range.start, endDate: range.end, groupBy: "day" } });
      if ((res as any).ok) {
        setReport(res);
        setCashAmount(String(Number((res as any).openingCash || 0)));
      }
      else {
        setReport(null);
        setReportError((res as any)?.error ?? "Could not generate balance sheet");
      }
    } catch (e: any) {
      setReport(null);
      setReportError(e?.message ?? "Could not generate balance sheet");
    } finally {
      setReportLoading(false);
    }
  };

  const changeCashBalance = async () => {
    const amt = Number(cashAmount || 0);
    if (!Number.isFinite(amt) || amt < 0) {
      setReportError("Invalid cash amount");
      return;
    }
    setCashLoading(true);
    setReportError(null);
    try {
      const res = await cashFn({ data: { mode: cashMode, amount: amt, note: "Manual cash balance update" } });
      if (!(res as any).ok) {
        setReportError((res as any)?.error ?? "Could not update cash balance");
        return;
      }
      await generateReport();
    } catch (e: any) {
      setReportError(e?.message ?? "Could not update cash balance");
    } finally {
      setCashLoading(false);
    }
  };

  const saveInvestmentEntry = async () => {
    const amount = Number(savingForm.amount || 0);
    if (amount <= 0) {
      setReportError("Invalid savings / investment amount");
      return;
    }

    const currentBalance = Number(savingsSummary[savingForm.asset_type] || 0);
    if (savingForm.entry_type === "withdraw" && amount > currentBalance) {
      setReportError(`Withdraw amount ${assetTypeLabels[savingForm.asset_type as keyof typeof assetTypeLabels]} balance se zyada hai`);
      return;
    }

    setSavingBusy(true);
    setReportError(null);
    const createdAt = new Date(`${savingForm.date}T12:00:00`).toISOString();
    const { error } = await supabase.from("savings_entries").insert({
      asset_type: savingForm.asset_type,
      asset_name: savingForm.asset_name || null,
      entry_type: savingForm.entry_type,
      amount,
      note: savingForm.note || null,
      created_at: createdAt,
    });
    setSavingBusy(false);

    if (error) {
      setReportError(error.message);
      return;
    }

    setSavingForm((current) => ({ ...current, asset_name: "", amount: "", note: "" }));
    toast.success("Savings / investment entry saved");
    qc.invalidateQueries({ queryKey: ["savings-entries"] });
    if (report) await generateReport();
  };

  const downloadPDF = async () => {
    try {
      let source = report;

      // If user clicks PDF before generating, auto-generate first.
      if (!source) {
        setReportLoading(true);
        setReportError(null);
        const res = await reportFn({ data: { startDate: range.start, endDate: range.end, groupBy: "day" } });
        if (!(res as any).ok) {
          const msg = (res as any)?.error ?? "Could not generate balance sheet";
          setReportError(msg);
          toast.error(msg);
          return;
        }
        source = res;
        setReport(res);
      }

      const bs = source.balanceSheet;
      generateBalanceSheetPDF({
        businessName: "Gruhlaxmi Gruhudyog",
        asOfDate: bs.asOfDate || range.end,
        assets: {
          cash: Number(bs.assets.cash || 0),
          receivables: Number(bs.assets.receivables || 0),
          inventory: Number(bs.assets.inventory || 0),
          savings: Number(bs.assets.financialAssets?.savings || 0),
          rd: Number(bs.assets.financialAssets?.rd || 0),
          fd: Number(bs.assets.financialAssets?.fd || 0),
          investment: Number(bs.assets.financialAssets?.investment || 0),
        },
        liabilities: {
          payables: Number(bs.liabilities.payables || 0),
        },
        equity: {
          openingCapital: Number(bs.equityBreakdown?.openingCapital || 0),
          retainedEarnings: Number(bs.equityBreakdown?.retainedEarnings || 0),
          total: Number(bs.equity || 0),
        },
        totals: {
          currentAssets: Number(bs.assets.currentAssetsTotal || 0),
          nonCurrentAssets: Number(bs.assets.totalFinancialAssets || 0),
          assets: Number(bs.totalAssets || 0),
          liabilitiesAndEquity: Number((bs.totalLiabilities || 0) + (bs.equity || 0)),
        },
      });
      toast.success("Balance sheet PDF downloaded");
    } catch (e: any) {
      const msg = e?.message ?? "PDF download failed";
      setReportError(msg);
      toast.error(msg);
    } finally {
      setReportLoading(false);
    }
  };

  const downloadAll = async (type: "csv" | "xlsx") => {
    const [products, sales, customers, expenses, items] = await Promise.all([
      supabase.from("products").select("name,sku,barcode,unit,quantity,buy_price,sell_price,gst_rate,low_stock_threshold"),
      supabase.from("sales").select("invoice_no,created_at,subtotal,gst_amount,discount,total,profit,payment_mode,paid_amount,due_amount,customer:customers(name)"),
      supabase.from("customers").select("name,phone,address,total_due"),
      supabase.from("expenses").select("expense_date,category,amount,note"),
      supabase.from("sale_items").select("sale:sales(invoice_no,created_at),product:products(name),quantity,unit_price,gst_rate,line_total"),
    ]);
    const salesRows = (sales.data ?? []).map((s: any) => ({ ...s, customer: s.customer?.name ?? "Walk-in" }));
    const itemRows = (items.data ?? []).map((i: any) => ({ invoice_no: i.sale?.invoice_no, date: i.sale?.created_at, product: i.product?.name, quantity: i.quantity, unit_price: i.unit_price, gst_rate: i.gst_rate, line_total: i.line_total }));
    if (type === "csv") {
      exportCSV(salesRows, "sales.csv");
      exportCSV(products.data ?? [], "inventory.csv");
      exportCSV(customers.data ?? [], "customers.csv");
      exportCSV(expenses.data ?? [], "expenses.csv");
      exportCSV(savingsEntries, "savings-investments.csv");
    } else {
      exportXLSX([
        { name: "Sales", rows: salesRows },
        { name: "Sale Items", rows: itemRows },
        { name: "Inventory", rows: products.data ?? [] },
        { name: "Customers", rows: customers.data ?? [] },
        { name: "Expenses", rows: expenses.data ?? [] },
        { name: "Investments", rows: savingsEntries as any[] },
      ], `gruhlaxmi-gruhudyog-export-${new Date().toISOString().slice(0,10)}.xlsx`);
    }
  };

  return (
    <div className="page-stack max-w-7xl mx-auto">
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="panel-title">Analytics</p>
          <h2 className="text-2xl font-semibold">Reports & Balance Sheet</h2>
          <p className="text-sm text-muted-foreground mt-1">Generate financial reports, monitor cash positions, and review AI-powered insights.</p>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" value={range.start} onChange={(e) => setRange(r => ({ ...r, start: e.target.value }))} className="input-professional" />
          <input type="date" value={range.end} onChange={(e) => setRange(r => ({ ...r, end: e.target.value }))} className="input-professional" />
          <button onClick={generateReport} disabled={reportLoading} className="px-3 py-2 text-sm rounded-lg border bg-primary text-primary-foreground disabled:opacity-50 shadow-sm">
            {reportLoading ? "Generating…" : "Generate"}
          </button>
          <button onClick={downloadPDF} disabled={reportLoading} className="px-3 py-2 text-sm rounded-lg border flex items-center gap-2 disabled:opacity-50">
            <Download className="w-4 h-4" /> PDF
          </button>
          <button onClick={() => downloadAll("csv")} className="px-3 py-2 text-sm rounded-lg border flex items-center gap-2"><Download className="w-4 h-4" /> CSV</button>
          <button onClick={() => downloadAll("xlsx")} className="px-3 py-2 text-sm rounded-lg bg-success text-success-foreground flex items-center gap-2"><FileSpreadsheet className="w-4 h-4" /> Excel</button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mt-4">
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">30-day Sales</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{inr(totalSales30)}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">30-day Profit</div>
          <div className={`text-2xl font-bold mt-2 ${totalProfit30 >= 0 ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>{inr(totalProfit30)}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Top Products</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{topProductsCount}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Report Date</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{fmtDate(new Date().toISOString())}</div>
        </div>
      </div>

      <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="font-semibold mb-2">Cash Balance Control</div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={cashMode} onChange={(e) => setCashMode(e.target.value as any)} className="input-professional">
            <option value="set">Set</option>
            <option value="add">Add</option>
            <option value="subtract">Subtract</option>
          </select>
          <input
            type="number"
            step="0.01"
            value={cashAmount}
            onChange={(e) => setCashAmount(e.target.value)}
            placeholder="Amount"
            className="input-professional"
          />
          <button onClick={changeCashBalance} disabled={cashLoading} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm disabled:opacity-50 shadow-sm">
            {cashLoading ? "Saving..." : "Update Cash"}
          </button>
        </div>
      </div>

      <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm space-y-4">
        <div className="font-semibold">Savings / RD / FD / Investment</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(assetTypeLabels).map(([key, label]) => (
            <Mini key={key} label={label} value={inr(savingsSummary[key] || 0)} />
          ))}
        </div>
        <div className="grid gap-2 md:grid-cols-6">
          <select value={savingForm.asset_type} onChange={(e) => setSavingForm((current) => ({ ...current, asset_type: e.target.value }))} className="input-professional">
            {Object.entries(assetTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <select value={savingForm.entry_type} onChange={(e) => setSavingForm((current) => ({ ...current, entry_type: e.target.value }))} className="input-professional">
            <option value="deposit">Add / Deposit</option>
            <option value="withdraw">Withdraw</option>
          </select>
          <input value={savingForm.asset_name} onChange={(e) => setSavingForm((current) => ({ ...current, asset_name: e.target.value }))} placeholder="Name (optional)" className="input-professional" />
          <input type="number" step="0.01" value={savingForm.amount} onChange={(e) => setSavingForm((current) => ({ ...current, amount: e.target.value }))} placeholder="Amount" className="input-professional" />
          <input type="date" value={savingForm.date} onChange={(e) => setSavingForm((current) => ({ ...current, date: e.target.value }))} className="input-professional" />
          <button onClick={saveInvestmentEntry} disabled={savingBusy} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm disabled:opacity-50 shadow-sm">
            {savingBusy ? "Saving..." : "Save Entry"}
          </button>
        </div>
        <input value={savingForm.note} onChange={(e) => setSavingForm((current) => ({ ...current, note: e.target.value }))} placeholder="Note" className="input-professional" />
        <div className="data-table-wrap">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Date</th>
                <th className="px-3 py-2 text-left font-medium">Type</th>
                <th className="px-3 py-2 text-left font-medium">Name</th>
                <th className="px-3 py-2 text-left font-medium">Entry</th>
                <th className="px-3 py-2 text-left font-medium">Note</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {savingsEntries.slice(0, 10).map((entry: any) => (
                <tr key={entry.id}>
                  <td className="px-3 py-2">{fmtDate(entry.created_at)}</td>
                  <td className="px-3 py-2">{assetTypeLabels[entry.asset_type as keyof typeof assetTypeLabels] ?? entry.asset_type}</td>
                  <td className="px-3 py-2">{entry.asset_name ?? "—"}</td>
                  <td className="px-3 py-2">{entry.entry_type === "withdraw" ? "Withdraw" : "Deposit"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{entry.note ?? "—"}</td>
                  <td className={`px-3 py-2 text-right tabular-nums ${entry.entry_type === "withdraw" ? "text-destructive" : "text-success"}`}>{entry.entry_type === "withdraw" ? "-" : "+"}{inr(entry.amount)}</td>
                </tr>
              ))}
              {savingsEntries.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No savings / investment entries yet</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold flex items-center gap-2"><Sparkles className="w-4 h-4 text-primary" /> AI Insights & Forecast</h3>
          <button onClick={generateInsights} disabled={aiLoading} className="px-3 py-1.5 text-sm rounded-lg bg-primary text-primary-foreground disabled:opacity-50 shadow-sm">
            {aiLoading ? "Analysing…" : ai ? "Refresh" : "Generate"}
          </button>
        </div>
        {!ai && !aiLoading && <p className="text-sm text-muted-foreground">Click Generate to get AI-powered insights, forecasts and restock suggestions for the last 30 days.</p>}
        {aiError && <p className="text-sm text-destructive mb-3">{aiError}</p>}
        {ai?.summary && (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">30-day Sales</div>
              <div className="text-2xl font-bold text-gray-900 mt-2">{inr(ai.summary.totalSales)}</div>
              <div className="text-xs text-muted-foreground mt-1">Gross: {inr(ai.summary.grossProfit)} · Expenses: {inr(ai.summary.totalExp)}</div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Net Profit</div>
              <div className={`text-2xl font-bold mt-2 ${ai.summary.netProfit >= 0 ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>{inr(ai.summary.netProfit)}</div>
              <div className="text-xs text-muted-foreground mt-1">Profitability over the last 30 days</div>
            </div>
            <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Low Stock Alerts</div>
              <div className="text-2xl font-bold text-gray-900 mt-2">{ai.summary.lowStockCount}</div>
              <div className="text-xs text-muted-foreground mt-1">Immediate restock suggestions below</div>
            </div>
          </div>
        )}

        {ai?.summary?.topItems && (
          <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
            <h3 className="font-semibold mb-3">Top Products (30 days)</h3>
            <div className="data-table-wrap">
              <table className="w-full text-sm">
                <thead className="bg-[#f9fafb] border-b border-[#e5e7eb]">
                  <tr>
                    <th className="px-3 py-2 text-left">Product</th>
                    <th className="px-3 py-2 text-right">Units Sold</th>
                    <th className="px-3 py-2 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {ai.summary.topItems.map((p: any, i: number) => (
                    <tr key={i}>
                      <td className="px-3 py-2">{p.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{p.qty}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{inr(p.rev)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {ai?.summary?.lowStock && ai.summary.lowStock.length > 0 && (
          <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
            <h3 className="font-semibold mb-3">Critical Low Stock</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {ai.summary.lowStock.map((p: any) => (
                <div key={p.id} className="p-3 rounded border border-[#fee2e2]"><div className="font-semibold">{p.name}</div><div className="text-xs text-muted-foreground">{p.quantity} in stock · threshold {p.low_stock_threshold}</div></div>
              ))}
            </div>
          </div>
        )}

        {ai?.summary?.expByCat && ai.summary.expByCat.length > 0 && (
          <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
            <h3 className="font-semibold mb-3">Expenses by Category (30 days)</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ai.summary.expByCat.map((c: any) => (
                <div key={c.name} className="flex items-center justify-between p-3 rounded bg-[#f8fafc]">
                  <div className="text-sm">{c.name}</div>
                  <div className="font-semibold">{inr(c.total)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {ai?.insights && <div className="mt-4 whitespace-pre-wrap text-sm leading-6 text-foreground bg-muted/30 rounded-lg p-4">{ai.insights}</div>}
      </div>

      <div className="section-card p-5">
        <h3 className="font-semibold mb-4">Sales · Last 30 days</h3>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart?.series ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="d" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v: any) => inr(v)} />
              <Line type="monotone" dataKey="sales" stroke="var(--primary)" strokeWidth={2} dot={false} name="Sales" />
              <Line type="monotone" dataKey="profit" stroke="var(--success)" strokeWidth={2} dot={false} name="Profit" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {report && (
        <div className="section-card p-5">
          <h3 className="font-semibold mb-1">Balance Sheet</h3>
          <p className="text-sm text-muted-foreground mb-4">As at {fmtDate(report.balanceSheet.asOfDate || range.end)}</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border bg-sky-50/70 p-4">
              <div className="text-sm font-semibold mb-3">Assets</div>
              <div className="space-y-2 text-sm">
                <Row label="Cash" value={inr(report.balanceSheet.assets.cash)} />
                <Row label="Accounts receivable" value={inr(report.balanceSheet.assets.receivables)} />
                <Row label="Inventory value" value={inr(report.balanceSheet.assets.inventory)} />
                <Row label="Current assets total" value={inr(report.balanceSheet.assets.currentAssetsTotal || 0)} strong />
                <Row label="Savings" value={inr(report.balanceSheet.assets.financialAssets?.savings || 0)} />
                <Row label="RD" value={inr(report.balanceSheet.assets.financialAssets?.rd || 0)} />
                <Row label="FD" value={inr(report.balanceSheet.assets.financialAssets?.fd || 0)} />
                <Row label="Investments" value={inr(report.balanceSheet.assets.financialAssets?.investment || 0)} />
                <Row label="Total assets" value={inr(report.balanceSheet.totalAssets)} strong />
              </div>
            </div>
            <div className="rounded-lg border bg-sky-50/70 p-4">
              <div className="text-sm font-semibold mb-3">Liabilities & Owner's Equity</div>
              <div className="space-y-2 text-sm">
                <Row label="Accounts payable" value={inr(report.balanceSheet.liabilities.payables || 0)} />
                <Row label="Opening capital" value={inr(report.balanceSheet.equityBreakdown?.openingCapital || 0)} />
                <Row label="Retained earnings" value={inr(report.balanceSheet.equityBreakdown?.retainedEarnings || 0)} />
                <Row label="Total liabilities & equity" value={inr((report.balanceSheet.totalLiabilities || 0) + (report.balanceSheet.equity || 0))} strong />
              </div>
            </div>
          </div>
          <div className="mt-4 text-sm text-muted-foreground">PDF button se reference-style balance sheet download ho jayegi. Values selected end date tak ke site data se calculate ho rahi hain.</div>
        </div>
      )}

      {reportError && <p className="text-sm text-destructive">{reportError}</p>}

      <div className="section-card p-5">
        <h3 className="font-semibold mb-4">Top Products by Revenue</h3>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart?.top ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={60} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v: any) => inr(v)} />
              <Bar dataKey="revenue" fill="var(--primary)" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="section-card bg-gradient-to-br from-primary/5 to-accent/10 p-5">
        {ai?.sections && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Section icon={TrendingUp} title="Highlights" items={ai.sections.highlights} color="primary" />
            <Section icon={Target} title="Action Items / आज करो" items={ai.sections.action_items} color="success" />
            <Section icon={Package} title="Demand Forecast (Next 7 Days)" items={ai.sections.forecast} color="primary" />
            <Section icon={Package} title="Restock Suggestions" items={ai.sections.restock} color="warning" />
            <Section icon={Receipt} title="Expense Observations" items={ai.sections.expense_tips} color="muted" />
          </div>
        )}
        {ai && !ai.sections && <p className="text-sm text-destructive">{(ai as any).error ?? "Insights not available"}</p>}
      </div>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return <div className="card-professional p-4"><div className="panel-title">{label}</div><div className={`metric-value mt-1 ${tone === "success" ? "text-success" : tone === "destructive" ? "text-destructive" : ""}`}>{value}</div></div>;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${strong ? "border-t pt-2 font-semibold" : ""}`}>
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums text-right">{value}</span>
    </div>
  );
}

function Section({ icon: Icon, title, items, color }: any) {
  if (!items?.length) return null;
  const dot = color === "success" ? "bg-success" : color === "warning" ? "bg-warning" : color === "muted" ? "bg-muted-foreground" : "bg-primary";
  return (
    <div className="card-professional-subtle p-4">
      <div className="font-semibold text-sm mb-2 flex items-center gap-2"><Icon className="w-4 h-4 text-primary" /> {title}</div>
      <ul className="space-y-1.5 text-sm">
        {items.map((s: string, i: number) => (
          <li key={i} className="flex gap-2"><span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />{s}</li>
        ))}
      </ul>
    </div>
  );
}

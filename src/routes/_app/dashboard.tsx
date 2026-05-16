import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { StatCard } from "@/components/StatCard";
import { TrendingUp, ShoppingCart, Wallet, Package, AlertTriangle, Receipt, Users, IndianRupee, PiggyBank, ArrowDownRight, ArrowUpRight, Boxes, CircleDollarSign } from "lucide-react";
import { inr, fmtDateTime } from "@/lib/format";

export const Route = createFileRoute("/_app/dashboard")({ component: Dashboard });

function startOfDay() { const d = new Date(); d.setHours(0,0,0,0); return d.toISOString(); }
function startOfMonth() { const d = new Date(); d.setDate(1); d.setHours(0,0,0,0); return d.toISOString(); }

function Dashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const [today, month, dues, suppDues, lowStock, recent, expensesMonth, expensesAll, supplierPaymentsMonth, supplierPaymentsAll, purchaseExpensesMonth, purchaseExpensesAll, productsAll, cashRow, topItems] = await Promise.all([
        supabase.from("sales").select("total,profit,paid_amount,payment_mode").gte("created_at", startOfDay()),
        supabase.from("sales").select("total,profit,paid_amount,payment_mode").gte("created_at", startOfMonth()),
        supabase.from("customers").select("total_due").gt("total_due", 0),
        supabase.from("suppliers").select("pending_amount").gt("pending_amount", 0),
        supabase.from("products").select("id,name,quantity,low_stock_threshold,unit").order("quantity", { ascending: true }).limit(50),
        supabase.from("sales").select("id,invoice_no,total,payment_mode,created_at,customer:customers(name)").order("created_at", { ascending: false }).limit(8),
        supabase.from("expenses").select("amount").gte("expense_date", startOfMonth().slice(0,10)),
        supabase.from("expenses").select("category,amount").gte("expense_date", startOfDay().slice(0,10)),
        supabase.from("supplier_payments").select("amount,created_at").gte("created_at", startOfMonth()),
        supabase.from("supplier_payments").select("amount,created_at"),
        supabase.from("expenses").select("category,amount").gte("expense_date", startOfMonth().slice(0,10)).eq("category", "Stock Purchase"),
        supabase.from("expenses").select("category,amount").eq("category", "Stock Purchase"),
        supabase.from("products").select("quantity,buy_price,sell_price"),
        supabase.from("cash_settings").select("opening_cash").maybeSingle(),
        supabase.from("sale_items").select("product_id,quantity,line_total,product:products(name)"),
      ]);
      const sum = (rows: any[] | null, k: string) => (rows ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
      const cashIn = (rows: any[] | null) => (rows ?? []).filter((r: any) => r.payment_mode !== "credit").reduce((s, r) => s + Number(r.paid_amount), 0);
      const lowStockList = (lowStock.data ?? []).filter((p: any) => Number(p.quantity) <= Number(p.low_stock_threshold));
      const top = new Map<string, { name: string; qty: number; revenue: number }>();
      for (const it of (topItems.data ?? []) as any[]) {
        const k = it.product_id; const cur = top.get(k) ?? { name: it.product?.name ?? "—", qty: 0, revenue: 0 };
        cur.qty += Number(it.quantity); cur.revenue += Number(it.line_total); top.set(k, cur);
      }
      const topList = [...top.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
      const monthExp = sum(expensesMonth.data, "amount");
      const monthProfit = sum(month.data, "profit");
      const monthSupplierPayments = sum(supplierPaymentsMonth.data, "amount");
      const allSupplierPayments = sum(supplierPaymentsAll.data, "amount");
      const monthPurchaseBuying = sum(purchaseExpensesMonth.data, "amount");
      const allPurchaseBuying = sum(purchaseExpensesAll.data, "amount");
      const inventoryValue = sum(productsAll.data, "quantity") * 0 + (productsAll.data ?? []).reduce((acc: number, p: any) => acc + Number(p.quantity || 0) * Number(p.buy_price || 0), 0);
      const cashInflow = sum(today.data, "paid_amount") + sum(month.data, "paid_amount") + sum((expensesAll.data ?? []).filter((r: any) => r.category === "Cash In"), "amount");
      const cashOutflow = sum(expensesAll.data, "amount") + allSupplierPayments;
      const cashBalance = Number(cashRow.data?.opening_cash || 0) + cashInflow - cashOutflow;
      return {
        todaySales: sum(today.data, "total"), todayProfit: sum(today.data, "profit"), todayCount: (today.data ?? []).length,
        monthSales: sum(month.data, "total"), monthGrossProfit: monthProfit, monthExpenses: monthExp,
        monthNetProfit: monthProfit - monthExp,
        cashBalance,
        inventoryValue,
        monthPurchaseBuying,
        allPurchaseBuying,
        monthSupplierPayments,
        allSupplierPayments,
        totalCashIn: cashInflow,
        totalCashOut: cashOutflow,
        customerDues: sum(dues.data, "total_due"),
        customerDueCount: (dues.data ?? []).length,
        supplierDues: sum(suppDues.data, "pending_amount"),
        lowStockCount: lowStockList.length, lowStock: lowStockList.slice(0, 5),
        recent: recent.data ?? [], topProducts: topList,
      };
    },
  });

  if (isLoading) return <div className="text-gray-500">Loading dashboard…</div>;
  const d = data!;

  return (
    <div className="space-y-6 pb-8">
      <section className="bg-white p-5 lg:p-6 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Store Overview</p>
            <h1 className="text-2xl font-bold text-gray-900 tracking-tight mt-1">Business dashboard</h1>
            <p className="text-sm text-gray-600 mt-2">Real-time business performance updated continuously.</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-600">
            <span className="inline-flex h-2 w-2 rounded-full bg-[#10b981]" />
            Live data
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Today's Sales</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{inr(d.todaySales)}</div>
          <div className="text-xs text-gray-600 mt-2">{d.todayCount} bills</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Today's Profit</div>
          <div className="text-2xl font-bold text-[#10b981] mt-2">{inr(d.todayProfit)}</div>
          <div className="text-xs text-gray-600 mt-2">Expected return</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Monthly Sales</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{inr(d.monthSales)}</div>
          <div className="text-xs text-gray-600 mt-2">{d.monthGrossProfit > 0 ? `${Math.round((d.monthGrossProfit / d.monthSales) * 100)}% profit margin` : 'No sales yet'}</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm hover:shadow-md transition-shadow">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Cash Balance</div>
          <div className={`text-2xl font-bold mt-2 ${d.cashBalance >= 0 ? 'text-gray-900' : 'text-[#ef4444]'}`}>{inr(d.cashBalance)}</div>
          <div className="text-xs text-gray-600 mt-2">{d.cashBalance >= 0 ? 'Healthy balance' : 'Low balance'}</div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Expenses (Today)</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{inr(d.monthExpenses)}</div>
        </div>
        <div className="bg-[#fef2f2] p-4 rounded-lg border border-[#fee2e2] shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#991b1b] uppercase tracking-wider">Low Stock Alerts</div>
              <div className="text-2xl font-bold text-[#dc2626] mt-2">{d.lowStockCount} Items</div>
            </div>
            <div className="text-2xl font-bold text-[#dc2626]">!</div>
          </div>
          <button className="text-xs text-[#991b1b] font-semibold mt-2 hover:underline">Review Inventory</button>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer Dues (Udhar)</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{inr(d.customerDues)}</div>
          <div className="text-xs text-gray-600 mt-2">From {d.customerDueCount} customers</div>
        </div>
        <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Supplier Dues</div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{inr(d.supplierDues)}</div>
          <div className="text-xs text-gray-600 mt-2">Pending supplier payments</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">Recent Sales Transactions</h3>
            <Link to="/pos" className="text-xs text-[#2563eb] hover:underline font-semibold">View All</Link>
          </div>
          {d.recent.length === 0 ? (
            <p className="text-sm text-gray-600 py-6 text-center">No sales yet</p>
          ) : (
            <div className="divide-y divide-[#e5e7eb]">
              {d.recent.map((s: any) => (
                <div key={s.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-gray-900">{s.invoice_no} <span className="text-xs text-gray-600">· {s.customer?.name ?? "Walk-in Customer"}</span></div>
                    <div className="text-xs text-gray-600 mt-0.5">{fmtDateTime(s.created_at)} · {s.payment_mode === 'upi' ? 'UPI' : s.payment_mode === 'card' ? 'Card' : s.payment_mode === 'credit' ? 'Credit' : 'Cash'}</div>
                  </div>
                  <div className="font-semibold text-gray-900 tabular-nums">{inr(s.total)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white p-5 rounded-lg border border-[#e5e7eb] shadow-sm">
          <h3 className="font-semibold text-gray-900 mb-4">Top Moving Products (Today)</h3>
          {d.topProducts.length === 0 ? (
            <p className="text-sm text-gray-600 py-6 text-center">No data yet</p>
          ) : (
            <div className="space-y-3">
              {d.topProducts.map((p, i) => (
                <div key={i} className="flex items-center gap-3 pb-3 border-b border-[#e5e7eb] last:border-0 last:pb-0">
                  <div className="w-7 h-7 rounded bg-[#2563eb]/10 text-[#2563eb] text-xs font-bold grid place-items-center">{i + 1}</div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-gray-900 truncate">{p.name}</div>
                    <div className="text-xs text-gray-600">{p.qty} Units · {inr(p.revenue)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {d.lowStock.length > 0 && (
        <div className="bg-[#fef2f2] p-5 rounded-lg border border-[#fee2e2] shadow-sm">
          <h3 className="font-semibold text-[#991b1b] mb-4 flex items-center gap-2"><AlertTriangle className="w-5 h-5" /> Critical Low Stock</h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {d.lowStock.map((p: any) => (
              <div key={p.id} className="rounded-lg border border-[#fee2e2] bg-white p-3 text-sm">
                <div className="font-semibold text-gray-900 truncate">{p.name}</div>
                <div className="text-xs text-gray-600 mt-1">Supplier: {p.name.split(' ')[0]}</div>
                <div className="inline-block mt-2 px-2 py-1 bg-[#dc2626] text-white text-xs font-bold rounded">
                  {Number(p.quantity)} {p.unit} left
                </div>
              </div>
            ))}
          </div>
          <button className="w-full mt-4 px-4 py-2.5 bg-[#f3f4f6] text-gray-700 font-semibold rounded-lg hover:bg-gray-200 transition-colors">
            Generate Purchase Order
          </button>
        </div>
      )}
    </div>
  );
}
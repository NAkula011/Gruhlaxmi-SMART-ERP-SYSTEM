import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type RangeInput = { startDate: string; endDate: string; groupBy?: "day" | "month" };
type CashInput = { mode: "set" | "add" | "subtract"; amount: number; note?: string };

export const getFinancialReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: RangeInput) => d)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    // normalize end to inclusive day's end
    end.setHours(23, 59, 59, 999);
    const endDateKey = end.toISOString().slice(0, 10);

    const [
      { data: salesInRange },
      { data: itemsInRange },
      { data: salesToDate },
      { data: saleItemsAfterDate },
      { data: expensesToDate },
      { data: customerPaymentsToDate },
      { data: supplierPaymentsToDate },
      { data: savingsEntriesToDate },
      { data: ledgerEntriesAfterDate },
      { data: supplierLedgerAfterDate },
      { data: customers },
      { data: products },
      { data: suppliers },
      { data: cashRow },
    ] = await Promise.all([
      supabase.from("sales").select("invoice_no,created_at,subtotal,gst_amount,discount,total,profit,payment_mode,paid_amount,due_amount,customer:customers(name)").gte("created_at", start.toISOString()).lte("created_at", end.toISOString()),
      supabase.from("sale_items").select("sale:sales(invoice_no,created_at),product:products(name),quantity,unit_price,gst_rate,line_total").gte("sale.created_at", start.toISOString()).lte("sale.created_at", end.toISOString()),
      supabase.from("sales").select("invoice_no,created_at,subtotal,gst_amount,discount,total,profit,payment_mode,paid_amount,due_amount,customer:customers(name)").lte("created_at", end.toISOString()),
      supabase.from("sale_items").select("product_id,quantity,sale:sales(created_at)").gt("sale.created_at", end.toISOString()),
      supabase.from("expenses").select("expense_date,category,amount,note").lte("expense_date", endDateKey),
      supabase.from("ledger_entries").select("amount,created_at,entry_type").eq("entry_type", "payment").lte("created_at", end.toISOString()),
      supabase.from("supplier_payments").select("amount,created_at,note").lte("created_at", end.toISOString()),
      supabase.from("savings_entries").select("asset_type,entry_type,amount,created_at,asset_name,note").lte("created_at", end.toISOString()),
      supabase.from("ledger_entries").select("amount,created_at,entry_type").gt("created_at", end.toISOString()),
      supabase.from("supplier_ledger_entries").select("amount,created_at,entry_type").gt("created_at", end.toISOString()),
      supabase.from("customers").select("id,name,total_due,created_at"),
      supabase.from("products").select("id,name,quantity,buy_price,sell_price,created_at"),
      supabase.from("suppliers").select("pending_amount"),
      (supabase as any).from("cash_settings").select("opening_cash").eq("user_id", userId).maybeSingle(),
    ]);

    // Build time series
    const series: Array<any> = [];
    const cur = new Date(start);
    while (cur <= end) {
      const key = data.groupBy === "month" ? `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}` : cur.toISOString().slice(0,10);
      series.push({ key, date: new Date(cur), sales: 0, profit: 0 });
      if (data.groupBy === "month") cur.setMonth(cur.getMonth() + 1); else cur.setDate(cur.getDate() + 1);
    }

    const indexByKey = new Map(series.map(s => [s.key, s]));
    for (const s of (salesInRange ?? []) as any[]) {
      const k = data.groupBy === "month" ? `${new Date(s.created_at).getFullYear()}-${String(new Date(s.created_at).getMonth() + 1).padStart(2, "0")}` : s.created_at.slice(0,10);
      const el = indexByKey.get(k);
      if (el) { el.sales += Number(s.total); el.profit += Number(s.profit); }
    }

    // Balance sheet calculations are cumulative "as at" the selected end date.
    const soldAfterByProduct = new Map<string, number>();
    for (const item of (saleItemsAfterDate ?? []) as any[]) {
      const productId = item.product_id as string | undefined;
      if (!productId) continue;
      soldAfterByProduct.set(productId, (soldAfterByProduct.get(productId) ?? 0) + Number(item.quantity || 0));
    }

    const inventoryValue = (products ?? []).reduce((acc: number, p: any) => {
      const createdAt = p.created_at ? new Date(p.created_at) : null;
      if (createdAt && createdAt > end) return acc;
      const restoredQty = Number(p.quantity || 0) + Number(soldAfterByProduct.get(p.id) ?? 0);
      return acc + Math.max(0, restoredQty) * Number(p.buy_price || 0);
    }, 0);

    const salesCashToDate = (salesToDate ?? []).reduce((acc: number, s: any) => acc + (Number(s.paid_amount) || 0), 0);
    const customerReceiptsToDate = (customerPaymentsToDate ?? []).reduce((acc: number, p: any) => acc + Number(p.amount || 0), 0);
    const cashInAdjustments = (expensesToDate ?? []).reduce((acc: number, e: any) => e.category === "Cash In" ? acc + Number(e.amount || 0) : acc, 0);
    const totalExpensesOut = (expensesToDate ?? []).reduce((acc: number, e: any) => e.category === "Cash In" ? acc : acc + Number(e.amount || 0), 0);
    const supplierPaymentsOut = (supplierPaymentsToDate ?? []).reduce((acc: number, p: any) => acc + Number(p.amount || 0), 0);

    const customerFutureDelta = (ledgerEntriesAfterDate ?? []).reduce((acc: number, entry: any) => {
      const amount = Number(entry.amount || 0);
      return acc + (entry.entry_type === "payment" ? amount : -amount);
    }, 0);
    const receivablesCurrent = (customers ?? []).reduce((acc: number, c: any) => acc + Number(c.total_due || 0), 0);
    const receivables = Math.max(0, receivablesCurrent + customerFutureDelta);

    const supplierFutureDelta = (supplierLedgerAfterDate ?? []).reduce((acc: number, entry: any) => {
      const amount = Number(entry.amount || 0);
      return acc + (entry.entry_type === "payment" ? amount : -amount);
    }, 0);
    const payablesCurrent = (suppliers ?? []).reduce((acc: number, s: any) => acc + (Number(s.pending_amount) || 0), 0);
    const payables = Math.max(0, payablesCurrent + supplierFutureDelta);

    const financialAssets = { savings: 0, rd: 0, fd: 0, investment: 0 };
    for (const entry of (savingsEntriesToDate ?? []) as any[]) {
      const key = entry.asset_type as keyof typeof financialAssets;
      if (!(key in financialAssets)) continue;
      const amount = Number(entry.amount || 0);
      financialAssets[key] += entry.entry_type === "withdraw" ? -amount : amount;
    }
    const normalizedFinancialAssets = {
      savings: Math.max(0, financialAssets.savings),
      rd: Math.max(0, financialAssets.rd),
      fd: Math.max(0, financialAssets.fd),
      investment: Math.max(0, financialAssets.investment),
    };
    const totalFinancialAssets = Object.values(normalizedFinancialAssets).reduce((acc, value) => acc + value, 0);

    const openingCash = Number(cashRow?.opening_cash || 0);
    const cashBase = openingCash + salesCashToDate + customerReceiptsToDate + cashInAdjustments - totalExpensesOut - supplierPaymentsOut;
    const cash = cashBase - totalFinancialAssets;
    const assets = {
      cash,
      receivables,
      inventory: inventoryValue,
      financialAssets: normalizedFinancialAssets,
      totalFinancialAssets,
      currentAssetsTotal: cash + receivables + inventoryValue,
    };
    const totalAssets = Number(assets.currentAssetsTotal) + Number(totalFinancialAssets);
    const liabilities = { payables };
    const totalLiabilities = Number(payables);
    const equity = totalAssets - totalLiabilities;
    const retainedEarnings = equity - openingCash;

    return {
      ok: true,
      series,
      openingCash,
      balanceSheet: {
        asOfDate: endDateKey,
        assets,
        totalAssets,
        liabilities,
        totalLiabilities,
        equity,
        equityBreakdown: {
          openingCapital: openingCash,
          retainedEarnings,
        },
      },
      raw: {
        sales: salesInRange,
        salesToDate,
        items: itemsInRange,
        expenses: expensesToDate,
        supplierPayments: supplierPaymentsToDate,
        customerPayments: customerPaymentsToDate,
        savingsEntries: savingsEntriesToDate,
        customers,
      },
    };
  });

export const updateCashBalance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: CashInput) => d)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const amt = Number(data.amount || 0);
    if (!Number.isFinite(amt) || amt < 0) return { ok: false, error: "Invalid amount" };

    const { data: row, error: getErr } = await (supabase as any).from("cash_settings").select("opening_cash").eq("user_id", userId).maybeSingle();
    if (getErr) return { ok: false, error: getErr.message };
    const current = Number(row?.opening_cash || 0);

    const next = data.mode === "set" ? amt : data.mode === "add" ? current + amt : Math.max(0, current - amt);
    const { error } = await (supabase as any).from("cash_settings").upsert({ user_id: userId, opening_cash: next, note: data.note || null }, { onConflict: "user_id" });
    if (error) return { ok: false, error: error.message };

    return { ok: true, openingCash: next };
  });

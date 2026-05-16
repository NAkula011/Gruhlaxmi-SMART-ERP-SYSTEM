import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { geminiText } from "./gemini";

export const getAiInsights = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const since = new Date(); since.setDate(since.getDate() - 30);
    const [salesRes, productsRes, expensesRes, itemsRes] = await Promise.all([
      supabase.from("sales").select("total,profit,created_at,payment_mode").gte("created_at", since.toISOString()),
      supabase.from("products").select("name,quantity,low_stock_threshold,sell_price"),
      supabase.from("expenses").select("category,amount,expense_date").gte("expense_date", since.toISOString().slice(0,10)),
      supabase.from("sale_items").select("quantity,line_total,product:products(name)").gte("id","00000000-0000-0000-0000-000000000000"),
    ]);
    const summary = {
      sales_30d: salesRes.data ?? [],
      low_stock: (productsRes.data ?? []).filter((p: any) => Number(p.quantity) <= Number(p.low_stock_threshold)).slice(0, 20),
      expenses_30d: expensesRes.data ?? [],
      top_items: (() => {
        const m = new Map<string, { name: string; qty: number; rev: number }>();
        for (const it of (itemsRes.data ?? []) as any[]) {
          const k = it.product?.name ?? "—";
          const cur = m.get(k) ?? { name: k, qty: 0, rev: 0 };
          cur.qty += Number(it.quantity); cur.rev += Number(it.line_total);
          m.set(k, cur);
        }
        return [...m.values()].sort((a,b) => b.rev - a.rev).slice(0, 10);
      })(),
    };
    try {
      const result = await geminiText({
        model: "gemini-2.5-flash",
        systemInstruction: "You are a retail analytics assistant for an Indian kirana store. Be concise and actionable. Use bullet points. Mix English with Hindi where helpful. Never invent numbers.",
        userText: `Analyse this 30-day store data and return:\n1. 3 key sales insights\n2. Top demand-forecast suggestions for the next 7 days\n3. Restock recommendations\n4. Expense observations\n\nData (JSON):\n${JSON.stringify(summary).slice(0, 12000)}`,
      });
      if (!result.ok) return { insights: result.error, summary };
      return { insights: result.text, summary };
    } catch (e: any) {
      return { insights: `AI error: ${e.message}`, summary };
    }
  });

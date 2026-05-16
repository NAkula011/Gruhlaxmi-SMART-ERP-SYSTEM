import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { geminiFunctionCall, geminiText } from "./gemini";

// Parses a natural-language Hindi/Hinglish/English instruction into a structured
// action the client can execute. Uses the AI Gateway (Gemini) with tool calling.
export const parseAssistantCommand = createServerFn({ method: "POST" })
  .inputValidator((d: {
    text: string;
    products: { id: string; name: string; unit: string; sell_price: number; quantity: number }[];
    customers: { id: string; name: string }[];
    suppliers: { id: string; name: string }[];
    sessionMemory?: any;
  }) => d)
  .handler(async ({ data }) => {
    const sys = `You are a smart kirana store assistant. Parse the user's message (Hindi, Hinglish, or English) into one structured action.

Available products (id, name, unit, sell_price, stock):
${data.products.slice(0, 200).map(p => `${p.id} | ${p.name} | ${p.unit} | ₹${p.sell_price} | stock:${p.quantity}`).join("\n")}

Available customers (id, name):
${data.customers.slice(0, 100).map(c => `${c.id} | ${c.name}`).join("\n")}

Available suppliers (id, name):
${data.suppliers.slice(0, 100).map(s => `${s.id} | ${s.name}`).join("\n")}

Session memory (current browser session only):
${JSON.stringify(data.sessionMemory ?? null)}

RULES:
- If user asks multiple operations in one sentence, return them in actions[] in correct order (2-3 steps max).
- If session memory contains a pending supplier purchase, use the current message as a follow-up and fill missing details from it.
- "delete/remove/hatao/x" → action=delete_item (only for a specific, matched record)
- "X bika/bik gaya/sold/gaya" → action=sale
- "X aaya/khareeda/purchase/stock add" → action=stock_in
- For supplier purchase/stock_in: if payment mode, buy price, or sell price are missing, ask the user a short follow-up question instead of guessing.
- For stock_in, prefer explicit buy_price and sell_price for each item when the user is buying from a supplier.
- "udhar diya/credit" → action=udhar_give (creates a credit sale)
- "udhar liya/payment received/paisa diya" → action=udhar_receive
- "kharcha/expense/bill paid" → action=expense
- "naya customer add" → action=add_customer
- "naya supplier add" → action=add_supplier
- "naya product add" → action=add_product
- "price badlo / rate update" → action=update_price
- "supplier ko payment" → action=pay_supplier
- "cash balance set/adjust" → action=update_cash_balance
- "delete this product/customer/supplier/expense" → action=delete_item
- "kitna/how much/show/check" → action=query
- Match product_name to closest product from catalog and set product_id. If no match, leave product_id empty.
- Match supplier_name/customer_name to closest name and set supplier_id/customer_id when possible.
- Default payment_mode: cash. If "udhar" mentioned → credit.
- Use catalog sell_price unless user gives a price.
- Reply in friendly Hinglish, short (1 line).
Always call execute_store_action exactly once.`;

    try {
      const result = await geminiFunctionCall({
        model: "gemini-2.5-flash",
        systemInstruction: sys,
        userText: data.text,
        functionName: "execute_store_action",
        functionDescription: "Execute a kirana store operation parsed from the user's natural language input.",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["sale", "stock_in", "udhar_give", "udhar_receive", "expense", "query", "add_customer", "add_supplier", "add_product", "update_price", "pay_supplier", "update_cash_balance", "delete_item"], description: "Type of operation" },
            actions: {
              type: "array",
              description: "Optional ordered list of multiple actions when user requests 2-3 tasks in one message.",
              items: {
                type: "object",
                properties: {
                  action: { type: "string", enum: ["sale", "stock_in", "udhar_give", "udhar_receive", "expense", "query", "add_customer", "add_supplier", "add_product", "update_price", "pay_supplier", "update_cash_balance", "delete_item"] },
                  items: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        product_id: { type: "string" },
                        product_name: { type: "string" },
                        unit: { type: "string" },
                        quantity: { type: "number" },
                        unit_price: { type: "number" },
                        buy_price: { type: "number" },
                        sell_price: { type: "number" },
                      },
                    },
                  },
                  customer_id: { type: "string" },
                  customer_name: { type: "string" },
                  supplier_id: { type: "string" },
                  supplier_name: { type: "string" },
                  target_type: { type: "string", enum: ["product", "customer", "supplier", "expense"] },
                  target_id: { type: "string" },
                  target_name: { type: "string" },
                  payment_mode: { type: "string", enum: ["cash", "upi", "card", "credit"] },
                  amount: { type: "number" },
                  category: { type: "string" },
                  note: { type: "string" },
                  reply: { type: "string" },
                },
                required: ["action"],
              },
            },
            items: {
              type: "array",
              description: "Products involved (for sale or stock_in). Match product_id from the catalog.",
              items: {
                type: "object",
                properties: {
                  product_id: { type: "string", description: "ID of matched product from catalog, empty if not found" },
                  product_name: { type: "string" },
                  unit: { type: "string", description: "pcs/kg/ltr/packet etc" },
                  quantity: { type: "number" },
                  unit_price: { type: "number", description: "Per-unit price; for sale use catalog sell_price unless user specifies" },
                  buy_price: { type: "number", description: "Optional buy price for new product" },
                  sell_price: { type: "number", description: "Optional sell price for new product/price update" },
                },
                required: ["product_name", "quantity"],
              },
            },
            customer_id: { type: "string", description: "Customer ID for udhar; empty if walk-in" },
            customer_name: { type: "string", description: "Customer name mentioned" },
            supplier_id: { type: "string", description: "Supplier ID if available" },
            supplier_name: { type: "string", description: "Supplier name mentioned" },
            target_type: { type: "string", enum: ["product", "customer", "supplier", "expense"], description: "Record type to delete when action=delete_item" },
            target_id: { type: "string", description: "Exact record ID to delete if known" },
            target_name: { type: "string", description: "Exact record name/label to delete if known" },
            payment_mode: { type: "string", enum: ["cash", "upi", "card", "credit"] },
            amount: { type: "number", description: "Amount for udhar/expense/payment" },
            cash_mode: { type: "string", enum: ["set", "add", "subtract"], description: "For update_cash_balance action" },
            category: { type: "string", description: "Expense category if expense action" },
            needs_followup: { type: "boolean", description: "Set true when user needs to answer a follow-up question before the action can execute" },
            follow_up_questions: { type: "array", items: { type: "string" }, description: "Questions to ask the user when more details are required" },
            memory: { type: "object", description: "Draft memory for pending purchase flow" },
            note: { type: "string" },
            reply: { type: "string", description: "Short friendly confirmation message in Hindi+English mix to show the user before executing" },
          },
          required: ["reply"],
        },
      });
      if (!result.ok) return { ok: false, error: result.error };
      const args = result.args;
      return { ok: true, parsed: args };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  });

// Structured business insights (replaces free-form text)
export const getStructuredInsights = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const since = new Date(); since.setDate(since.getDate() - 30);
    const [sales, products, expenses, items] = await Promise.all([
      supabase.from("sales").select("total,profit,created_at,payment_mode").gte("created_at", since.toISOString()),
      supabase.from("products").select("id,name,quantity,low_stock_threshold,sell_price,buy_price"),
      supabase.from("expenses").select("category,amount,expense_date").gte("expense_date", since.toISOString().slice(0,10)),
      supabase.from("sale_items").select("quantity,line_total,product:products(name)"),
    ]);

    const totalSales = (sales.data ?? []).reduce((s, r: any) => s + Number(r.total), 0);
    const grossProfit = (sales.data ?? []).reduce((s, r: any) => s + Number(r.profit), 0);
    const totalExp = (expenses.data ?? []).reduce((s, r: any) => s + Number(r.amount), 0);
    const netProfit = grossProfit - totalExp;
    const lowStock = (products.data ?? []).filter((p: any) => Number(p.quantity) <= Number(p.low_stock_threshold));
    const topItems = (() => {
      const m = new Map<string, { name: string; qty: number; rev: number }>();
      for (const it of (items.data ?? []) as any[]) {
        const k = it.product?.name ?? "—";
        const cur = m.get(k) ?? { name: k, qty: 0, rev: 0 };
        cur.qty += Number(it.quantity); cur.rev += Number(it.line_total); m.set(k, cur);
      }
      return [...m.values()].sort((a, b) => b.rev - a.rev).slice(0, 5);
    })();

    const summary = { totalSales, grossProfit, netProfit, totalExp, lowStockCount: lowStock.length, lowStock: lowStock.map((p: any) => ({ id: p.id, name: p.name, quantity: p.quantity, low_stock_threshold: p.low_stock_threshold })), topItems, expByCat: groupBy(expenses.data ?? [], "category", "amount") };
    try {
      const prompt = `Analyse this 30-day store data and produce structured insights. Return ONLY a JSON object with the following keys: highlights (array of strings), forecast (array of strings), restock (array of strings), expense_tips (array of strings), action_items (array of strings).\n\nData: ${JSON.stringify(summary)}`;
      const result = await geminiText({
        model: "gemini-2.5-flash",
        systemInstruction: "You are an Indian kirana store analytics expert. Return concise, actionable insights in Hinglish.",
        userText: prompt,
      });
      if (!result.ok) return { summary, sections: null, error: result.error };
      try {
        return { summary, sections: JSON.parse(result.text) };
      } catch {
        return { summary, sections: null, error: result.text };
      }
    } catch (e: any) {
      return { summary, sections: null, error: e.message };
    }
  });

function groupBy(rows: any[], key: string, sumKey: string) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r[key], (m.get(r[key]) ?? 0) + Number(r[sumKey]));
  return [...m.entries()].map(([k, v]) => ({ name: k, total: v })).sort((a, b) => b.total - a.total);
}

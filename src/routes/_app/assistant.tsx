import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { parseAssistantCommand } from "@/lib/assistant.functions";
import { Mic, MicOff, Send, Sparkles, ShoppingCart, Package, Wallet, Receipt, Search } from "lucide-react";
import { toast } from "sonner";
import { inr } from "@/lib/format";

export const Route = createFileRoute("/_app/assistant")({ component: Assistant });

type Msg = { role: "user" | "assistant"; text: string; data?: any };
type PurchaseMemory = {
  kind: "supplier_purchase";
  text: string;
  parsed: any;
  createdAt: number;
};

const PURCHASE_MEMORY_KEY = "assistant.purchase.memory";

function loadPurchaseMemory(): PurchaseMemory | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PURCHASE_MEMORY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function Assistant() {
  const qc = useQueryClient();
  const parseFn = useServerFn(parseAssistantCommand);
  const [msgs, setMsgs] = useState<Msg[]>([{
    role: "assistant",
    text: "Namaste! 🙏 Bolke ya likhke batao — main sambhal lunga.\n\nExamples:\n• \"2 kilo sugar cash me bik gaya\"\n• \"Ramesh se 20 packet maggi 2400 me aaya\"\n• \"Suresh ko 500 ka udhar diya\"\n• \"Aaj kitna bika?\"\n• \"Sugar kitna bacha?\"",
  }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [purchaseMemory, setPurchaseMemory] = useState<PurchaseMemory | null>(() => loadPurchaseMemory());
  const recRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: products = [] } = useQuery({
    queryKey: ["products-assistant"],
    queryFn: async () => (await supabase.from("products").select("id,name,unit,sell_price,buy_price,quantity,gst_rate")).data ?? [],
  });
  const { data: customers = [] } = useQuery({
    queryKey: ["customers-assistant"],
    queryFn: async () => (await supabase.from("customers").select("id,name,total_due")).data ?? [],
  });
  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers-assistant"],
    queryFn: async () => (await supabase.from("suppliers").select("id,name,pending_amount")).data ?? [],
  });
  const { data: expenses = [] } = useQuery({
    queryKey: ["expenses-assistant"],
    queryFn: async () => (await supabase.from("expenses").select("id,category,amount,note,expense_date").order("created_at", { ascending: false }).limit(200)).data ?? [],
  });

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [msgs]);
  useEffect(() => {
    try {
      if (purchaseMemory) sessionStorage.setItem(PURCHASE_MEMORY_KEY, JSON.stringify(purchaseMemory));
      else sessionStorage.removeItem(PURCHASE_MEMORY_KEY);
    } catch {}
  }, [purchaseMemory]);

  const clearPurchaseMemory = () => setPurchaseMemory(null);

  const startVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return toast.error("Voice not supported in this browser. Use Chrome.");
    const r = new SR();
    r.lang = "hi-IN";
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.continuous = true;

    let finalTranscript = "";

    const clearSilenceTimer = () => {
      try { if (recRef.current?.silenceTimer) clearTimeout(recRef.current.silenceTimer); } catch {}
      if (recRef.current) recRef.current.silenceTimer = undefined;
    };

    const scheduleSilenceStop = () => {
      clearSilenceTimer();
      recRef.current = { ...recRef.current, silenceTimer: window.setTimeout(() => {
        try { r.stop(); } catch {}
        setListening(false);
        const textToSend = finalTranscript.trim();
        if (textToSend) send(textToSend);
        finalTranscript = "";
      }, 5000) } as any;
    };

    r.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; ++i) {
        const res = e.results[i];
        const t = res[0].transcript;
        if (res.isFinal) finalTranscript = (finalTranscript + " " + t).trim(); else interim = (interim + " " + t).trim();
      }
      const display = (finalTranscript + " " + interim).trim();
      setInput(display);
      scheduleSilenceStop();
    };

    r.onerror = () => {
      clearSilenceTimer();
      setListening(false);
      toast.error("Mic error, try again");
    };

    r.onend = () => {
      clearSilenceTimer();
      setListening(false);
      const textToSend = finalTranscript.trim();
      if (textToSend) {
        send(textToSend);
        finalTranscript = "";
      }
    };

    recRef.current = { recognition: r, silenceTimer: undefined } as any;
    try { r.start(); setListening(true); scheduleSilenceStop(); } catch (e) { toast.error("Could not start microphone"); }
  };
  const stopVoice = () => {
    try { if (recRef.current?.silenceTimer) clearTimeout(recRef.current.silenceTimer); } catch {}
    try { recRef.current?.recognition ? recRef.current.recognition.stop() : recRef.current?.stop(); } catch {}
    setListening(false);
  };

  const send = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    setInput(""); setBusy(true);
    setMsgs((m) => [...m, { role: "user", text }]);

    try {
      const res = await parseFn({ data: {
        text,
        products: products.map((p: any) => ({ id: p.id, name: p.name, unit: p.unit, sell_price: Number(p.sell_price), quantity: Number(p.quantity) })),
        customers: customers.map((c: any) => ({ id: c.id, name: c.name })),
        suppliers: suppliers.map((s: any) => ({ id: s.id, name: s.name })),
        sessionMemory: purchaseMemory,
      }});
      if (!res.ok) {
        setMsgs((m) => [...m, { role: "assistant", text: `❌ ${res.error}` }]);
      } else {
        const parsed: any = res.parsed;
        if (parsed?.needs_followup) {
          const followUp = Array.isArray(parsed.follow_up_questions) && parsed.follow_up_questions.length
            ? parsed.follow_up_questions.join("\n")
            : "Supplier purchase ke liye payment mode, buy price aur sell price batao.";
          const memory: PurchaseMemory = {
            kind: "supplier_purchase",
            text,
            parsed,
            createdAt: Date.now(),
          };
          setPurchaseMemory(memory);
          setMsgs((m) => [...m, { role: "assistant", text: `🧾 Supplier purchase ke liye mujhe ye chahiye:\n${followUp}\n\nAap next message me details de do, main last draft yaad rakhunga.` }]);
          return;
        }

        const steps = Array.isArray(parsed?.actions) && parsed.actions.length ? parsed.actions : [parsed];

        const invalidate = new Set<string>();
        const outputs: string[] = [];
        let lastData: any = null;

        for (const step of steps) {
          const result = await executeAction(step, products, customers, suppliers, expenses);
          outputs.push(result.message);
          if (result.data) lastData = result.data;
          (result.invalidate ?? []).forEach((k) => invalidate.add(k));
        }

        if (purchaseMemory && (parsed?.action === "stock_in" || steps.some((step: any) => step?.action === "stock_in"))) {
          clearPurchaseMemory();
        }

        setMsgs((m) => [...m, { role: "assistant", text: outputs.join("\n\n"), data: lastData }]);
        invalidate.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      }
    } catch (e: any) {
      setMsgs((m) => [...m, { role: "assistant", text: `❌ ${e.message}` }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6 pb-8 max-w-4xl mx-auto">
      <section className="bg-white p-5 lg:p-6 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div>
          <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Automation</p>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight mt-1">Gruhlaxmi AI Assistant</h1>
          <p className="text-sm text-gray-600 mt-2">Voice or text to perform sales, stock, customer actions instantly</p>
        </div>
      </section>

      <div className="bg-white flex flex-col h-[calc(100vh-15rem)] rounded-lg border border-[#e5e7eb] shadow-sm overflow-hidden">
        <div ref={scrollRef} className="flex-1 overflow-y-auto space-y-4 p-4">
          {msgs.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] ${m.role === "user" ? "bg-[#1f2937] text-white rounded-2xl rounded-tr-sm px-4 py-2.5 shadow-sm" : "bg-[#f9fafb] text-gray-900 rounded-2xl rounded-tl-sm px-4 py-2.5 border border-[#e5e7eb]"}`}>
                {m.role === "assistant" && (
                  <div className="flex items-center gap-2 mb-1 text-xs text-gray-600">
                    <Sparkles className="w-3.5 h-3.5 text-[#2563eb]" /> Assistant
                  </div>
                )}
                <div className="whitespace-pre-wrap text-sm leading-relaxed">{m.text}</div>
                {m.data?.summary && <SummaryCard data={m.data.summary} />}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex items-center gap-2 text-sm text-gray-600"><Sparkles className="w-4 h-4 animate-pulse text-[#2563eb]" /> Processing...</div>
          )}
        </div>

        <div className="border-t border-[#e5e7eb] bg-white p-4 space-y-3">
          <div className="flex items-center gap-2">
            <button
              onClick={listening ? stopVoice : startVoice}
              className={`w-11 h-11 rounded-full grid place-items-center shrink-0 font-bold text-white transition-all ${listening ? "bg-[#ef4444] animate-pulse" : "bg-[#2563eb] hover:bg-blue-700"}`}
              title="Voice input"
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              placeholder='Type or speak: "2 sugar cash me bika"'
              className="flex-1 px-4 py-2.5 rounded-full border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-[#2563eb]"
              disabled={busy}
            />
            <button onClick={() => send()} disabled={busy || !input.trim()} className="w-11 h-11 rounded-full grid place-items-center bg-[#2563eb] text-white disabled:opacity-50 shrink-0 font-bold hover:bg-blue-700">
              <Send className="w-5 h-5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {["Aaj kitna bika?", "Low stock dikha", "Total udhar", "Naya customer Raju", "Maggi rate 18 karo"].map((q) => (
              <button key={q} onClick={() => send(q)} className="text-xs px-3 py-1.5 rounded-full bg-[#f3f4f6] text-gray-700 font-medium border border-[#d1d5db] hover:bg-[#e5e7eb] transition-colors">{q}</button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ data }: { data: any }) {
  return (
    <div className="mt-2 rounded-lg border bg-card p-3 text-sm">
      {Object.entries(data).map(([k, v]) => (
        <div key={k} className="flex justify-between py-0.5">
          <span className="text-muted-foreground">{k}</span>
          <span className="font-medium tabular-nums">{typeof v === "number" ? inr(v) : String(v)}</span>
        </div>
      ))}
    </div>
  );
}

// ---- Action executor ----
async function executeAction(p: any, products: any[], customers: any[], suppliers: any[], expenses: any[]): Promise<{ message: string; data?: any; invalidate?: string[] }> {
  const action = p.action;
  const prefix = p.reply ? `${p.reply}\n\n` : "";

  if (action === "sale" || action === "udhar_give") {
    if (!p.items?.length) return { message: "❌ Koi product samajh nahi aaya. Naam saaf bolo." };
    const isUdhar = action === "udhar_give" || p.payment_mode === "credit";
    const matched = p.items.map((it: any) => {
      const prod = products.find((pr: any) => pr.id === it.product_id) ?? products.find((pr: any) => pr.name.toLowerCase().includes((it.product_name || "").toLowerCase()));
      return prod ? { ...it, product_id: prod.id, name: prod.name, unit: prod.unit, buy_price: Number(prod.buy_price), gst_rate: Number(prod.gst_rate), unit_price: Number(it.unit_price ?? prod.sell_price) } : null;
    }).filter(Boolean);
    if (!matched.length) return { message: "❌ Product catalog me nahi mila. Pehle add karo." };

    const subtotal = matched.reduce((s: number, i: any) => s + i.quantity * i.unit_price, 0);
    const gst = matched.reduce((s: number, i: any) => s + i.quantity * i.unit_price * (i.gst_rate / 100), 0);
    const profit = matched.reduce((s: number, i: any) => s + (i.unit_price - i.buy_price) * i.quantity, 0);
    const total = subtotal + gst;

    let customer_id: string | null = null;
    if (isUdhar) {
      customer_id = p.customer_id || customers.find((c: any) => c.name.toLowerCase() === (p.customer_name || "").toLowerCase())?.id || null;
      if (!customer_id && p.customer_name) {
        const { data: nc } = await supabase.from("customers").insert({ name: p.customer_name }).select().single();
        customer_id = nc?.id ?? null;
      }
      if (!customer_id) return { message: "❌ Udhar ke liye customer ka naam batao." };
    }

    const last = await supabase.from("sales").select("invoice_no").order("created_at", { ascending: false }).limit(1).maybeSingle();
    const n = last.data?.invoice_no?.replace(/\D/g, "");
    const invoice_no = `INV-${n ? Number(n) + 1 : 1001}`;

    const paid = isUdhar ? 0 : total;
    const { data: sale, error } = await supabase.from("sales").insert({
      invoice_no, customer_id, subtotal, gst_amount: gst, discount: 0, total, profit,
      payment_mode: isUdhar ? "credit" : (p.payment_mode || "cash"), paid_amount: paid, due_amount: total - paid,
    }).select().single();
    if (error) return { message: `❌ ${error.message}` };
    await supabase.from("sale_items").insert(matched.map((i: any) => ({
      sale_id: sale.id, product_id: i.product_id, quantity: i.quantity, unit_price: i.unit_price,
      buy_price: i.buy_price, gst_rate: i.gst_rate, line_total: i.quantity * i.unit_price * (1 + i.gst_rate / 100),
    })));

    return {
      message: `${prefix}✅ Sale done: ${invoice_no}`,
      data: { summary: { "Items": matched.length, "Total": total, "Profit": profit, ...(isUdhar ? { "Udhar": total } : { "Paid": total }) } },
      invalidate: ["dashboard", "products", "customers", "products-pos", "products-assistant", "customers-assistant"],
    };
  }

  if (action === "stock_in") {
    if (!p.items?.length) return { message: "❌ Stock items nahi mile." };
    let added = 0;
    for (const it of p.items) {
      const prod = products.find((pr: any) => pr.id === it.product_id) ?? products.find((pr: any) => pr.name.toLowerCase().includes((it.product_name || "").toLowerCase()));
      if (prod) {
        const nextQuantity = Number(prod.quantity) + Number(it.quantity);
        const patch: any = { quantity: nextQuantity };
        const nextBuy = Number(it.buy_price ?? it.unit_price ?? prod.buy_price ?? 0);
        const nextSell = Number(it.sell_price ?? prod.sell_price ?? 0);
        if (Number.isFinite(nextBuy) && nextBuy > 0) patch.buy_price = nextBuy;
        if (Number.isFinite(nextSell) && nextSell > 0) patch.sell_price = nextSell;
        await supabase.from("products").update(patch).eq("id", prod.id);
        added++;
      } else {
        // create new product with reasonable defaults
        const buyPrice = Number(it.buy_price ?? it.unit_price ?? 0);
        const sellPrice = Number(it.sell_price ?? (buyPrice > 0 ? buyPrice * 1.2 : 0));
        await supabase.from("products").insert({ name: it.product_name, quantity: it.quantity, buy_price: buyPrice, sell_price: sellPrice });
        added++;
      }
    }
    const buyAmount = Number(p.amount || 0);
    const purchaseNote = p.note || `Stock purchase${p.supplier_name ? ` from ${p.supplier_name}` : ""}`;
    if (buyAmount > 0) {
      if (p.payment_mode === "credit") {
        const supplierName = (p.supplier_name || p.customer_name || "").trim();
        let supplier = suppliers.find((s: any) => s.id === p.supplier_id) ?? suppliers.find((s: any) => s.name.toLowerCase() === supplierName.toLowerCase()) ?? suppliers.find((s: any) => s.name.toLowerCase().includes(supplierName.toLowerCase()));
        if (!supplier && supplierName) {
          const { data: created, error } = await supabase.from("suppliers").insert({ name: supplierName, pending_amount: buyAmount }).select().single();
          if (error) return { message: `❌ ${error.message}` };
          supplier = created;
        } else if (supplier) {
          const nextPending = Number(supplier.pending_amount || 0) + buyAmount;
          const { error } = await supabase.from("suppliers").update({ pending_amount: nextPending }).eq("id", supplier.id);
          if (error) return { message: `❌ ${error.message}` };
        }
        if (supplier) {
          await supabase.from("supplier_ledger_entries").insert({
            supplier_id: supplier.id,
            entry_type: "credit",
            amount: buyAmount,
            note: purchaseNote,
          });
        }
      } else {
        await supabase.from("expenses").insert({ category: "Stock Purchase", amount: buyAmount, note: purchaseNote });
      }
    }
    return { message: `${prefix}✅ ${added} item(s) ka stock update`, invalidate: ["dashboard", "products", "products-pos", "products-assistant", "expenses", "suppliers", "suppliers-assistant"] };
  }

  if (action === "add_customer") {
    const name = (p.customer_name || p.note || "").trim();
    if (!name) return { message: "❌ Customer ka naam batao." };
    const existing = customers.find((c: any) => c.name.toLowerCase() === name.toLowerCase());
    if (existing) return { message: `${prefix}ℹ️ Customer already exists: ${existing.name}` };
    const { data, error } = await supabase.from("customers").insert({ name }).select().single();
    if (error) return { message: `❌ ${error.message}` };
    return { message: `${prefix}✅ New customer add: ${data?.name ?? name}`, invalidate: ["customers", "customers-assistant", "dashboard"] };
  }

  if (action === "add_supplier") {
    const name = (p.supplier_name || p.note || "").trim();
    if (!name) return { message: "❌ Supplier ka naam batao." };
    const existing = suppliers.find((s: any) => s.name.toLowerCase() === name.toLowerCase());
    if (existing) return { message: `${prefix}ℹ️ Supplier already exists: ${existing.name}` };
    const { data, error } = await supabase.from("suppliers").insert({ name }).select().single();
    if (error) return { message: `❌ ${error.message}` };
    return { message: `${prefix}✅ New supplier add: ${data?.name ?? name}`, invalidate: ["suppliers", "suppliers-assistant", "dashboard"] };
  }

  if (action === "add_product") {
    const it = p.items?.[0];
    const name = (it?.product_name || p.note || "").trim();
    if (!name) return { message: "❌ Product ka naam batao." };
    const exists = products.find((pr: any) => pr.name.toLowerCase() === name.toLowerCase());
    if (exists) return { message: `${prefix}ℹ️ Product already exists: ${exists.name}` };
    const buy = Number(it?.buy_price ?? it?.unit_price ?? 0);
    const sell = Number(it?.sell_price ?? (buy > 0 ? buy * 1.2 : 0));
    const qty = Number(it?.quantity ?? 0);
    const unit = it?.unit || "pcs";
    const { data, error } = await supabase.from("products").insert({
      name,
      unit,
      quantity: qty,
      buy_price: buy,
      sell_price: sell,
    }).select().single();
    if (error) return { message: `❌ ${error.message}` };
    return {
      message: `${prefix}✅ New product add: ${data?.name ?? name}`,
      data: { summary: { "Opening Qty": qty, "Buy": buy, "Sell": sell } },
      invalidate: ["products", "products-pos", "products-assistant", "dashboard"],
    };
  }

  if (action === "update_price") {
    const it = p.items?.[0];
    const prod = products.find((pr: any) => pr.id === it?.product_id) ?? products.find((pr: any) => pr.name.toLowerCase().includes((it?.product_name || "").toLowerCase()));
    if (!prod) return { message: "❌ Product nahi mila price update ke liye." };
    const nextSell = Number(it?.sell_price ?? it?.unit_price ?? 0);
    const nextBuy = it?.buy_price != null ? Number(it.buy_price) : undefined;
    if (!nextSell && nextBuy == null) return { message: "❌ Naya rate batao." };
    const patch: any = {};
    if (nextSell > 0) patch.sell_price = nextSell;
    if (nextBuy != null && !Number.isNaN(nextBuy)) patch.buy_price = nextBuy;
    const { error } = await supabase.from("products").update(patch).eq("id", prod.id);
    if (error) return { message: `❌ ${error.message}` };
    return {
      message: `${prefix}✅ ${prod.name} ka price update ho gaya`,
      data: { summary: { "Sell Price": patch.sell_price ?? "unchanged", "Buy Price": patch.buy_price ?? "unchanged" } },
      invalidate: ["products", "products-pos", "products-assistant", "dashboard"],
    };
  }

  if (action === "pay_supplier") {
    const amt = Number(p.amount || 0);
    if (amt <= 0) return { message: "❌ Supplier payment amount batao." };
    let sup = suppliers.find((s: any) => s.id === p.supplier_id) ?? suppliers.find((s: any) => s.name.toLowerCase() === (p.supplier_name || "").toLowerCase());
    if (!sup && p.supplier_name) {
      const { data } = await supabase.from("suppliers").select("id,name,pending_amount").ilike("name", p.supplier_name).limit(1).maybeSingle();
      sup = data ?? null;
    }
    if (!sup) return { message: "❌ Supplier nahi mila." };
    const { error: e1 } = await supabase.from("supplier_payments").insert({ supplier_id: sup.id, amount: amt, note: p.note || "Supplier payment" });
    if (e1) return { message: `❌ ${e1.message}` };
    const nextPending = Math.max(0, Number(sup.pending_amount || 0) - amt);
    const { error: e2 } = await supabase.from("suppliers").update({ pending_amount: nextPending }).eq("id", sup.id);
    if (e2) return { message: `❌ ${e2.message}` };
    return {
      message: `${prefix}✅ ${sup.name} ko ${inr(amt)} payment add`,
      data: { summary: { "Paid": amt, "Pending": nextPending } },
      invalidate: ["suppliers", "suppliers-assistant", "dashboard"],
    };
  }

  if (action === "udhar_receive") {
    let cust = customers.find((c: any) => c.id === p.customer_id) ?? customers.find((c: any) => c.name.toLowerCase() === (p.customer_name || "").toLowerCase());
    if (!cust && p.customer_name) {
      const { data } = await supabase.from("customers").select("id,name,total_due").ilike("name", p.customer_name).limit(1).maybeSingle();
      cust = data ?? null;
    }
    if (!cust) return { message: "❌ Customer nahi mila." };
    const amt = Number(p.amount || 0); if (amt <= 0) return { message: "❌ Amount batao." };
    await supabase.from("ledger_entries").insert({ customer_id: cust.id, entry_type: "payment", amount: amt, note: p.note || "Payment received" });
    await supabase.from("customers").update({ total_due: Math.max(0, Number(cust.total_due) - amt) }).eq("id", cust.id);
    return { message: `${prefix}✅ ${cust.name} se ${inr(amt)} mila`, invalidate: ["dashboard", "customers", "customers-assistant"] };
  }

  if (action === "update_cash_balance") {
    const mode = p.cash_mode || "set";
    const amt = Number(p.amount || 0);
    if (!Number.isFinite(amt) || amt < 0) return { message: "❌ Cash amount invalid hai." };

    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id;
    if (!userId) return { message: "❌ User session missing." };

    const { data: row } = await (supabase as any).from("cash_settings").select("opening_cash").eq("user_id", userId).maybeSingle();
    const current = Number(row?.opening_cash || 0);
    const next = mode === "set" ? amt : mode === "add" ? current + amt : Math.max(0, current - amt);
    const { error } = await (supabase as any).from("cash_settings").upsert({ user_id: userId, opening_cash: next, note: p.note || "Assistant cash update" }, { onConflict: "user_id" });
    if (error) return { message: `❌ ${error.message}` };
    return {
      message: `${prefix}✅ Cash balance update ho gaya`,
      data: { summary: { "Cash Balance": next } },
      invalidate: ["dashboard", "report-chart"],
    };
  }

  if (action === "delete_item") {
    const targetType = String(p.target_type || "").toLowerCase();
    const targetName = String(p.target_name || p.note || p.category || "").trim();
    const targetId = String(p.target_id || p.product_id || p.customer_id || p.supplier_id || "").trim();

    if (!targetType) return { message: "❌ Kya delete karna hai? product, customer, supplier ya expense batao." };

    let table: "products" | "customers" | "suppliers" | "expenses" | null = null;
    let label = targetName || targetId || "item";
    let rowId = targetId || "";

    if (targetType === "product") {
      const match = products.find((pr: any) => pr.id === targetId) ?? products.find((pr: any) => pr.name.toLowerCase() === targetName.toLowerCase()) ?? products.find((pr: any) => pr.name.toLowerCase().includes(targetName.toLowerCase()));
      if (!match) return { message: "❌ Product nahi mila delete ke liye." };
      table = "products";
      label = match.name;
      rowId = match.id;
    } else if (targetType === "customer") {
      const match = customers.find((c: any) => c.id === targetId) ?? customers.find((c: any) => c.name.toLowerCase() === targetName.toLowerCase()) ?? customers.find((c: any) => c.name.toLowerCase().includes(targetName.toLowerCase()));
      if (!match) return { message: "❌ Customer nahi mila delete ke liye." };
      table = "customers";
      label = match.name;
      rowId = match.id;
    } else if (targetType === "supplier") {
      const match = suppliers.find((s: any) => s.id === targetId) ?? suppliers.find((s: any) => s.name.toLowerCase() === targetName.toLowerCase()) ?? suppliers.find((s: any) => s.name.toLowerCase().includes(targetName.toLowerCase()));
      if (!match) return { message: "❌ Supplier nahi mila delete ke liye." };
      table = "suppliers";
      label = match.name;
      rowId = match.id;
    } else if (targetType === "expense") {
      const match = expenses.find((e: any) => e.id === targetId) ?? expenses.find((e: any) => `${e.category ?? ""} ${e.note ?? ""}`.toLowerCase().includes(targetName.toLowerCase())) ?? expenses.find((e: any) => String(e.amount) === targetName);
      if (!match) return { message: "❌ Expense nahi mili delete ke liye." };
      table = "expenses";
      label = `${match.category ?? "Expense"} ${match.note ? `(${match.note})` : ""}`.trim();
      rowId = match.id;
    } else {
      return { message: "❌ Sirf product, customer, supplier ya expense delete kar sakta hoon." };
    }

    if (!rowId) return { message: "❌ Specific record identify nahi hua." };
    const ok = window.confirm(`Delete ${targetType}: ${label}?`);
    if (!ok) return { message: "ℹ️ Delete cancel kar diya." };
    const { error } = await supabase.from(table).delete().eq("id", rowId);
    if (error) return { message: `❌ ${error.message}` };

    const invalidate: string[] = [table];
    if (table === "products") invalidate.push("products-pos", "products-assistant", "dashboard");
    if (table === "customers") invalidate.push("customers-assistant", "dashboard");
    if (table === "suppliers") invalidate.push("suppliers-assistant", "dashboard");
    if (table === "expenses") invalidate.push("expenses", "dashboard");
    return { message: `${prefix}✅ ${label} delete ho gaya`, invalidate };
  }

  if (action === "expense") {
    const amt = Number(p.amount || 0); if (amt <= 0) return { message: "❌ Amount batao." };
    await supabase.from("expenses").insert({ category: p.category || "Misc", amount: amt, note: p.note || null });
    return { message: `${prefix}✅ ${inr(amt)} ka kharcha add`, invalidate: ["dashboard", "expenses"] };
  }

  if (action === "query") {
    const since = new Date(); since.setHours(0,0,0,0);
    const [{ data: today }, { data: dues }, { data: prodAll }] = await Promise.all([
      supabase.from("sales").select("total,profit").gte("created_at", since.toISOString()),
      supabase.from("customers").select("total_due").gt("total_due", 0),
      supabase.from("products").select("name,quantity,unit,low_stock_threshold"),
    ]);
    const todaySales = (today ?? []).reduce((s, r: any) => s + Number(r.total), 0);
    const todayProfit = (today ?? []).reduce((s, r: any) => s + Number(r.profit), 0);
    const totalDue = (dues ?? []).reduce((s, r: any) => s + Number(r.total_due), 0);
    const low = (prodAll ?? []).filter((p: any) => Number(p.quantity) <= Number(p.low_stock_threshold));
    return {
      message: `${prefix}📊 Aaj ka snapshot:`,
      data: { summary: { "Aaj ki bikri": todaySales, "Aaj ka profit": todayProfit, "Total Udhar": totalDue, "Low stock items": low.length } },
    };
  }

  return { message: `${prefix}Samajh nahi aaya. Phir se try karo.` };
}

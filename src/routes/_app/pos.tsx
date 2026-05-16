import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Search, Plus, Minus, Trash2, Printer, ShoppingCart, Download } from "lucide-react";
import { inr } from "@/lib/format";
import { toast } from "sonner";
import { generateInvoicePDF } from "@/lib/export";

export const Route = createFileRoute("/_app/pos")({ component: POS });

type CartItem = {
  product_id: string; name: string; unit: string;
  quantity: number; unit_price: number; buy_price: number; gst_rate: number; stock: number;
};

function POS() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [paymentMode, setPaymentMode] = useState<"cash"|"upi"|"card"|"credit">("cash");
  const [paid, setPaid] = useState<number | "">("");
  const [customerId, setCustomerId] = useState<string>("");
  const [lastSale, setLastSale] = useState<any | null>(null);

  const { data: products = [] } = useQuery({
    queryKey: ["products-pos"],
    queryFn: async () => (await supabase.from("products").select("id,name,unit,quantity,buy_price,sell_price,gst_rate,barcode,sku").order("name")).data ?? [],
  });
  const { data: customers = [] } = useQuery({
    queryKey: ["customers-min"],
    queryFn: async () => (await supabase.from("customers").select("id,name,phone").order("name")).data ?? [],
  });

  const filtered = useMemo(() => products.filter((p: any) =>
    !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.barcode ?? "").includes(q) || (p.sku ?? "").toLowerCase().includes(q.toLowerCase())
  ).slice(0, 30), [products, q]);

  const addToCart = (p: any) => {
    setCart((c) => {
      const ex = c.find((i) => i.product_id === p.id);
      if (ex) return c.map((i) => i.product_id === p.id ? { ...i, quantity: i.quantity + 1 } : i);
      return [...c, { product_id: p.id, name: p.name, unit: p.unit, quantity: 1, unit_price: Number(p.sell_price), buy_price: Number(p.buy_price), gst_rate: Number(p.gst_rate), stock: Number(p.quantity) }];
    });
  };
  const updateQty = (id: string, delta: number) => setCart((c) => c.map((i) => i.product_id === id ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i).filter((i) => i.quantity > 0));
  const setQty = (id: string, qty: number) => setCart((c) => c.map((i) => i.product_id === id ? { ...i, quantity: Math.max(0, qty) } : i));
  const remove = (id: string) => setCart((c) => c.filter((i) => i.product_id !== id));

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, i) => s + i.quantity * i.unit_price, 0);
    const gst = cart.reduce((s, i) => s + (i.quantity * i.unit_price) * (i.gst_rate / 100), 0);
    const profit = cart.reduce((s, i) => s + (i.unit_price - i.buy_price) * i.quantity, 0);
    const total = Math.max(0, subtotal + gst - Number(discount || 0));
    return { subtotal, gst, profit, total };
  }, [cart, discount]);

  const checkout = async () => {
    if (cart.length === 0) return toast.error("Cart is empty");
    if (paymentMode === "credit" && !customerId) return toast.error("Select a customer for credit sale");
    const paidAmount = paymentMode === "credit" ? Number(paid || 0) : Number(paid || totals.total);
    const due = Math.max(0, totals.total - paidAmount);

    // Get next invoice number
    const { data: seq } = await supabase.rpc("nextval" as any, { sequence: "invoice_seq" }).maybeSingle?.() ?? { data: null };
    let invoiceNo = "";
    try {
      const r = await supabase.from("sales").select("invoice_no").order("created_at", { ascending: false }).limit(1).maybeSingle();
      const last = r.data?.invoice_no?.replace(/\D/g, "");
      const n = last ? Number(last) + 1 : 1001;
      invoiceNo = `INV-${n}`;
    } catch { invoiceNo = `INV-${Date.now()}`; }

    const { data: sale, error } = await supabase.from("sales").insert({
      invoice_no: invoiceNo, customer_id: customerId || null,
      subtotal: totals.subtotal, discount: Number(discount || 0), gst_amount: totals.gst,
      total: totals.total, profit: totals.profit,
      payment_mode: paymentMode, paid_amount: paidAmount, due_amount: due,
    }).select().single();
    if (error) return toast.error(error.message);

    const items = cart.map((i) => ({
      sale_id: sale.id, product_id: i.product_id, quantity: i.quantity,
      unit_price: i.unit_price, buy_price: i.buy_price, gst_rate: i.gst_rate,
      line_total: i.quantity * i.unit_price * (1 + i.gst_rate / 100),
    }));
    const { error: e2 } = await supabase.from("sale_items").insert(items);
    if (e2) return toast.error(e2.message);

    toast.success(`Sale ${invoiceNo} saved`);
    setLastSale({ sale, items: cart, customer: customers.find((c: any) => c.id === customerId) });
    setCart([]); setDiscount(0); setPaid(""); setCustomerId(""); setPaymentMode("cash");
    qc.invalidateQueries({ queryKey: ["products-pos"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <p className="panel-title">Sales</p>
        <h2 className="text-lg font-semibold">Point of Sale</h2>
        <p className="text-sm text-muted-foreground mt-1">Fast billing experience with discounts, payment modes and instant invoice output.</p>
      </div>

      <div className="grid lg:grid-cols-[1fr_420px] gap-4 h-[calc(100vh-15rem)]">
      <div className="bg-white flex flex-col overflow-hidden rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="p-4 border-b border-[#e5e7eb]">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product or scan barcode…"
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
          </div>
        </div>
        <div className="flex-1 overflow-auto p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 gap-2 content-start">
          {filtered.map((p: any) => (
            <button key={p.id} onClick={() => addToCart(p)} disabled={Number(p.quantity) <= 0}
              className="text-left p-3 rounded-lg border border-[#e5e7eb] hover:border-[#2563eb] hover:bg-[#eff6ff] disabled:opacity-50 disabled:cursor-not-allowed transition-colors bg-white">
              <div className="font-medium text-sm truncate text-gray-900">{p.name}</div>
              <div className="text-xs text-gray-600 mt-0.5">Stock: {Number(p.quantity)} {p.unit}</div>
              <div className="font-semibold text-sm mt-1 text-[#2563eb]">₹{p.sell_price.toLocaleString('en-IN')}</div>
            </button>
          ))}
          {filtered.length === 0 && <div className="col-span-full text-center text-gray-600 py-12 text-sm">No products found</div>}
        </div>
      </div>

      <div className="bg-white flex flex-col overflow-hidden rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="p-4 border-b border-[#e5e7eb] flex items-center justify-between">
          <div className="font-semibold flex items-center gap-2 text-gray-900"><ShoppingCart className="w-4 h-4" /> Current Sale ({cart.length})</div>
          {cart.length > 0 && <button onClick={() => setCart([])} className="text-xs text-[#dc2626] hover:underline font-semibold">Clear</button>}
        </div>
        <div className="flex-1 overflow-auto">
          {cart.length === 0 ? <div className="p-8 text-center text-sm text-gray-600">Add items to start a sale</div> :
            <div className="divide-y divide-[#e5e7eb]">
              {cart.map((i) => (
                <div key={i.product_id} className="p-3 border-b border-[#e5e7eb]">
                  <div className="flex justify-between gap-2">
                    <div className="text-sm font-medium truncate text-gray-900">{i.name}</div>
                    <button onClick={() => remove(i.product_id)} className="text-gray-600 hover:text-[#dc2626] transition-colors"><Trash2 className="w-4 h-4" /></button>
                  </div>
                  <div className="flex items-center justify-between mt-2">
                    <div className="flex items-center gap-1">
                      <button onClick={() => updateQty(i.product_id, -1)} className="w-7 h-7 rounded border border-[#d1d5db] grid place-items-center hover:bg-[#f3f4f6]"><Minus className="w-3 h-3" /></button>
                      <input type="number" value={i.quantity} onChange={(e) => setQty(i.product_id, Number(e.target.value))} className="w-14 text-center text-sm py-1 rounded border border-[#d1d5db] bg-white" />
                      <button onClick={() => updateQty(i.product_id, +1)} className="w-7 h-7 rounded border border-[#d1d5db] grid place-items-center hover:bg-[#f3f4f6]"><Plus className="w-3 h-3" /></button>
                      <span className="text-xs text-gray-600 ml-1">{i.unit}</span>
                    </div>
                    <div className="text-sm tabular-nums font-semibold text-gray-900">₹{(i.quantity * i.unit_price).toLocaleString('en-IN')}</div>
                  </div>
                </div>
              ))}
            </div>
          }
        </div>
        <div className="border-t border-[#e5e7eb] p-4 space-y-3 bg-[#f9fafb]">
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900">
            <option value="">Walk-in customer</option>
            {customers.map((c: any) => <option key={c.id} value={c.id}>{c.name} {c.phone && `· ${c.phone}`}</option>)}
          </select>
          <div className="space-y-2 text-sm">
            <Row label="Subtotal" v={`₹${totals.subtotal.toLocaleString('en-IN')}`} />
            <Row label="GST" v={`₹${totals.gst.toLocaleString('en-IN')}`} />
            <div className="flex items-center justify-between">
              <span className="text-gray-700">Discount ₹</span>
              <input type="number" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className="w-24 text-right py-1 rounded border border-[#d1d5db] bg-white text-sm px-2" />
            </div>
            <Row label="Grand Total" v={<span className="text-lg font-bold text-[#2563eb]">₹{totals.total.toLocaleString('en-IN')}</span>} bold />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(["cash","upi","card","credit"] as const).map((m) => (
              <button key={m} onClick={() => setPaymentMode(m)} className={`py-2 text-xs font-semibold rounded uppercase transition-colors ${paymentMode === m ? "bg-[#2563eb] text-white" : "border border-[#d1d5db] bg-white text-gray-700 hover:bg-[#f3f4f6]"}`}>{m}</button>
            ))}
          </div>
          {paymentMode === "credit" && (
            <input type="number" value={paid} onChange={(e) => setPaid(e.target.value === "" ? "" : Number(e.target.value))} placeholder="Paid now (rest goes to udhar)" className="w-full px-4 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500" />
          )}
          <button onClick={checkout} disabled={cart.length === 0} className="w-full py-3 rounded-lg bg-[#2563eb] text-white font-bold disabled:opacity-50 hover:bg-blue-700 transition-colors">
            Complete Sale: ₹{totals.total.toLocaleString('en-IN')}
          </button>
        </div>
      </div>
      </div>

      {lastSale && <InvoiceModal sale={lastSale.sale} items={lastSale.items} customer={lastSale.customer} onClose={() => setLastSale(null)} />}
    </div>
  );
}

const inputCls = "input-professional";
function Row({ label, v, bold }: any) { return (<div className={`flex justify-between ${bold ? "font-semibold" : ""}`}><span>{label}</span><span className="tabular-nums">{v}</span></div>); }

function InvoiceModal({ sale, items, customer, onClose }: any) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center p-4 print:bg-white print:p-0">
      <div className="section-card w-full max-w-md p-6 print:shadow-none print:max-w-full">
        <div className="text-center mb-4">
          <div className="font-bold text-lg">Gruhlaxmi Gruhudyog</div>
          <div className="text-xs text-muted-foreground">Built by Nebula In</div>
        </div>
        <div className="text-sm space-y-1">
          <div className="flex justify-between"><span>Invoice</span><span className="font-mono">{sale.invoice_no}</span></div>
          <div className="flex justify-between"><span>Date</span><span>{new Date(sale.created_at).toLocaleString("en-IN")}</span></div>
          <div className="flex justify-between"><span>Customer</span><span>{customer?.name ?? "Walk-in"}</span></div>
          <div className="flex justify-between"><span>Payment</span><span className="uppercase">{sale.payment_mode}</span></div>
        </div>
        <table className="w-full text-sm mt-4 border-t">
          <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-2">Item</th><th className="text-right">Qty</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {items.map((i: CartItem) => (
              <tr key={i.product_id} className="border-t"><td className="py-1.5">{i.name}</td><td className="text-right">{i.quantity}</td><td className="text-right tabular-nums">{inr(i.quantity * i.unit_price)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="border-t mt-3 pt-3 space-y-1 text-sm">
          <Row label="Subtotal" v={inr(sale.subtotal)} />
          <Row label="GST" v={inr(sale.gst_amount)} />
          <Row label="Discount" v={`- ${inr(sale.discount)}`} />
          <Row label="Total" v={<b>{inr(sale.total)}</b>} />
          <Row label="Paid" v={inr(sale.paid_amount)} />
          {Number(sale.due_amount) > 0 && <Row label="Due" v={<span className="text-destructive font-semibold">{inr(sale.due_amount)}</span>} />}
        </div>
        <div className="text-center text-xs text-muted-foreground mt-4">Thank you · धन्यवाद</div>
        <div className="mt-4 flex gap-2 print:hidden">
          <button onClick={onClose} className="flex-1 py-2 rounded-lg border text-sm">Close</button>
          <button onClick={() => window.print()} className="flex-1 py-2 rounded-lg border text-sm flex items-center justify-center gap-2"><Printer className="w-4 h-4" /> Print</button>
          <button onClick={() => generateInvoicePDF({
            invoice_no: sale.invoice_no, created_at: sale.created_at, customer,
            items: items.map((i: CartItem) => ({ name: i.name, quantity: i.quantity, unit: i.unit, unit_price: i.unit_price, gst_rate: i.gst_rate })),
            subtotal: Number(sale.subtotal), discount: Number(sale.discount), gst_amount: Number(sale.gst_amount),
            total: Number(sale.total), paid_amount: Number(sale.paid_amount), due_amount: Number(sale.due_amount), payment_mode: sale.payment_mode,
          })} className="flex-1 py-2 rounded-lg bg-primary text-primary-foreground text-sm flex items-center justify-center gap-2 shadow-sm"><Download className="w-4 h-4" /> PDF</button>
        </div>
      </div>
    </div>
  );
}

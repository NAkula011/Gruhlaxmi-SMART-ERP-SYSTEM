import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AlertTriangle, Download, Pencil, Plus, Search, ShoppingBasket, Trash2 } from "lucide-react";
import { inr } from "@/lib/format";
import { exportCSV, exportXLSX } from "@/lib/export";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/inventory")({ component: Inventory });

type Product = {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  category_id: string | null;
  supplier_id: string | null;
  unit: string;
  quantity: number;
  low_stock_threshold: number;
  buy_price: number;
  sell_price: number;
  gst_rate: number;
  expiry_date: string | null;
  category?: { name?: string | null } | null;
  supplier?: { name?: string | null } | null;
};

function Inventory() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Product | null>(null);
  const [stocking, setStocking] = useState<Product | null>(null);
  const [open, setOpen] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);

  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*, category:categories(name), supplier:suppliers(name)").order("name");
      if (error) throw error;
      return data as Product[];
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await supabase.from("categories").select("*").order("name")).data ?? [],
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers-min"],
    queryFn: async () => (await supabase.from("suppliers").select("id,name,pending_amount").order("name")).data ?? [],
  });

  const filtered = useMemo(
    () =>
      products.filter(
        (product) =>
          !q ||
          product.name.toLowerCase().includes(q.toLowerCase()) ||
          (product.sku ?? "").toLowerCase().includes(q.toLowerCase()) ||
          (product.barcode ?? "").includes(q) ||
          (product.supplier?.name ?? "").toLowerCase().includes(q.toLowerCase()),
      ),
    [products, q],
  );

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      toast.success("Product deleted");
    },
    onError: (error: any) => toast.error(error.message),
  });

  const invalidateInventoryViews = () => {
    qc.invalidateQueries({ queryKey: ["products"] });
    qc.invalidateQueries({ queryKey: ["products-pos"] });
    qc.invalidateQueries({ queryKey: ["products-assistant"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    qc.invalidateQueries({ queryKey: ["suppliers"] });
    qc.invalidateQueries({ queryKey: ["suppliers-min"] });
    qc.invalidateQueries({ queryKey: ["categories"] });
  };

  return (
    <div className="space-y-6 pb-8">
      <section className="bg-white p-5 lg:p-6 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div>
          <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Operations</p>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight mt-1">Inventory Control</h1>
          <p className="text-sm text-gray-600 mt-2">Manage products, stock levels, suppliers, and purchase entries</p>
        </div>
      </section>

      <div className="bg-white p-4 rounded-lg border border-[#e5e7eb] shadow-sm">
        <div className="flex items-center gap-3 justify-between flex-wrap">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name, SKU, barcode or supplier…"
              className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-[#d1d5db] bg-white text-sm text-gray-900 placeholder-gray-500"
            />
          </div>
          <button
            onClick={() =>
              exportCSV(
                filtered.map((product) => ({
                  name: product.name,
                  sku: product.sku,
                  barcode: product.barcode,
                  category: product.category?.name,
                  supplier: product.supplier?.name,
                  unit: product.unit,
                  quantity: product.quantity,
                  buy_price: product.buy_price,
                  sell_price: product.sell_price,
                  gst_rate: product.gst_rate,
                })),
                "inventory.csv",
              )
            }
            className="px-3 py-2.5 rounded-lg border border-[#d1d5db] text-sm flex items-center gap-2 text-gray-700 bg-white hover:bg-gray-50"
          >
            📥 CSV
          </button>
          <button
            onClick={() =>
              exportXLSX(
                [
                  {
                    name: "Inventory",
                    rows: filtered.map((product) => ({
                      name: product.name,
                      sku: product.sku,
                      barcode: product.barcode,
                      category: product.category?.name,
                      supplier: product.supplier?.name,
                      unit: product.unit,
                      quantity: product.quantity,
                      buy_price: product.buy_price,
                      sell_price: product.sell_price,
                      gst_rate: product.gst_rate,
                    })),
                  },
                ],
                "inventory.xlsx",
              )
            }
            className="px-3 py-2.5 rounded-lg border border-[#d1d5db] text-sm text-gray-700 bg-white hover:bg-gray-50 font-medium"
          >
            📊 Excel
          </button>
          <button
            onClick={() => {
              setStocking(null);
              setStockOpen(true);
            }}
            className="px-4 py-2.5 rounded-lg border border-[#d1d5db] text-sm font-semibold flex items-center gap-2 text-gray-700 bg-white hover:bg-gray-50"
          >
            📦 Stock In
          </button>
          <button
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
            className="px-4 py-2.5 rounded-lg bg-[#1f2937] text-white font-semibold text-sm flex items-center gap-2 shadow-md hover:bg-gray-800"
          >
            ➕ Add Product
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-[#e5e7eb] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#f9fafb] border-b border-[#e5e7eb]">
              <tr>
                <th className="px-4 py-3 font-semibold text-gray-700 text-left">Product</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-left">Category</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-left">Supplier</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-right">Stock</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-right">Buy</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-right">Sell</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-right">GST%</th>
                <th className="px-4 py-3 font-semibold text-gray-700 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5e7eb]">
              {filtered.map((product) => {
                const low = Number(product.quantity) <= Number(product.low_stock_threshold);
                return (
                  <tr key={product.id} className="hover:bg-[#f9fafb] transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-gray-900">{product.name}</div>
                      <div className="text-xs text-gray-600">
                        {product.sku ?? "—"} {product.barcode && `· ${product.barcode}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{product.category?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-600">{product.supplier?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className={low ? "text-[#dc2626] font-semibold inline-flex items-center gap-1" : "text-gray-900"}>
                        {low && <AlertTriangle className="w-3.5 h-3.5" />} {Number(product.quantity)} {product.unit}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">₹{Number(product.buy_price).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900">₹{Number(product.sell_price).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">{Number(product.gst_rate)}%</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => {
                            setStocking(product);
                            setStockOpen(true);
                          }}
                          className="px-2.5 py-1.5 rounded border border-[#d1d5db] text-xs text-gray-700 bg-white hover:bg-gray-50 font-medium"
                        >
                          Stock In
                        </button>
                        <button onClick={() => { setEditing(product); setOpen(true); }} className="p-1.5 hover:bg-[#f3f4f6] rounded text-gray-700 transition-colors">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm("Delete this product?")) del.mutate(product.id);
                          }}
                          className="p-1.5 hover:bg-[#fee2e2] text-[#dc2626] rounded transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && <tr><td colSpan={8} className="text-center py-12 text-gray-500">No products yet. Add your first product.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <ProductDialog
          product={editing}
          categories={categories}
          suppliers={suppliers}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            invalidateInventoryViews();
          }}
        />
      )}

      {stockOpen && (
        <StockInDialog
          product={stocking}
          products={products}
          categories={categories}
          suppliers={suppliers}
          onClose={() => setStockOpen(false)}
          onSaved={() => {
            setStockOpen(false);
            invalidateInventoryViews();
          }}
        />
      )}
    </div>
  );
}

async function ensureCategory(existingId: string, newCategoryName: string) {
  if (newCategoryName.trim()) {
    const { data, error } = await supabase.from("categories").insert({ name: newCategoryName.trim() }).select().single();
    if (error) throw error;
    return data.id as string;
  }
  return existingId || null;
}

async function ensureSupplier(existingId: string, newSupplierName: string, openingPending = 0) {
  if (newSupplierName.trim()) {
    const { data, error } = await supabase
      .from("suppliers")
      .insert({ name: newSupplierName.trim(), pending_amount: openingPending })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  if (!existingId) return null;
  const { data, error } = await supabase.from("suppliers").select("id,name,pending_amount").eq("id", existingId).single();
  if (error) throw error;
  return data;
}

function ProductDialog({ product, categories, suppliers, onClose, onSaved }: any) {
  const [form, setForm] = useState({
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    barcode: product?.barcode ?? "",
    category_id: product?.category_id ?? "",
    supplier_id: product?.supplier_id ?? "",
    unit: product?.unit ?? "pcs",
    quantity: product?.quantity ?? 0,
    low_stock_threshold: product?.low_stock_threshold ?? 5,
    buy_price: product?.buy_price ?? 0,
    sell_price: product?.sell_price ?? 0,
    gst_rate: product?.gst_rate ?? 0,
    expiry_date: product?.expiry_date ?? "",
    new_category: "",
    new_supplier: "",
  });
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const category_id = await ensureCategory(form.category_id, form.new_category);
      const supplier = await ensureSupplier(form.supplier_id, form.new_supplier);
      const payload = {
        name: form.name,
        sku: form.sku || null,
        barcode: form.barcode || null,
        category_id,
        supplier_id: supplier?.id ?? (form.supplier_id || null),
        unit: form.unit,
        quantity: Number(form.quantity),
        low_stock_threshold: Number(form.low_stock_threshold),
        buy_price: Number(form.buy_price),
        sell_price: Number(form.sell_price),
        gst_rate: Number(form.gst_rate),
        expiry_date: form.expiry_date || null,
      };
      const result = product ? await supabase.from("products").update(payload).eq("id", product.id) : await supabase.from("products").insert(payload);
      if (result.error) throw result.error;
      toast.success(product ? "Updated" : "Added");
      onSaved();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  const f = (key: string) => (e: any) => setForm({ ...form, [key]: e.target.value });

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4 overflow-auto">
      <form onSubmit={save} className="section-card w-full max-w-2xl p-6 my-8 max-h-[90vh] overflow-auto">
        <h3 className="text-lg font-semibold mb-4">{product ? "Edit Product" : "Add Product"}</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Name *"><input required value={form.name} onChange={f("name")} className={inputCls} /></Field>
          <Field label="SKU"><input value={form.sku} onChange={f("sku")} className={inputCls} /></Field>
          <Field label="Barcode"><input value={form.barcode} onChange={f("barcode")} className={inputCls} /></Field>
          <Field label="Unit"><input value={form.unit} onChange={f("unit")} className={inputCls} placeholder="pcs, kg, ltr…" /></Field>
          <Field label="Category">
            <select value={form.category_id} onChange={f("category_id")} className={inputCls}>
              <option value="">—</option>
              {categories.map((category: any) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </Field>
          <Field label="Or new category"><input value={form.new_category} onChange={f("new_category")} className={inputCls} placeholder="e.g. Snacks" /></Field>
          <Field label="Supplier">
            <select value={form.supplier_id} onChange={f("supplier_id")} className={inputCls}>
              <option value="">—</option>
              {suppliers.map((supplier: any) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </Field>
          <Field label="Or new supplier"><input value={form.new_supplier} onChange={f("new_supplier")} className={inputCls} placeholder="e.g. HUL Distributor" /></Field>
          <Field label="Expiry"><input type="date" value={form.expiry_date ?? ""} onChange={f("expiry_date")} className={inputCls} /></Field>
          <Field label="Quantity *"><input type="number" step="0.01" required value={form.quantity} onChange={f("quantity")} className={inputCls} /></Field>
          <Field label="Low stock alert"><input type="number" step="0.01" value={form.low_stock_threshold} onChange={f("low_stock_threshold")} className={inputCls} /></Field>
          <Field label="Buy Price ₹"><input type="number" step="0.01" value={form.buy_price} onChange={f("buy_price")} className={inputCls} /></Field>
          <Field label="Sell Price ₹ *"><input type="number" step="0.01" required value={form.sell_price} onChange={f("sell_price")} className={inputCls} /></Field>
          <Field label="GST %"><input type="number" step="0.01" value={form.gst_rate} onChange={f("gst_rate")} className={inputCls} /></Field>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border text-sm">Cancel</button>
          <button disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium shadow-sm">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

function StockInDialog({ product, products, categories, suppliers, onClose, onSaved }: any) {
  const [form, setForm] = useState({
    product_id: product?.id ?? "",
    new_product_name: "",
    sku: "",
    barcode: "",
    category_id: product?.category_id ?? "",
    new_category: "",
    supplier_id: product?.supplier_id ?? "",
    new_supplier: "",
    unit: product?.unit ?? "pcs",
    quantity: "",
    buy_price: product?.buy_price ? String(product.buy_price) : "",
    sell_price: product?.sell_price ? String(product.sell_price) : "",
    gst_rate: product?.gst_rate ? String(product.gst_rate) : "0",
    expiry_date: product?.expiry_date ?? "",
    payment_mode: "credit",
    amount_paid: "",
    note: "",
    purchase_date: new Date().toISOString().slice(0, 10),
  });
  const [busy, setBusy] = useState(false);

  const selectedProduct = products.find((item: Product) => item.id === form.product_id) ?? null;
  const quantity = Number(form.quantity || 0);
  const buyPrice = Number(form.buy_price || 0);
  const computedPurchase = quantity * buyPrice;
  const amountPaid = Number(form.amount_paid || 0);
  const creditAmount = form.payment_mode === "cash" ? 0 : Math.max(0, computedPurchase - amountPaid);

  const onProductChange = (productId: string) => {
    const next = products.find((item: Product) => item.id === productId) ?? null;
    setForm((current) => ({
      ...current,
      product_id: productId,
      category_id: next?.category_id ?? current.category_id,
      supplier_id: next?.supplier_id ?? current.supplier_id,
      unit: next?.unit ?? current.unit,
      buy_price: next?.buy_price ? String(next.buy_price) : current.buy_price,
      sell_price: next?.sell_price ? String(next.sell_price) : current.sell_price,
      gst_rate: next?.gst_rate ? String(next.gst_rate) : current.gst_rate,
      expiry_date: next?.expiry_date ?? current.expiry_date,
    }));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const isNewProduct = !form.product_id;
    const productName = (isNewProduct ? form.new_product_name : selectedProduct?.name || "").trim();
    const productQuantity = Number(form.quantity || 0);
    const nextBuyPrice = Number(form.buy_price || 0);
    const nextSellPrice = Number(form.sell_price || 0);
    const nextGst = Number(form.gst_rate || 0);

    if (!productName) return toast.error("Product name required");
    if (productQuantity <= 0) return toast.error("Stock quantity required");
    if (nextBuyPrice < 0 || nextSellPrice < 0) return toast.error("Price invalid");
    if (!form.supplier_id && !form.new_supplier.trim()) return toast.error("Supplier select ya new supplier naam do");

    setBusy(true);
    try {
      const categoryId = await ensureCategory(form.category_id, form.new_category);
      const supplier = await ensureSupplier(form.supplier_id, form.new_supplier);
      if (!supplier) throw new Error("Supplier required");

      const payloadBase = {
        category_id: categoryId,
        supplier_id: supplier.id,
        unit: form.unit,
        buy_price: nextBuyPrice,
        sell_price: nextSellPrice,
        gst_rate: nextGst,
        expiry_date: form.expiry_date || null,
      };

      let productId = form.product_id;
      if (isNewProduct) {
        const { data: created, error } = await supabase
          .from("products")
          .insert({
            name: productName,
            sku: form.sku || null,
            barcode: form.barcode || null,
            quantity: productQuantity,
            low_stock_threshold: 5,
            ...payloadBase,
          })
          .select()
          .single();
        if (error) throw error;
        productId = created.id;
      } else {
        const nextQuantity = Number(selectedProduct?.quantity || 0) + productQuantity;
        const { error } = await supabase
          .from("products")
          .update({
            quantity: nextQuantity,
            ...payloadBase,
          })
          .eq("id", productId);
        if (error) throw error;
      }

      const purchaseDateIso = new Date(`${form.purchase_date}T12:00:00`).toISOString();
      const purchaseNote = form.note.trim() || `Stock purchase${supplier.name ? ` from ${supplier.name}` : ""}`;

      if (form.payment_mode === "cash") {
        const { error } = await supabase.from("expenses").insert({
          category: "Stock Purchase",
          amount: computedPurchase,
          note: purchaseNote,
          expense_date: form.purchase_date,
          created_at: purchaseDateIso,
        });
        if (error) throw error;
      } else {
        if (amountPaid > 0) {
          const { error: expenseError } = await supabase.from("expenses").insert({
            category: "Stock Purchase (Paid)",
            amount: amountPaid,
            note: `${purchaseNote} · Paid now`,
            expense_date: form.purchase_date,
            created_at: purchaseDateIso,
          });
          if (expenseError) throw expenseError;
        }

        if (creditAmount > 0) {
          const nextPending = Number(supplier.pending_amount || 0) + creditAmount;
          const { error: updateError } = await supabase.from("suppliers").update({ pending_amount: nextPending }).eq("id", supplier.id);
          if (updateError) throw updateError;
          const { error: ledgerError } = await supabase.from("supplier_ledger_entries").insert({
            supplier_id: supplier.id,
            entry_type: "credit",
            amount: creditAmount,
            note: purchaseNote,
            created_at: purchaseDateIso,
          });
          if (ledgerError) throw ledgerError;
        }
      }

      toast.success(isNewProduct ? "New stock and supplier purchase saved" : "Stock updated and supplier purchase recorded");
      onSaved();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4 overflow-auto">
      <form onSubmit={save} className="section-card w-full max-w-3xl p-6 my-8 max-h-[90vh] overflow-auto space-y-5">
        <div>
          <h3 className="text-lg font-semibold">Stock In / Supplier Purchase</h3>
          <p className="text-sm text-muted-foreground mt-1">Yahan se stock add karoge to product supplier ke saath link hoga, aur credit purchase supplier ledger me chali jayegi.</p>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Existing product">
            <select value={form.product_id} onChange={(e) => onProductChange(e.target.value)} className={inputCls}>
              <option value="">Create as new product</option>
              {products.map((item: Product) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>
          <Field label="New product name">{!form.product_id ? <input required={!form.product_id} value={form.new_product_name} onChange={(e) => setForm({ ...form, new_product_name: e.target.value })} className={inputCls} placeholder="e.g. Surf Excel 1kg" /> : <input disabled value={selectedProduct?.name ?? ""} className={`${inputCls} opacity-60`} />}</Field>
          {!form.product_id && <Field label="SKU"><input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={inputCls} /></Field>}
          {!form.product_id && <Field label="Barcode"><input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className={inputCls} /></Field>}
          <Field label="Category">
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className={inputCls}>
              <option value="">—</option>
              {categories.map((category: any) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </Field>
          <Field label="Or new category"><input value={form.new_category} onChange={(e) => setForm({ ...form, new_category: e.target.value })} className={inputCls} placeholder="e.g. Detergent" /></Field>
          <Field label="Supplier *">
            <select value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value, new_supplier: "" })} className={inputCls}>
              <option value="">Select supplier</option>
              {suppliers.map((supplier: any) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </Field>
          <Field label="Or new supplier *"><input value={form.new_supplier} onChange={(e) => setForm({ ...form, new_supplier: e.target.value, supplier_id: "" })} className={inputCls} placeholder="e.g. New distributor name" /></Field>
          <Field label="Unit"><input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputCls} /></Field>
          <Field label="Stock quantity *"><input type="number" step="0.01" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className={inputCls} /></Field>
          <Field label="Buy price per unit ₹ *"><input type="number" step="0.01" required value={form.buy_price} onChange={(e) => setForm({ ...form, buy_price: e.target.value })} className={inputCls} /></Field>
          <Field label="Sell price ₹"><input type="number" step="0.01" value={form.sell_price} onChange={(e) => setForm({ ...form, sell_price: e.target.value })} className={inputCls} /></Field>
          <Field label="GST %"><input type="number" step="0.01" value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: e.target.value })} className={inputCls} /></Field>
          <Field label="Expiry"><input type="date" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} className={inputCls} /></Field>
          <Field label="Purchase date"><input type="date" value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} className={inputCls} /></Field>
          <Field label="Payment mode">
            <select value={form.payment_mode} onChange={(e) => setForm({ ...form, payment_mode: e.target.value })} className={inputCls}>
              <option value="credit">Credit / Pending</option>
              <option value="cash">Cash / Fully Paid</option>
            </select>
          </Field>
          {form.payment_mode === "credit" && (
            <Field label="Paid now ₹">
              <input type="number" step="0.01" value={form.amount_paid} onChange={(e) => setForm({ ...form, amount_paid: e.target.value })} className={inputCls} placeholder="Optional" />
            </Field>
          )}
        </div>

        <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} placeholder="Optional purchase note" /></Field>

        <div className="card-professional-subtle p-4 grid gap-2 sm:grid-cols-3 text-sm">
          <div><span className="text-muted-foreground">Purchase value:</span> <span className="font-semibold tabular-nums">{inr(computedPurchase)}</span></div>
          <div><span className="text-muted-foreground">Paid now:</span> <span className="font-semibold tabular-nums">{inr(form.payment_mode === "cash" ? computedPurchase : amountPaid)}</span></div>
          <div><span className="text-muted-foreground">Supplier pending:</span> <span className="font-semibold tabular-nums">{inr(form.payment_mode === "cash" ? 0 : creditAmount)}</span></div>
        </div>

        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border text-sm">Cancel</button>
          <button disabled={busy} className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium shadow-sm">{busy ? "Saving…" : "Save Stock Purchase"}</button>
        </div>
      </form>
    </div>
  );
}

const inputCls = "input-professional";

function Field({ label, children }: any) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

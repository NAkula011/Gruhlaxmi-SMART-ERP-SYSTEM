import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type ResetInput = { password: string };

async function verifyPassword(email: string, password: string) {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return false;

  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ email, password }),
  });

  return res.ok;
}

export const resetStoreData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: ResetInput) => d)
  .handler(async ({ data, context }) => {
    const { supabase, claims, userId } = context as any;
    const password = (data.password || "").trim();
    if (!password) return { ok: false, error: "Password required" };

    const email = claims?.email as string | undefined;
    if (!email) return { ok: false, error: "Could not verify account email" };

    const valid = await verifyPassword(email, password);
    if (!valid) return { ok: false, error: "Invalid password" };

    const db = supabase as any;

    const steps: Array<Promise<any>> = [
      db.from("sale_items").delete().not("id", "is", null),
      db.from("ledger_entries").delete().not("id", "is", null),
      db.from("savings_entries").delete().not("id", "is", null),
      db.from("supplier_ledger_entries").delete().not("id", "is", null),
      db.from("supplier_payments").delete().not("id", "is", null),
      db.from("sales").delete().not("id", "is", null),
      db.from("expenses").delete().not("id", "is", null),
      db.from("products").delete().not("id", "is", null),
      db.from("customers").delete().not("id", "is", null),
      db.from("suppliers").delete().not("id", "is", null),
      db.from("categories").delete().not("id", "is", null),
      db.from("cash_settings").delete().eq("user_id", userId),
    ];

    for (const op of steps) {
      const { error } = await op;
      if (error) return { ok: false, error: error.message };
    }

    return { ok: true, message: "All store data reset successfully" };
  });

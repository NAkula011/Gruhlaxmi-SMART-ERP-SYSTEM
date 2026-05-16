import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Store } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) navigate({ to: "/dashboard" });
    });
  }, [navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email, password,
          options: { data: { full_name: name }, emailRedirectTo: window.location.origin + "/dashboard" },
        });
        if (error) throw error;
        toast.success("Account created — signing you in…");
        const { error: e2 } = await supabase.auth.signInWithPassword({ email, password });
        if (e2) throw e2;
        navigate({ to: "/dashboard" });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/dashboard" });
      }
    } catch (err: any) {
      toast.error(err.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-primary to-primary/80 text-primary-foreground">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white/20 grid place-items-center backdrop-blur"><Store className="w-6 h-6" /></div>
          <div>
            <div className="font-semibold text-lg">Gruhlaxmi Gruhudyog</div>
            <div className="text-sm opacity-80">Built by Nebula In</div>
          </div>
        </div>
        <div>
          <h1 className="text-4xl font-bold leading-tight">Run your store with confidence.</h1>
          <p className="mt-4 text-lg opacity-90 max-w-md">Inventory, billing, customer udhar, suppliers and reports — all in one place. Built for Indian retail.</p>
          <ul className="mt-8 space-y-2 text-sm opacity-90">
            <li>• Fast POS with GST, discount & UPI</li>
            <li>• Auto stock & low-stock alerts</li>
            <li>• Customer udhar khata / ledger</li>
            <li>• AI-powered sales insights</li>
          </ul>
        </div>
        <div className="text-xs opacity-70">© Gruhlaxmi Gruhudyog · Built by Nebula In</div>
      </div>

      <div className="flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md card-professional p-6 lg:p-8">
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <div className="w-10 h-10 rounded-lg bg-primary text-primary-foreground grid place-items-center"><Store className="w-5 h-5" /></div>
            <div>
              <div className="font-semibold">Gruhlaxmi Gruhudyog</div>
              <div className="text-xs text-muted-foreground">Built by Nebula In</div>
            </div>
          </div>
          <h2 className="text-2xl font-bold">{mode === "login" ? "Welcome back" : "Create account"}</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {mode === "login" ? "Sign in to manage your store" : "First user becomes admin automatically"}
          </p>

          <form onSubmit={submit} className="mt-8 space-y-4">
            {mode === "signup" && (
              <div>
                <label className="text-sm font-medium">Full name</label>
                <input className="mt-1 w-full px-3 py-2.5 rounded-lg border border-input bg-background" required value={name} onChange={(e) => setName(e.target.value)} />
              </div>
            )}
            <div>
              <label className="text-sm font-medium">Email</label>
              <input type="email" className="mt-1 w-full px-3 py-2.5 rounded-lg border border-input bg-background" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium">Password</label>
              <input type="password" minLength={6} className="mt-1 w-full px-3 py-2.5 rounded-lg border border-input bg-background" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button disabled={busy} className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground font-medium hover:opacity-90 disabled:opacity-60 shadow-sm">
              {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>

          <button className="mt-6 text-sm text-primary hover:underline" onClick={() => setMode(mode === "login" ? "signup" : "login")}>
            {mode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}
          </button>
        </div>
      </div>
    </div>
  );
}

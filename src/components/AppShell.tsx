import { Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { LayoutDashboard, Package, ShoppingCart, Users, Truck, Receipt, BarChart3, LogOut, Menu, X, Store, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { toast } from "sonner";
import { resetStoreData } from "@/lib/reset.functions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const nav = [
  { to: "/dashboard", label: t.dashboard, icon: LayoutDashboard },
  { to: "/assistant", label: "AI Assistant", icon: Sparkles },
  { to: "/bill-scan", label: "Bill Scan / OCR", icon: Receipt },
  { to: "/inventory", label: t.inventory, icon: Package },
  { to: "/pos", label: t.pos, icon: ShoppingCart },
  { to: "/customers", label: t.customers, icon: Users },
  { to: "/suppliers", label: t.suppliers, icon: Truck },
  { to: "/expenses", label: t.expenses, icon: Receipt },
  { to: "/reports", label: t.reports, icon: BarChart3 },
];

export function AppShell() {
  const { user, loading, signOut } = useAuth();
  const resetFn = useServerFn(resetStoreData);
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState("");
  const [resetText, setResetText] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [loading, user, navigate]);

  useEffect(() => { setOpen(false); }, [location.pathname]);

  if (loading || !user) {
    return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Loading…</div>;
  }

  const onReset = async () => {
    if (resetText.trim().toUpperCase() !== "RESET") {
      toast.error('Type "RESET" to confirm');
      return;
    }
    if (!resetPassword) {
      toast.error("Password required");
      return;
    }

    setResetBusy(true);
    try {
      const res = await resetFn({ data: { password: resetPassword } });
      if (!(res as any).ok) {
        toast.error((res as any)?.error ?? "Reset failed");
        return;
      }
      toast.success("Store data reset successful");
      setResetOpen(false);
      setResetPassword("");
      setResetText("");
      navigate({ to: "/dashboard" });
    } catch (e: any) {
      toast.error(e?.message ?? "Reset failed");
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-40 w-72 bg-[#1a2537] border-r border-[#2a3a52]/70 shadow-xl transform transition-all duration-300 lg:static lg:translate-x-0 flex flex-col",
        open ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="h-20 flex items-center gap-3 px-6 border-b border-[#2a3a52]/60 bg-[#1a2537]">
          <div className="w-11 h-11 rounded-lg bg-[#2563eb] text-white grid place-items-center shadow-md">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <div className="font-semibold leading-tight text-sm text-white">Gruhlaxmi Smart</div>
            <div className="text-[11px] text-[#8b9dbb] leading-tight">Enterprise ERP</div>
          </div>
        </div>
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto scrollbar-subtle">
          {nav.map((n) => {
            const active = location.pathname.startsWith(n.to);
            const Icon = n.icon;
            return (
              <Link key={n.to} to={n.to} className={cn(
                "w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm font-medium transition-all duration-200",
                active
                  ? "bg-[#2563eb] text-white shadow-md"
                  : "text-[#8b9dbb] hover:text-white hover:bg-[#2a3a52]/50"
              )}>
                <Icon className={cn("w-5 h-5 shrink-0 transition-transform", active && "scale-105")} />
                <span className="truncate hidden sm:inline">{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="p-4 border-t border-[#2a3a52]/60 space-y-2">
          <div className="px-3 py-2 text-xs text-[#8b9dbb] truncate font-medium">{user.email}</div>
          <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
            <AlertDialogTrigger asChild>
              <button className="w-full flex items-center gap-3 px-4 py-2.5 rounded-md text-sm font-medium text-[#8b9dbb] hover:bg-[#f59e0b]/10 hover:text-[#f59e0b] transition-all duration-200">
                <span>⚙️</span> Reset
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset all store data?</AlertDialogTitle>
                <AlertDialogDescription>
                  Yeh action irreversible hai. Continue karne ke liye apna password aur "RESET" type karo.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="space-y-3">
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Enter your login password"
                  className="w-full px-4 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <input
                  value={resetText}
                  onChange={(e) => setResetText(e.target.value)}
                  placeholder='Type RESET to confirm'
                  className="w-full px-4 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={resetBusy}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(e) => {
                    e.preventDefault();
                    onReset();
                  }}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  disabled={resetBusy}
                >
                  {resetBusy ? "Resetting..." : "Confirm Reset"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <button
            onClick={() => { signOut(); navigate({ to: "/login" }); }}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-md text-sm font-medium text-[#8b9dbb] hover:bg-[#ef4444]/10 hover:text-[#ef4444] transition-all duration-200"
          >
            <LogOut className="w-5 h-5" /> {t.logout}
          </button>
        </div>
      </aside>

      {open && <div className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} />}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 border-b border-[#e5e7eb] bg-white sticky top-0 z-20 flex items-center justify-between px-4 lg:px-6">
          <button className="lg:hidden p-2 -ml-2 hover:bg-gray-100 rounded-lg transition-colors" onClick={() => setOpen((v) => !v)}>
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <div className="flex items-center gap-3">
            <div className="text-sm font-semibold text-gray-900 px-2 lg:px-0">
              {nav.find((n) => location.pathname.startsWith(n.to))?.label ?? t.dashboard}
            </div>
            <div className="hidden md:block h-4 w-px bg-[#e5e7eb]" />
            <div className="hidden md:block text-xs text-gray-500">
              {new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 rounded-md border border-[#e5e7eb] px-3 py-1.5 text-xs text-gray-600 bg-white">
            <span className="h-2 w-2 rounded-full bg-[#10b981]" />
            System Online
          </div>
        </header>
        <main className="flex-1 overflow-auto p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

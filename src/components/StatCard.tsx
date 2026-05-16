import { cn } from "@/lib/utils";
import { ReactNode } from "react";

export function StatCard({ label, value, sub, icon: Icon, tone = "default" }: {
  label: string; value: ReactNode; sub?: ReactNode; icon?: any;
  tone?: "default" | "success" | "warning" | "destructive" | "primary";
}) {
  const tones: Record<string, string> = {
    default: "card-professional",
    success: "card-professional border-success/35 bg-success/5",
    warning: "card-professional border-warning/35 bg-warning/5",
    destructive: "card-professional border-destructive/35 bg-destructive/5",
    primary: "card-professional border-primary/35 bg-primary/5",
  };
  const iconTones: Record<string, string> = {
    default: "bg-muted text-muted-foreground",
    success: "bg-success/90 text-success-foreground",
    warning: "bg-warning/90 text-warning-foreground",
    destructive: "bg-destructive/90 text-destructive-foreground",
    primary: "bg-primary/90 text-primary-foreground",
  };
  return (
    <div className={cn("p-5 flex items-start justify-between gap-3", tones[tone])}>
      <div className="min-w-0">
        <div className="panel-title">{label}</div>
        <div className="metric-value mt-1.5 truncate">{value}</div>
        {sub && <div className="text-xs text-muted-foreground mt-1.5">{sub}</div>}
      </div>
      {Icon && (
        <div className={cn("w-10 h-10 rounded-xl grid place-items-center shrink-0 shadow-sm", iconTones[tone])}>
          <Icon className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}

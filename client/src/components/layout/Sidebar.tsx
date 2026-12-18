import type { ReactNode } from "react";
import {
  Activity,
  Bell,
  Briefcase,
  CheckSquare,
  Compass,
  UserCheck,
  X
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";

export type WorkspaceSection =
  | "discover"
  | "eligibility"
  | "applications"
  | "alerts"
  | "system";

interface SidebarItem {
  id: WorkspaceSection;
  label: string;
  icon: ReactNode;
  badge?: string;
}

const sidebarItems: SidebarItem[] = [
  {
    id: "discover",
    label: "Discover Roles",
    icon: <Compass className="h-4 w-4" />
  },
  {
    id: "eligibility",
    label: "Eligibility Check",
    icon: <UserCheck className="h-4 w-4" />,
    badge: "Preview"
  },
  {
    id: "applications",
    label: "Assisted Queue",
    icon: <CheckSquare className="h-4 w-4" />,
    badge: "Preview"
  },
  {
    id: "alerts",
    label: "Alerts & Digest",
    icon: <Bell className="h-4 w-4" />,
    badge: "Phase 2"
  },
  {
    id: "system",
    label: "Platform Health",
    icon: <Activity className="h-4 w-4" />
  }
];

interface SidebarProps {
  activeSection: WorkspaceSection;
  onSelectSection: (section: WorkspaceSection) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  mobileOpen = false,
  onCloseMobile
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="mb-3 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Student Workspace
          </span>
          {onCloseMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close sidebar"
              className="rounded-md p-1 text-ink-muted hover:bg-surface-muted md:hidden cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <nav aria-label="Workspace navigation" className="space-y-1">
          {sidebarItems.map((item) => {
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile?.();
                }}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer",
                  isActive
                    ? "bg-accent-soft text-accent"
                    : "text-ink-secondary hover:bg-surface-muted hover:text-ink"
                )}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <Badge
                    variant={isActive ? "accent" : "neutral"}
                    className="px-1.5 py-0 text-[10px]"
                  >
                    {item.badge}
                  </Badge>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="rounded-xl border border-border bg-canvas p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink">
          <Briefcase className="h-3.5 w-3.5 text-accent" />
          <span>Assisted Application Model</span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
          Likely verifies your eligibility first and lets you review and submit
          every application yourself.
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-64 shrink-0 border-r border-border bg-surface md:block">
        {navContent}
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-ink/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] border-r border-border bg-surface shadow-xl">
            {navContent}
          </aside>
        </div>
      ) : null}
    </>
  );
}

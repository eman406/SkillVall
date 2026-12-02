import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  FileText,
  Users,
  ClipboardCheck,
  Settings,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { BrandLogo } from "./BrandLogo.tsx";
import type { Recruiter } from "../lib/types.ts";
import { apiRequest, setAuthToken } from "../lib/api.ts";
import { auth } from "../lib/firebase.ts";

interface Props {
  recruiter: Recruiter;
  onLogout: () => void;
}

const NAV_ITEMS = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/interviews", label: "Interviews", icon: FileText },
  { to: "/candidates", label: "Candidates", icon: Users },
  { to: "/reports", label: "Reports", icon: ClipboardCheck },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function RecruiterLayout({ recruiter, onLogout }: Props) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  async function handleLogout() {
    await apiRequest("/api/auth/logout", { method: "POST" }).catch(() => {});
    setAuthToken(null);
    if (auth.currentUser) {
      await auth.signOut().catch(() => {});
    }
    onLogout();
    navigate("/auth");
  }

  const initials = recruiter.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const sidebarContent = (showCloseButton = false) => (
    <div className="flex flex-col h-full bg-brand-slate text-white border-r border-brand-slate/80">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
        <BrandLogo light />
        {showCloseButton && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-2 rounded-lg text-brand-pale/80 hover:bg-white/10 hover:text-white transition-colors lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  isActive
                    ? "bg-brand-eucalyptus text-white"
                    : "text-brand-pale/85 hover:bg-white/10 hover:text-white"
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="flex items-center gap-3 px-1">
          <div className="w-9 h-9 rounded-lg bg-white/12 border border-white/15 flex items-center justify-center text-xs font-semibold text-brand-pale shrink-0">
            {initials || "SV"}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">
              {recruiter.fullName}
            </p>
            <p className="text-xs text-brand-pale/75 truncate">
              {recruiter.organization}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-brand-pale/90 hover:bg-white/10 hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-brand-ivory">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent(false)}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div className="w-72 max-w-[85vw] h-full shadow-xl">
            {sidebarContent(true)}
          </div>
          <button
            type="button"
            aria-label="Close navigation overlay"
            className="flex-1 bg-brand-ink/40"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden bg-white border-b border-brand-sage/60 px-4 py-3 flex items-center justify-between sticky top-0 z-30 no-print">
          <BrandLogo />
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2.5 rounded-lg text-brand-slate hover:bg-brand-pale/50 transition-colors"
            aria-label="Toggle Menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-10 max-w-7xl w-full mx-auto print-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

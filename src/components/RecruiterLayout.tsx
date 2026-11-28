import { useState } from "react";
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

  async function handleLogout() {
    await apiRequest("/api/auth/logout", { method: "POST" }).catch(() => {});
    setAuthToken(null);
    if (auth.currentUser) {
      await auth.signOut().catch(() => {});
    }
    onLogout();
    navigate("/auth");
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-brand-slate text-white">
      <div className="px-5 py-5 border-b border-white/10">
        <BrandLogo light />
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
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
        <div className="px-1">
          <p className="text-sm font-medium text-white truncate">
            {recruiter.fullName}
          </p>
          <p className="text-xs text-brand-pale/75 truncate">
            {recruiter.organization}
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-brand-pale hover:bg-white/10 transition-colors whitespace-nowrap"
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
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-64 h-full shadow-xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-brand-ink/40"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden bg-white border-b border-brand-sage/60 px-4 py-3 flex items-center justify-between sticky top-0 z-30 no-print">
          <BrandLogo />
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-lg text-brand-slate hover:bg-brand-pale/50"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto print-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { apiRequest, setAuthToken } from "./lib/api.ts";
import { auth } from "./lib/firebase.ts";
import type { AiStatus, Recruiter } from "./lib/types.ts";
import { BrandLogo } from "./components/BrandLogo.tsx";
import { RecruiterLayout } from "./components/RecruiterLayout.tsx";
import { AuthPage } from "./pages/AuthPage.tsx";
import { DashboardPage } from "./pages/DashboardPage.tsx";
import { InterviewsPage } from "./pages/InterviewsPage.tsx";
import { InterviewBuilderPage } from "./pages/InterviewBuilderPage.tsx";
import { CandidatesPage } from "./pages/CandidatesPage.tsx";
import { ReportsListPage } from "./pages/ReportsListPage.tsx";
import { ReportDetailPage } from "./pages/ReportDetailPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { CandidateAccessPage } from "./pages/CandidateAccessPage.tsx";
import { CandidateInterviewPage } from "./pages/CandidateInterviewPage.tsx";

function RequireAuth({
  recruiter,
  checkingAuth,
  children,
}: {
  recruiter: Recruiter | null;
  checkingAuth: boolean;
  children: React.ReactNode;
}) {
  const location = useLocation();
  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-6 text-sm text-brand-muted">
        Loading SkillVal workspace...
      </div>
    );
  }
  if (!recruiter) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/auth" state={{ from }} replace />;
  }
  return <>{children}</>;
}

function NotFoundPage({ hasRecruiter }: { hasRecruiter: boolean }) {
  return (
    <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-brand-sage/60 rounded-xl p-8 text-center space-y-4">
        <div className="flex justify-center">
          <BrandLogo />
        </div>
        <h1 className="text-xl font-semibold text-brand-slate">
          Page Not Found
        </h1>
        <p className="text-sm text-brand-muted leading-relaxed">
          The page you requested does not exist or the link may have changed.
        </p>
        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <Link
            to={hasRecruiter ? "/dashboard" : "/auth"}
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-lg bg-brand-slate text-white text-sm font-medium hover:bg-brand-slate/90 transition-colors"
          >
            {hasRecruiter ? "Return to Dashboard" : "Go to Sign In"}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [recruiter, setRecruiter] = useState<Recruiter | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus>({
    aiConfigured: true,
    modelName: "gemini-4-hydrogen",
  });
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      try {
        if (user) {
          const idToken = await user.getIdToken();
          const res = await apiRequest<{
            recruiter: Recruiter;
            aiStatus: AiStatus;
          }>("/api/auth/me", {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          setRecruiter(res.recruiter);
          setAiStatus(res.aiStatus);
        } else {
          // Restore cookie-backed or in-memory recruiter session across browser refreshes
          const res = await apiRequest<{
            recruiter: Recruiter;
            aiStatus: AiStatus;
          }>("/api/auth/me");
          setRecruiter(res.recruiter);
          setAiStatus(res.aiStatus);
        }
      } catch {
        setAuthToken(null);
        setRecruiter(null);
      } finally {
        setCheckingAuth(false);
      }
    });

    return () => unsubscribe();
  }, []);

  return (
    <BrowserRouter>
      <Routes>
        {/* Public Candidate Flows (render immediately without waiting for recruiter auth) */}
        <Route path="/i/:code" element={<CandidateAccessPage />} />
        <Route path="/i" element={<Navigate to="/auth" replace />} />
        <Route path="/session/:token" element={<CandidateInterviewPage />} />

        {/* Recruiter Auth */}
        <Route
          path="/auth"
          element={
            checkingAuth ? (
              <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-6 text-sm text-brand-muted">
                Loading SkillVal workspace...
              </div>
            ) : recruiter ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <AuthPage
                onAuthSuccess={(r, ai) => {
                  setRecruiter(r);
                  setAiStatus(ai);
                }}
              />
            )
          }
        />

        {/* Protected Recruiter Workspace */}
        <Route
          path="/"
          element={
            <RequireAuth recruiter={recruiter} checkingAuth={checkingAuth}>
              <RecruiterLayout
                recruiter={recruiter!}
                onLogout={() => setRecruiter(null)}
              />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="interviews" element={<InterviewsPage />} />
          <Route
            path="interviews/new"
            element={<InterviewBuilderPage aiStatus={aiStatus} />}
          />
          <Route
            path="interviews/:id"
            element={<InterviewBuilderPage aiStatus={aiStatus} />}
          />
          <Route path="candidates" element={<CandidatesPage />} />
          <Route path="reports" element={<ReportsListPage />} />
          <Route path="reports/:sessionId" element={<ReportDetailPage />} />
          <Route
            path="settings"
            element={
              <SettingsPage
                recruiter={recruiter!}
                aiStatus={aiStatus}
                onUpdate={setRecruiter}
              />
            }
          />
        </Route>

        <Route
          path="*"
          element={<NotFoundPage hasRecruiter={Boolean(recruiter)} />}
        />
      </Routes>
    </BrowserRouter>
  );
}

import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
} from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { apiRequest, getInMemoryAuthToken, setAuthToken } from "./lib/api.ts";
import { auth } from "./lib/firebase.ts";
import type { AiStatus, Recruiter } from "./lib/types.ts";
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

export default function App() {
  const [recruiter, setRecruiter] = useState<Recruiter | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus>({
    aiConfigured: true,
    modelName: "gemini-4-hydrogen",
  });
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const idToken = await user.getIdToken();
          const res = await apiRequest<{
            recruiter: Recruiter;
            aiStatus: AiStatus;
          }>("/api/auth/me", {
            headers: { Authorization: `Bearer ${idToken}` },
          });
          setRecruiter(res.recruiter);
          setAiStatus(res.aiStatus);
        } catch {
          setRecruiter(null);
        } finally {
          setCheckingAuth(false);
        }
      } else if (getInMemoryAuthToken()) {
        try {
          const res = await apiRequest<{
            recruiter: Recruiter;
            aiStatus: AiStatus;
          }>("/api/auth/me");
          setRecruiter(res.recruiter);
          setAiStatus(res.aiStatus);
        } catch {
          setAuthToken(null);
          setRecruiter(null);
        } finally {
          setCheckingAuth(false);
        }
      } else {
        setCheckingAuth(false);
      }
    });

    return () => unsubscribe();
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center text-sm text-brand-muted">
        Initializing SkillVal workspace...
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        {/* Public Candidate Flows */}
        <Route path="/i/:code" element={<CandidateAccessPage />} />
        <Route path="/session/:token" element={<CandidateInterviewPage />} />

        {/* Recruiter Auth */}
        <Route
          path="/auth"
          element={
            recruiter ? (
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
            recruiter ? (
              <RecruiterLayout
                recruiter={recruiter}
                onLogout={() => setRecruiter(null)}
              />
            ) : (
              <Navigate to="/auth" replace />
            )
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

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

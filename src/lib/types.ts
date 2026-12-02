export interface RubricWeights {
  technicalAccuracy: number;
  relevance: number;
  completeness: number;
  conceptualUnderstanding: number;
}

export interface AiStatus {
  aiConfigured: boolean;
  modelName: string;
}

export interface Recruiter {
  id: number;
  uid: string | null;
  fullName: string;
  email: string;
  organization: string;
  role: string;
  defaultRubricWeights: RubricWeights;
  createdAt: string;
}

export interface Interview {
  id: number;
  recruiterId: number;
  interviewMode: "written" | "voice" | "video";
  title: string;
  jobDescription: string;
  interviewRequirements: string;
  requiredSkills: string[];
  experienceLevel: "junior" | "mid" | "senior" | "lead";
  questionDifficulty: "foundational" | "standard" | "challenging";
  scenarioPreference: "scenario_focused" | "balanced";
  randomizeQuestions: boolean;
  questionCount: number;
  hasTimeLimit: boolean;
  durationMinutes: number;
  deadline: string | null;
  status: "draft" | "published" | "completed";
  uniqueCode: string;
  requireFullscreen: boolean;
  allowFollowUps: boolean;
  maxFollowUpsPerInterview: number;
  rubricWeights: RubricWeights;
  instructions: string;
  createdAt: string;
  updatedAt: string;
  actualQuestionCount?: number;
  candidateCount?: number;
}

export interface InterviewQuestion {
  id: number;
  interviewId: number;
  orderIndex: number;
  questionType: "technical" | "competency";
  prompt: string;
  skillTag: string;
  expectedCriteria: string;
  isAiGenerated: boolean;
}

export interface QuestionEvaluationItem {
  answerId: number;
  questionId: number;
  questionPrompt: string;
  isFollowUp: boolean;
  score: number;
  technicalAccuracy: number;
  relevance: number;
  completeness: number;
  conceptualUnderstanding: number;
  explanation: string;
  evidenceQuote: string;
  strengths: string[];
  improvements: string[];
}

export interface CandidateRow {
  sessionId: number;
  sessionStatus: "registered" | "in_progress" | "submitted" | "evaluated";
  startedAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  candidateId: number;
  fullName: string;
  email: string;
  currentRole: string | null;
  yearsExperience: number | null;
  interviewId: number;
  interviewTitle: string;
  overallScore: number | null;
  evaluationMode: "live_ai" | "demo_mode" | null;
  decisionStatus: "under_review" | "shortlisted" | "rejected" | "selected";
  integritySignalCount: number;
}

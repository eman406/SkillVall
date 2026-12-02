import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { z } from "zod";

export const rubricWeightsSchema = z
  .object({
    technicalAccuracy: z.number().int().min(0).max(100),
    relevance: z.number().int().min(0).max(100),
    completeness: z.number().int().min(0).max(100),
    conceptualUnderstanding: z.number().int().min(0).max(100),
  })
  .refine(
    (w) =>
      w.technicalAccuracy +
        w.relevance +
        w.completeness +
        w.conceptualUnderstanding ===
      100,
    { message: "Rubric weights must total 100%." }
  );

export type RubricWeights = z.infer<typeof rubricWeightsSchema>;

export const DEFAULT_RUBRIC_WEIGHTS: RubricWeights = {
  technicalAccuracy: 40,
  relevance: 25,
  completeness: 20,
  conceptualUnderstanding: 15,
};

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

export const recruiters = pgTable("recruiters", {
  id: serial("id").primaryKey(),
  uid: text("uid").unique(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  organization: text("organization").notNull().default("SkillVal Workspace"),
  role: text("role").notNull().default("recruiter"),
  defaultRubricWeights: jsonb("default_rubric_weights")
    .$type<RubricWeights>()
    .notNull()
    .default(DEFAULT_RUBRIC_WEIGHTS),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const recruiterSessions = pgTable("recruiter_sessions", {
  id: serial("id").primaryKey(),
  recruiterId: integer("recruiter_id")
    .notNull()
    .references(() => recruiters.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const interviews = pgTable("interviews", {
  id: serial("id").primaryKey(),
  recruiterId: integer("recruiter_id")
    .notNull()
    .references(() => recruiters.id, { onDelete: "cascade" }),
  interviewMode: text("interview_mode").notNull().default("written"),
  title: text("title").notNull(),
  jobDescription: text("job_description").notNull(),
  interviewRequirements: text("interview_requirements").notNull().default(""),
  requiredSkills: jsonb("required_skills").$type<string[]>().notNull(),
  experienceLevel: text("experience_level").notNull(),
  questionDifficulty: text("question_difficulty").notNull().default("standard"),
  scenarioPreference: text("scenario_preference")
    .notNull()
    .default("scenario_focused"),
  randomizeQuestions: boolean("randomize_questions").notNull().default(false),
  questionCount: integer("question_count").notNull().default(5),
  hasTimeLimit: boolean("has_time_limit").notNull().default(true),
  durationMinutes: integer("duration_minutes").notNull().default(30),
  deadline: timestamp("deadline"),
  status: text("status").notNull().default("draft"),
  uniqueCode: text("unique_code").notNull().unique(),
  requireFullscreen: boolean("require_fullscreen").notNull().default(false),
  allowFollowUps: boolean("allow_follow_ups").notNull().default(true),
  maxFollowUpsPerInterview: integer("max_follow_ups_per_interview")
    .notNull()
    .default(2),
  rubricWeights: jsonb("rubric_weights")
    .$type<RubricWeights>()
    .notNull()
    .default(DEFAULT_RUBRIC_WEIGHTS),
  instructions: text("instructions")
    .notNull()
    .default(
      "Read each question carefully and write clear, thorough responses in your own words. Explain your reasoning, trade-offs, and practical experience where relevant."
    ),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const interviewQuestions = pgTable("interview_questions", {
  id: serial("id").primaryKey(),
  interviewId: integer("interview_id")
    .notNull()
    .references(() => interviews.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull(),
  questionType: text("question_type").notNull(),
  prompt: text("prompt").notNull(),
  skillTag: text("skill_tag").notNull(),
  expectedCriteria: text("expected_criteria").notNull(),
  isAiGenerated: boolean("is_ai_generated").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const candidates = pgTable("candidates", {
  id: serial("id").primaryKey(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  currentRole: text("current_role"),
  yearsExperience: integer("years_experience"),
  linkedinOrPortfolio: text("linkedin_or_portfolio"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const candidateSessions = pgTable(
  "candidate_sessions",
  {
    id: serial("id").primaryKey(),
    interviewId: integer("interview_id")
      .notNull()
      .references(() => interviews.id, { onDelete: "cascade" }),
    candidateId: integer("candidate_id")
      .notNull()
      .references(() => candidates.id, { onDelete: "cascade" }),
    candidateEmailNormalized: text("candidate_email_normalized").notNull(),
    sessionToken: text("session_token").notNull().unique(),
    status: text("status").notNull().default("registered"),
    integrityConsentAccepted: boolean("integrity_consent_accepted")
      .notNull()
      .default(false),
    integrityConsentAt: timestamp("integrity_consent_at"),
    startedAt: timestamp("started_at"),
    submittedAt: timestamp("submitted_at"),
    currentQuestionIndex: integer("current_question_index").notNull().default(0),
    questionOrderIds: jsonb("question_order_ids").$type<number[]>(),
    evaluationError: text("evaluation_error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("unique_interview_candidate_email").on(
      table.interviewId,
      table.candidateEmailNormalized
    ),
  ]
);

export const answers = pgTable("answers", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => candidateSessions.id, { onDelete: "cascade" }),
  questionId: integer("question_id")
    .notNull()
    .references(() => interviewQuestions.id, { onDelete: "cascade" }),
  isFollowUp: boolean("is_follow_up").notNull().default(false),
  followUpPrompt: text("follow_up_prompt"),
  parentAnswerId: integer("parent_answer_id"),
  responseText: text("response_text").notNull().default(""),
  wordCount: integer("word_count").notNull().default(0),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  savedAt: timestamp("saved_at").defaultNow().notNull(),
  submittedAt: timestamp("submitted_at"),
});

export const integrityEvents = pgTable("integrity_events", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => candidateSessions.id, { onDelete: "cascade" }),
  candidateId: integer("candidate_id")
    .notNull()
    .references(() => candidates.id, { onDelete: "cascade" }),
  interviewId: integer("interview_id")
    .notNull()
    .references(() => interviews.id, { onDelete: "cascade" }),
  questionId: integer("question_id").references(() => interviewQuestions.id, {
    onDelete: "set null",
  }),
  eventType: text("event_type").notNull(),
  details: text("details"),
  occurredAt: timestamp("occurred_at").defaultNow().notNull(),
});

export const aiEvaluations = pgTable("ai_evaluations", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .unique()
    .references(() => candidateSessions.id, { onDelete: "cascade" }),
  overallScore: integer("overall_score").notNull(),
  rubricBreakdown: jsonb("rubric_breakdown").$type<RubricWeights>().notNull(),
  questionEvaluations: jsonb("question_evaluations")
    .$type<QuestionEvaluationItem[]>()
    .notNull(),
  summaryExplanation: text("summary_explanation").notNull(),
  strengths: jsonb("strengths").$type<string[]>().notNull(),
  areasForImprovement: jsonb("areas_for_improvement")
    .$type<string[]>()
    .notNull(),
  evaluationMode: text("evaluation_mode").notNull(),
  modelUsed: text("model_used").notNull(),
  evaluatedAt: timestamp("evaluated_at").defaultNow().notNull(),
});

export const recruiterReviews = pgTable("recruiter_reviews", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .unique()
    .references(() => candidateSessions.id, { onDelete: "cascade" }),
  recruiterId: integer("recruiter_id")
    .notNull()
    .references(() => recruiters.id, { onDelete: "cascade" }),
  decisionStatus: text("decision_status").notNull().default("under_review"),
  notes: text("notes").notNull().default(""),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Relations
export const recruitersRelations = relations(recruiters, ({ many }) => ({
  interviews: many(interviews),
  sessions: many(recruiterSessions),
}));

export const interviewsRelations = relations(interviews, ({ one, many }) => ({
  recruiter: one(recruiters, {
    fields: [interviews.recruiterId],
    references: [recruiters.id],
  }),
  questions: many(interviewQuestions),
  sessions: many(candidateSessions),
}));

export const interviewQuestionsRelations = relations(
  interviewQuestions,
  ({ one }) => ({
    interview: one(interviews, {
      fields: [interviewQuestions.interviewId],
      references: [interviews.id],
    }),
  })
);

export const candidateSessionsRelations = relations(
  candidateSessions,
  ({ one, many }) => ({
    interview: one(interviews, {
      fields: [candidateSessions.interviewId],
      references: [interviews.id],
    }),
    candidate: one(candidates, {
      fields: [candidateSessions.candidateId],
      references: [candidates.id],
    }),
    answers: many(answers),
    integrityEvents: many(integrityEvents),
    evaluation: one(aiEvaluations, {
      fields: [candidateSessions.id],
      references: [aiEvaluations.sessionId],
    }),
    review: one(recruiterReviews, {
      fields: [candidateSessions.id],
      references: [recruiterReviews.sessionId],
    }),
  })
);

import { Router } from "express";
import crypto from "crypto";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/index.ts";
import {
  interviews,
  interviewQuestions,
  candidateSessions,
  candidates,
  rubricWeightsSchema,
  DEFAULT_RUBRIC_WEIGHTS,
} from "../../db/schema.ts";
import { requireRecruiter, type AuthRequest } from "../auth.ts";
import { generateInterviewQuestions } from "../ai.ts";

const router = Router();
router.use(requireRecruiter);

function createUniqueCode(): string {
  return "sv-" + crypto.randomBytes(5).toString("hex");
}

const createInterviewSchema = z.object({
  title: z.string().trim().min(3, "Job title must be at least 3 characters"),
  jobDescription: z
    .string()
    .trim()
    .min(20, "Job description must be at least 20 characters"),
  requiredSkills: z
    .array(z.string().trim().min(1))
    .min(1, "Enter at least one required skill"),
  experienceLevel: z.enum(["junior", "mid", "senior", "lead"]),
  questionCount: z.number().int().min(1).max(12),
  durationMinutes: z.number().int().min(5).max(180),
  deadline: z.string().nullable().optional(),
  requireFullscreen: z.boolean().optional().default(false),
  allowFollowUps: z.boolean().optional().default(true),
  rubricWeights: rubricWeightsSchema.optional(),
  instructions: z.string().trim().optional(),
});

const questionInputSchema = z.object({
  questionType: z.enum(["technical", "competency"]),
  prompt: z.string().trim().min(10, "Question prompt is too short"),
  skillTag: z.string().trim().min(2, "Skill tag is required"),
  expectedCriteria: z.string().trim().min(5, "Expected criteria is required"),
});

router.get("/dashboard", async (req: AuthRequest, res) => {
  try {
    const recruiterId = req.recruiter!.id;
    const myInterviews = await db
      .select()
      .from(interviews)
      .where(eq(interviews.recruiterId, recruiterId))
      .orderBy(desc(interviews.createdAt));

    const interviewIds = myInterviews.map((i) => i.id);

    let totalCandidates = 0;
    let submittedCandidates = 0;
    let recentActivity: Array<{
      id: number;
      candidateName: string;
      interviewTitle: string;
      status: string;
      timestamp: Date;
    }> = [];

    if (interviewIds.length > 0) {
      const sessions = await db
        .select({
          id: candidateSessions.id,
          status: candidateSessions.status,
          createdAt: candidateSessions.createdAt,
          submittedAt: candidateSessions.submittedAt,
          candidateName: candidates.fullName,
          interviewTitle: interviews.title,
        })
        .from(candidateSessions)
        .innerJoin(candidates, eq(candidateSessions.candidateId, candidates.id))
        .innerJoin(
          interviews,
          eq(candidateSessions.interviewId, interviews.id)
        )
        .where(inArray(candidateSessions.interviewId, interviewIds))
        .orderBy(desc(candidateSessions.createdAt))
        .limit(10);

      const allSessionsCount = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(candidateSessions)
        .where(inArray(candidateSessions.interviewId, interviewIds));

      const submittedCount = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(candidateSessions)
        .where(
          and(
            inArray(candidateSessions.interviewId, interviewIds),
            inArray(candidateSessions.status, ["submitted", "evaluated"])
          )
        );

      totalCandidates = allSessionsCount[0]?.count ?? 0;
      submittedCandidates = submittedCount[0]?.count ?? 0;
      recentActivity = sessions.map((s) => ({
        id: s.id,
        candidateName: s.candidateName,
        interviewTitle: s.interviewTitle,
        status: s.status,
        timestamp: s.submittedAt || s.createdAt,
      }));
    }

    return res.json({
      stats: {
        totalInterviews: myInterviews.length,
        publishedInterviews: myInterviews.filter(
          (i) => i.status === "published"
        ).length,
        completedInterviews: myInterviews.filter(
          (i) => i.status === "completed"
        ).length,
        draftInterviews: myInterviews.filter((i) => i.status === "draft")
          .length,
        totalCandidates,
        submittedCandidates,
      },
      recentActivity,
      recentInterviews: myInterviews.slice(0, 5),
    });
  } catch (err) {
    console.error("Dashboard stats error:", err);
    return res.status(500).json({ error: "Failed to load dashboard data." });
  }
});

router.get("/", async (req: AuthRequest, res) => {
  try {
    const recruiterId = req.recruiter!.id;
    const rows = await db
      .select()
      .from(interviews)
      .where(eq(interviews.recruiterId, recruiterId))
      .orderBy(desc(interviews.createdAt));

    const enriched = await Promise.all(
      rows.map(async (iv) => {
        const [qCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(interviewQuestions)
          .where(eq(interviewQuestions.interviewId, iv.id));
        const [cCount] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(candidateSessions)
          .where(eq(candidateSessions.interviewId, iv.id));
        return {
          ...iv,
          actualQuestionCount: qCount?.count ?? 0,
          candidateCount: cCount?.count ?? 0,
        };
      })
    );

    return res.json({ interviews: enriched });
  } catch (err) {
    console.error("List interviews error:", err);
    return res.status(500).json({ error: "Failed to fetch interviews." });
  }
});

router.post("/", async (req: AuthRequest, res) => {
  try {
    const parsed = createInterviewSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    }

    const data = parsed.data;
    const maxFollowUps = Math.min(
      2,
      Math.max(1, Math.ceil(data.questionCount / 2))
    );

    const [created] = await db
      .insert(interviews)
      .values({
        recruiterId: req.recruiter!.id,
        title: data.title,
        jobDescription: data.jobDescription,
        requiredSkills: data.requiredSkills,
        experienceLevel: data.experienceLevel,
        questionCount: data.questionCount,
        durationMinutes: data.durationMinutes,
        deadline: data.deadline ? new Date(data.deadline) : null,
        status: "draft",
        uniqueCode: createUniqueCode(),
        requireFullscreen: data.requireFullscreen,
        allowFollowUps: data.allowFollowUps,
        maxFollowUpsPerInterview: maxFollowUps,
        rubricWeights:
          data.rubricWeights ||
          req.recruiter!.defaultRubricWeights ||
          DEFAULT_RUBRIC_WEIGHTS,
        instructions:
          data.instructions ||
          "Read each question carefully and write clear, thorough responses in your own words. Explain your reasoning, trade-offs, and practical experience where relevant.",
      })
      .returning();

    return res.status(201).json({ interview: created });
  } catch (err) {
    console.error("Create interview error:", err);
    return res.status(500).json({ error: "Failed to create interview." });
  }
});

router.get("/:id", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid interview ID." });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    const questions = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, id))
      .orderBy(asc(interviewQuestions.orderIndex));

    return res.json({ interview, questions });
  } catch (err) {
    console.error("Get interview error:", err);
    return res.status(500).json({ error: "Failed to load interview." });
  }
});

router.patch("/:id", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid interview ID." });
    }

    const parsed = createInterviewSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    }

    const [existing] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: "Interview not found." });
    }

    const updateData: Record<string, unknown> = {
      ...parsed.data,
      updatedAt: new Date(),
    };
    if (parsed.data.deadline !== undefined) {
      updateData.deadline = parsed.data.deadline
        ? new Date(parsed.data.deadline)
        : null;
    }

    const [updated] = await db
      .update(interviews)
      .set(updateData)
      .where(eq(interviews.id, id))
      .returning();

    return res.json({ interview: updated });
  } catch (err) {
    console.error("Update interview error:", err);
    return res.status(500).json({ error: "Failed to update interview." });
  }
});

router.post("/:id/generate-questions", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid interview ID." });
    }

    const replaceExisting = req.body?.replaceExisting !== false;
    const useDemoMode = req.body?.useDemoMode === true;

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    const generated = await generateInterviewQuestions({
      title: interview.title,
      jobDescription: interview.jobDescription,
      requiredSkills: interview.requiredSkills,
      experienceLevel: interview.experienceLevel,
      questionCount: interview.questionCount,
      useDemoMode,
    });

    if (replaceExisting) {
      await db
        .delete(interviewQuestions)
        .where(eq(interviewQuestions.interviewId, id));
    }

    const existingQuestions = replaceExisting
      ? []
      : await db
          .select()
          .from(interviewQuestions)
          .where(eq(interviewQuestions.interviewId, id));

    const startIdx = existingQuestions.length;

    const inserted = await db
      .insert(interviewQuestions)
      .values(
        generated.questions.map((q, idx) => ({
          interviewId: id,
          orderIndex: startIdx + idx,
          questionType: q.questionType,
          prompt: q.prompt,
          skillTag: q.skillTag,
          expectedCriteria: q.expectedCriteria,
          isAiGenerated: true,
        }))
      )
      .returning();

    const allQuestions = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, id))
      .orderBy(asc(interviewQuestions.orderIndex));

    return res.json({
      questions: allQuestions.length ? allQuestions : inserted,
      aiMode: generated.mode,
    });
  } catch (err) {
    console.error("Generate questions error:", err);
    return res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : "Failed to generate interview questions.",
    });
  }
});

router.post("/:id/questions", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = questionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid question" });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    const existing = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, id));

    const [created] = await db
      .insert(interviewQuestions)
      .values({
        interviewId: id,
        orderIndex: existing.length,
        questionType: parsed.data.questionType,
        prompt: parsed.data.prompt,
        skillTag: parsed.data.skillTag,
        expectedCriteria: parsed.data.expectedCriteria,
        isAiGenerated: false,
      })
      .returning();

    return res.status(201).json({ question: created });
  } catch (err) {
    console.error("Add question error:", err);
    return res.status(500).json({ error: "Failed to add question." });
  }
});

router.patch("/:id/questions/:questionId", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const questionId = Number(req.params.questionId);
    const parsed = questionInputSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid question fields." });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    const [updated] = await db
      .update(interviewQuestions)
      .set(parsed.data)
      .where(
        and(
          eq(interviewQuestions.id, questionId),
          eq(interviewQuestions.interviewId, id)
        )
      )
      .returning();

    if (!updated) {
      return res.status(404).json({ error: "Question not found." });
    }

    return res.json({ question: updated });
  } catch (err) {
    console.error("Edit question error:", err);
    return res.status(500).json({ error: "Failed to update question." });
  }
});

router.delete("/:id/questions/:questionId", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const questionId = Number(req.params.questionId);

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    await db
      .delete(interviewQuestions)
      .where(
        and(
          eq(interviewQuestions.id, questionId),
          eq(interviewQuestions.interviewId, id)
        )
      );

    const remaining = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, id))
      .orderBy(asc(interviewQuestions.orderIndex));

    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i].orderIndex !== i) {
        await db
          .update(interviewQuestions)
          .set({ orderIndex: i })
          .where(eq(interviewQuestions.id, remaining[i].id));
      }
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error("Delete question error:", err);
    return res.status(500).json({ error: "Failed to delete question." });
  }
});

router.post("/:id/publish", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    const questions = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, id));

    if (questions.length === 0) {
      return res.status(400).json({
        error: "Add or generate at least one question before publishing.",
      });
    }

    const [updated] = await db
      .update(interviews)
      .set({ status: "published", updatedAt: new Date() })
      .where(eq(interviews.id, id))
      .returning();

    return res.json({ interview: updated });
  } catch (err) {
    console.error("Publish interview error:", err);
    return res.status(500).json({ error: "Failed to publish interview." });
  }
});

router.patch("/:id/status", async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const statusSchema = z.object({
      status: z.enum(["draft", "published", "completed"]),
    });
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid status value." });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, id),
          eq(interviews.recruiterId, req.recruiter!.id)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    const [updated] = await db
      .update(interviews)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(interviews.id, id))
      .returning();

    return res.json({ interview: updated });
  } catch (err) {
    console.error("Status update error:", err);
    return res.status(500).json({ error: "Failed to update status." });
  }
});

export default router;

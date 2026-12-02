import { Router } from "express";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/index.ts";
import {
  aiEvaluations,
  answers,
  candidateSessions,
  candidates,
  integrityEvents,
  interviewQuestions,
  interviews,
  recruiterReviews,
} from "../../db/schema.ts";
import { requireRecruiter, type AuthRequest } from "../auth.ts";
import { evaluateCandidateSession } from "../ai.ts";

const router = Router();

router.get("/candidates", requireRecruiter, async (req: AuthRequest, res) => {
  try {
    const recruiterId = req.recruiter!.id;
    const myInterviews = await db
      .select()
      .from(interviews)
      .where(eq(interviews.recruiterId, recruiterId));

    const interviewIds = myInterviews.map((i) => i.id);
    if (interviewIds.length === 0) {
      return res.json({ candidates: [] });
    }

    const rows = await db
      .select({
        sessionId: candidateSessions.id,
        sessionStatus: candidateSessions.status,
        startedAt: candidateSessions.startedAt,
        submittedAt: candidateSessions.submittedAt,
        createdAt: candidateSessions.createdAt,
        candidateId: candidates.id,
        fullName: candidates.fullName,
        email: candidates.email,
        currentRole: candidates.currentRole,
        yearsExperience: candidates.yearsExperience,
        interviewId: interviews.id,
        interviewTitle: interviews.title,
        overallScore: aiEvaluations.overallScore,
        evaluationMode: aiEvaluations.evaluationMode,
        decisionStatus: recruiterReviews.decisionStatus,
      })
      .from(candidateSessions)
      .innerJoin(candidates, eq(candidateSessions.candidateId, candidates.id))
      .innerJoin(interviews, eq(candidateSessions.interviewId, interviews.id))
      .leftJoin(aiEvaluations, eq(aiEvaluations.sessionId, candidateSessions.id))
      .leftJoin(
        recruiterReviews,
        eq(recruiterReviews.sessionId, candidateSessions.id)
      )
      .where(inArray(candidateSessions.interviewId, interviewIds))
      .orderBy(desc(candidateSessions.createdAt));

    const enriched = await Promise.all(
      rows.map(async (r) => {
        const events = await db
          .select({ eventType: integrityEvents.eventType })
          .from(integrityEvents)
          .where(eq(integrityEvents.sessionId, r.sessionId));

        const signalCount = events.filter((e) =>
          ["copy", "paste", "tab_hidden", "window_blur", "fullscreen_exit"].includes(
            e.eventType
          )
        ).length;

        return {
          ...r,
          decisionStatus: r.decisionStatus || "under_review",
          integritySignalCount: signalCount,
        };
      })
    );

    return res.json({ candidates: enriched });
  } catch (err) {
    console.error("List candidates error:", err);
    return res.status(500).json({ error: "Failed to load candidates." });
  }
});

router.get("/reports/:sessionId", requireRecruiter, async (req: AuthRequest, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    if (!Number.isInteger(sessionId)) {
      return res.status(400).json({ error: "Invalid session ID." });
    }
    const recruiterId = req.recruiter!.id;

    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.id, sessionId))
      .limit(1);

    if (!sessionRow) {
      return res.status(404).json({ error: "Assessment session not found." });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, sessionRow.interviewId),
          eq(interviews.recruiterId, recruiterId)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(403).json({ error: "Access denied to this report." });
    }

    const [candidate] = await db
      .select()
      .from(candidates)
      .where(eq(candidates.id, sessionRow.candidateId))
      .limit(1);

    const questions = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, interview.id))
      .orderBy(asc(interviewQuestions.orderIndex));

    const sessionAnswers = await db
      .select()
      .from(answers)
      .where(eq(answers.sessionId, sessionId))
      .orderBy(asc(answers.id));

    const events = await db
      .select()
      .from(integrityEvents)
      .where(eq(integrityEvents.sessionId, sessionId))
      .orderBy(asc(integrityEvents.occurredAt));

    const [evaluation] = await db
      .select()
      .from(aiEvaluations)
      .where(eq(aiEvaluations.sessionId, sessionId))
      .limit(1);

    const [review] = await db
      .select()
      .from(recruiterReviews)
      .where(eq(recruiterReviews.sessionId, sessionId))
      .limit(1);

    const copyCount = events.filter((e) => e.eventType === "copy").length;
    const pasteCount = events.filter((e) => e.eventType === "paste").length;
    const tabHiddenCount = events.filter(
      (e) => e.eventType === "tab_hidden"
    ).length;
    const windowBlurCount = events.filter(
      (e) => e.eventType === "window_blur"
    ).length;
    const fullscreenExitCount = events.filter(
      (e) => e.eventType === "fullscreen_exit"
    ).length;

    const indicatorEventsCount =
      copyCount +
      pasteCount +
      tabHiddenCount +
      windowBlurCount +
      fullscreenExitCount;

    const neutralNotes: string[] = [];
    if (tabHiddenCount > 0 || windowBlurCount > 0) {
      neutralNotes.push("Browser focus was lost during the interview.");
    }
    if (pasteCount > 0) {
      neutralNotes.push("Clipboard paste action occurred in a response field.");
    }
    if (copyCount > 0) {
      neutralNotes.push("Clipboard copy action occurred during the interview.");
    }
    if (fullscreenExitCount > 0) {
      neutralNotes.push("Fullscreen mode was exited during the interview.");
    }
    if (neutralNotes.length === 0) {
      neutralNotes.push(
        "No clipboard, tab-visibility, window-focus, or fullscreen-exit events were recorded during this session."
      );
    }

    // Ensure session start and submission timestamps always appear in the chronological timeline
    const timelineEvents = [...events];
    if (
      sessionRow.startedAt &&
      !timelineEvents.some((e) => e.eventType === "session_started")
    ) {
      timelineEvents.push({
        id: -1,
        sessionId,
        candidateId: sessionRow.candidateId,
        interviewId: sessionRow.interviewId,
        questionId: null,
        eventType: "session_started",
        details: "Written interview session started",
        occurredAt: sessionRow.startedAt,
      });
    }
    if (
      sessionRow.submittedAt &&
      !timelineEvents.some((e) => e.eventType === "session_submitted")
    ) {
      timelineEvents.push({
        id: -2,
        sessionId,
        candidateId: sessionRow.candidateId,
        interviewId: sessionRow.interviewId,
        questionId: null,
        eventType: "session_submitted",
        details: "Candidate submitted written interview responses",
        occurredAt: sessionRow.submittedAt,
      });
    }
    timelineEvents.sort(
      (a, b) =>
        new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
    );

    const integritySummary = {
      copyCount,
      pasteCount,
      tabHiddenCount,
      windowBlurCount,
      fullscreenExitCount,
      indicatorCount: indicatorEventsCount,
      totalEvents: timelineEvents.length,
      neutralSummary: neutralNotes,
    };

    return res.json({
      session: sessionRow,
      candidate,
      interview,
      questions,
      answers: sessionAnswers,
      integrityEvents: timelineEvents,
      integritySummary,
      evaluation: evaluation || null,
      review: review || {
        decisionStatus: "under_review",
        notes: "",
        updatedAt: null,
      },
    });
  } catch (err) {
    console.error("Get report error:", err);
    return res
      .status(500)
      .json({ error: "Failed to load assessment report." });
  }
});

router.post("/reports/:sessionId/evaluate", requireRecruiter, async (req: AuthRequest, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    if (!Number.isInteger(sessionId)) {
      return res.status(400).json({ error: "Invalid session ID." });
    }
    const useDemoMode = req.body?.useDemoMode === true;
    const recruiterId = req.recruiter!.id;

    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.id, sessionId))
      .limit(1);

    if (!sessionRow) {
      return res.status(404).json({ error: "Session not found." });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, sessionRow.interviewId),
          eq(interviews.recruiterId, recruiterId)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(403).json({ error: "Access denied." });
    }

    if (
      sessionRow.status !== "submitted" &&
      sessionRow.status !== "evaluated"
    ) {
      return res.status(400).json({
        error: "Candidate has not submitted this interview yet.",
      });
    }

    const questions = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, interview.id));
    const qMap = new Map(questions.map((q) => [q.id, q]));

    const sessionAnswers = await db
      .select()
      .from(answers)
      .where(eq(answers.sessionId, sessionId))
      .orderBy(asc(answers.id));

    const evaluableItems = sessionAnswers.map((a) => {
      const q = qMap.get(a.questionId);
      return {
        answerId: a.id,
        questionId: a.questionId,
        questionPrompt: a.isFollowUp
          ? a.followUpPrompt || "Follow-up Question"
          : q?.prompt || "Interview Question",
        skillTag: q?.skillTag || "General Competency",
        expectedCriteria: q?.expectedCriteria || "Clear, accurate reasoning.",
        isFollowUp: a.isFollowUp,
        responseText: a.responseText,
      };
    });

    const evalResult = await evaluateCandidateSession({
      jobTitle: interview.title,
      experienceLevel: interview.experienceLevel,
      interviewRequirements: interview.interviewRequirements,
      requiredSkills: interview.requiredSkills,
      rubricWeights: interview.rubricWeights,
      answers: evaluableItems,
      useDemoMode,
    });

    const [existingEval] = await db
      .select()
      .from(aiEvaluations)
      .where(eq(aiEvaluations.sessionId, sessionId))
      .limit(1);

    let savedEval;
    if (existingEval) {
      [savedEval] = await db
        .update(aiEvaluations)
        .set({
          overallScore: evalResult.overallScore,
          rubricBreakdown: interview.rubricWeights,
          questionEvaluations: evalResult.questionEvaluations,
          summaryExplanation: evalResult.summaryExplanation,
          strengths: evalResult.strengths,
          areasForImprovement: evalResult.areasForImprovement,
          evaluationMode: evalResult.evaluationMode,
          modelUsed: evalResult.modelUsed,
          evaluatedAt: new Date(),
        })
        .where(eq(aiEvaluations.id, existingEval.id))
        .returning();
    } else {
      [savedEval] = await db
        .insert(aiEvaluations)
        .values({
          sessionId,
          overallScore: evalResult.overallScore,
          rubricBreakdown: interview.rubricWeights,
          questionEvaluations: evalResult.questionEvaluations,
          summaryExplanation: evalResult.summaryExplanation,
          strengths: evalResult.strengths,
          areasForImprovement: evalResult.areasForImprovement,
          evaluationMode: evalResult.evaluationMode,
          modelUsed: evalResult.modelUsed,
        })
        .returning();
    }

    await db
      .update(candidateSessions)
      .set({ status: "evaluated", evaluationError: null })
      .where(eq(candidateSessions.id, sessionId));

    return res.json({
      evaluation: savedEval,
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Failed to evaluate submission.";
    const status = msg.includes("503") ? 503 : 500;
    console.error("Manual evaluation error:", err);
    return res.status(status).json({ error: msg });
  }
});

router.put("/reports/:sessionId/review", requireRecruiter, async (req: AuthRequest, res) => {
  try {
    const sessionId = Number(req.params.sessionId);
    if (!Number.isInteger(sessionId)) {
      return res.status(400).json({ error: "Invalid session ID." });
    }
    const recruiterId = req.recruiter!.id;

    const reviewSchema = z.object({
      decisionStatus: z.enum([
        "under_review",
        "shortlisted",
        "rejected",
        "selected",
      ]),
      notes: z.string().max(5000),
    });

    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid review fields." });
    }

    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.id, sessionId))
      .limit(1);

    if (!sessionRow) {
      return res.status(404).json({ error: "Session not found." });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(
        and(
          eq(interviews.id, sessionRow.interviewId),
          eq(interviews.recruiterId, recruiterId)
        )
      )
      .limit(1);

    if (!interview) {
      return res.status(403).json({ error: "Access denied." });
    }

    const [existing] = await db
      .select()
      .from(recruiterReviews)
      .where(eq(recruiterReviews.sessionId, sessionId))
      .limit(1);

    let saved;
    if (existing) {
      [saved] = await db
        .update(recruiterReviews)
        .set({
          decisionStatus: parsed.data.decisionStatus,
          notes: parsed.data.notes,
          updatedAt: new Date(),
        })
        .where(eq(recruiterReviews.id, existing.id))
        .returning();
    } else {
      [saved] = await db
        .insert(recruiterReviews)
        .values({
          sessionId,
          recruiterId,
          decisionStatus: parsed.data.decisionStatus,
          notes: parsed.data.notes,
        })
        .returning();
    }

    return res.json({ review: saved });
  } catch (err) {
    console.error("Save review error:", err);
    return res.status(500).json({ error: "Failed to save recruiter review." });
  }
});

export default router;

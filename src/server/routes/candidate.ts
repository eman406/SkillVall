import { Router } from "express";
import crypto from "crypto";
import { and, asc, eq } from "drizzle-orm";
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
  recruiters,
} from "../../db/schema.ts";
import { evaluateCandidateSession, generateAdaptiveFollowUp } from "../ai.ts";

const router = Router();

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function shuffleIds(ids: number[]): number[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

router.get("/interview/:code", async (req, res) => {
  try {
    const code = req.params.code.trim();
    const [row] = await db
      .select({
        id: interviews.id,
        interviewMode: interviews.interviewMode,
        title: interviews.title,
        jobDescription: interviews.jobDescription,
        interviewRequirements: interviews.interviewRequirements,
        requiredSkills: interviews.requiredSkills,
        experienceLevel: interviews.experienceLevel,
        questionDifficulty: interviews.questionDifficulty,
        randomizeQuestions: interviews.randomizeQuestions,
        questionCount: interviews.questionCount,
        hasTimeLimit: interviews.hasTimeLimit,
        durationMinutes: interviews.durationMinutes,
        deadline: interviews.deadline,
        status: interviews.status,
        requireFullscreen: interviews.requireFullscreen,
        allowFollowUps: interviews.allowFollowUps,
        instructions: interviews.instructions,
        organization: recruiters.organization,
      })
      .from(interviews)
      .innerJoin(recruiters, eq(interviews.recruiterId, recruiters.id))
      .where(eq(interviews.uniqueCode, code))
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: "Interview link not found." });
    }

    const actualQuestions = await db
      .select({ id: interviewQuestions.id })
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, row.id));

    return res.json({
      interview: {
        ...row,
        actualQuestionCount: actualQuestions.length,
      },
    });
  } catch (err) {
    console.error("Get public interview error:", err);
    return res.status(500).json({ error: "Failed to load interview." });
  }
});

router.post("/interview/:code/register", async (req, res) => {
  try {
    const code = req.params.code.trim();
    const schema = z.object({
      fullName: z.string().trim().min(2, "Full name is required"),
      email: z.string().trim().email("Valid email address is required"),
      phone: z.string().trim().optional(),
      currentRole: z.string().trim().optional(),
      yearsExperience: z.number().int().min(0).max(60).nullable().optional(),
      linkedinOrPortfolio: z.string().trim().optional(),
      integrityConsentAccepted: z.literal(true, {
        message:
          "You must acknowledge the written interview integrity notice before proceeding.",
      }),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(eq(interviews.uniqueCode, code))
      .limit(1);

    if (!interview) {
      return res.status(404).json({ error: "Interview not found." });
    }

    if (interview.status !== "published") {
      return res.status(403).json({
        error:
          interview.status === "completed"
            ? "This interview is now closed and no longer accepting submissions."
            : "This interview has not been published yet.",
      });
    }

    if (interview.deadline && new Date() > new Date(interview.deadline)) {
      return res.status(403).json({
        error: "The deadline for this interview has passed.",
      });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();

    const [existingSession] = await db
      .select()
      .from(candidateSessions)
      .where(
        and(
          eq(candidateSessions.interviewId, interview.id),
          eq(candidateSessions.candidateEmailNormalized, normalizedEmail)
        )
      )
      .limit(1);

    if (existingSession) {
      if (
        existingSession.status === "submitted" ||
        existingSession.status === "evaluated"
      ) {
        return res.status(409).json({
          error:
            "An assessment submission with this email address has already been completed for this role. Duplicate submissions are not permitted.",
        });
      }

      return res.json({
        sessionToken: existingSession.sessionToken,
        status: existingSession.status,
        resumed: true,
      });
    }

    const [candidate] = await db
      .insert(candidates)
      .values({
        fullName: parsed.data.fullName,
        email: normalizedEmail,
        phone: parsed.data.phone || null,
        currentRole: parsed.data.currentRole || null,
        yearsExperience: parsed.data.yearsExperience ?? null,
        linkedinOrPortfolio: parsed.data.linkedinOrPortfolio || null,
      })
      .returning();

    const sessionToken = crypto.randomBytes(24).toString("hex");
    const [sessionRow] = await db
      .insert(candidateSessions)
      .values({
        interviewId: interview.id,
        candidateId: candidate.id,
        candidateEmailNormalized: normalizedEmail,
        sessionToken,
        status: "registered",
        integrityConsentAccepted: true,
        integrityConsentAt: new Date(),
      })
      .returning();

    return res.status(201).json({
      sessionToken: sessionRow.sessionToken,
      status: sessionRow.status,
      resumed: false,
    });
  } catch (err) {
    console.error("Candidate registration error:", err);
    return res
      .status(500)
      .json({ error: "Failed to register for interview." });
  }
});

router.get("/session/:token", async (req, res) => {
  try {
    const token = req.params.token;
    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.sessionToken, token))
      .limit(1);

    if (!sessionRow) {
      return res.status(404).json({ error: "Interview session not found." });
    }

    const [interview] = await db
      .select({
        id: interviews.id,
        interviewMode: interviews.interviewMode,
        title: interviews.title,
        interviewRequirements: interviews.interviewRequirements,
        requiredSkills: interviews.requiredSkills,
        experienceLevel: interviews.experienceLevel,
        questionDifficulty: interviews.questionDifficulty,
        randomizeQuestions: interviews.randomizeQuestions,
        hasTimeLimit: interviews.hasTimeLimit,
        durationMinutes: interviews.durationMinutes,
        requireFullscreen: interviews.requireFullscreen,
        allowFollowUps: interviews.allowFollowUps,
        maxFollowUpsPerInterview: interviews.maxFollowUpsPerInterview,
        instructions: interviews.instructions,
        organization: recruiters.organization,
      })
      .from(interviews)
      .innerJoin(recruiters, eq(interviews.recruiterId, recruiters.id))
      .where(eq(interviews.id, sessionRow.interviewId))
      .limit(1);

    const [candidate] = await db
      .select({
        fullName: candidates.fullName,
        email: candidates.email,
      })
      .from(candidates)
      .where(eq(candidates.id, sessionRow.candidateId))
      .limit(1);

    const rawQuestions =
      sessionRow.status === "registered"
        ? []
        : await db
            .select({
              id: interviewQuestions.id,
              orderIndex: interviewQuestions.orderIndex,
              questionType: interviewQuestions.questionType,
              prompt: interviewQuestions.prompt,
              skillTag: interviewQuestions.skillTag,
            })
            .from(interviewQuestions)
            .where(eq(interviewQuestions.interviewId, sessionRow.interviewId))
            .orderBy(asc(interviewQuestions.orderIndex));

    let questions = rawQuestions;
    if (
      rawQuestions.length > 0 &&
      Array.isArray(sessionRow.questionOrderIds) &&
      sessionRow.questionOrderIds.length > 0
    ) {
      const byId = new Map(rawQuestions.map((q) => [q.id, q]));
      const ordered = sessionRow.questionOrderIds
        .map((qId) => byId.get(qId))
        .filter((q): q is (typeof rawQuestions)[number] => Boolean(q));
      const seen = new Set(ordered.map((q) => q.id));
      for (const q of rawQuestions) {
        if (!seen.has(q.id)) {
          ordered.push(q);
        }
      }
      questions = ordered;
    }

    const existingAnswers =
      sessionRow.status === "registered"
        ? []
        : await db
            .select({
              id: answers.id,
              questionId: answers.questionId,
              isFollowUp: answers.isFollowUp,
              followUpPrompt: answers.followUpPrompt,
              parentAnswerId: answers.parentAnswerId,
              responseText: answers.responseText,
              savedAt: answers.savedAt,
              submittedAt: answers.submittedAt,
            })
            .from(answers)
            .where(eq(answers.sessionId, sessionRow.id))
            .orderBy(asc(answers.id));

    return res.json({
      session: {
        status: sessionRow.status,
        startedAt: sessionRow.startedAt,
        submittedAt: sessionRow.submittedAt,
        currentQuestionIndex: sessionRow.currentQuestionIndex,
      },
      candidate,
      interview,
      questions,
      answers: existingAnswers,
    });
  } catch (err) {
    console.error("Load candidate session error:", err);
    return res.status(500).json({ error: "Failed to load session." });
  }
});

router.post("/session/:token/start", async (req, res) => {
  try {
    const token = req.params.token;
    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.sessionToken, token))
      .limit(1);

    if (!sessionRow) {
      return res.status(404).json({ error: "Session not found." });
    }

    if (
      sessionRow.status === "submitted" ||
      sessionRow.status === "evaluated"
    ) {
      return res
        .status(400)
        .json({ error: "This interview has already been submitted." });
    }

    if (sessionRow.status === "registered") {
      const [interview] = await db
        .select()
        .from(interviews)
        .where(eq(interviews.id, sessionRow.interviewId))
        .limit(1);

      const qRows = await db
        .select({ id: interviewQuestions.id })
        .from(interviewQuestions)
        .where(eq(interviewQuestions.interviewId, sessionRow.interviewId))
        .orderBy(asc(interviewQuestions.orderIndex));

      const baseIds = qRows.map((q) => q.id);
      const questionOrderIds = interview?.randomizeQuestions
        ? shuffleIds(baseIds)
        : baseIds;

      const startedAt = new Date();
      await db
        .update(candidateSessions)
        .set({
          status: "in_progress",
          startedAt,
          questionOrderIds,
        })
        .where(eq(candidateSessions.id, sessionRow.id));

      await db.insert(integrityEvents).values({
        sessionId: sessionRow.id,
        candidateId: sessionRow.candidateId,
        interviewId: sessionRow.interviewId,
        questionId: null,
        eventType: "session_started",
        details: interview?.randomizeQuestions
          ? "Written interview session started with randomized question order"
          : "Written interview session started",
        occurredAt: startedAt,
      });
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error("Start interview error:", err);
    return res.status(500).json({ error: "Failed to start interview." });
  }
});

router.post("/session/:token/answer", async (req, res) => {
  try {
    const token = req.params.token;
    const schema = z.object({
      questionId: z.number().int(),
      answerId: z.number().int().optional(),
      responseText: z.string().max(20000),
      currentQuestionIndex: z.number().int().min(0).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid answer payload." });
    }

    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.sessionToken, token))
      .limit(1);

    if (!sessionRow || sessionRow.status !== "in_progress") {
      return res
        .status(400)
        .json({ error: "Interview session is not currently active." });
    }

    const now = new Date();
    const wc = countWords(parsed.data.responseText);

    let savedAnswer;
    if (parsed.data.answerId) {
      [savedAnswer] = await db
        .update(answers)
        .set({
          responseText: parsed.data.responseText,
          wordCount: wc,
          savedAt: now,
        })
        .where(
          and(
            eq(answers.id, parsed.data.answerId),
            eq(answers.sessionId, sessionRow.id)
          )
        )
        .returning();
    }

    if (!savedAnswer) {
      const [existingPrimary] = await db
        .select()
        .from(answers)
        .where(
          and(
            eq(answers.sessionId, sessionRow.id),
            eq(answers.questionId, parsed.data.questionId),
            eq(answers.isFollowUp, false)
          )
        )
        .limit(1);

      if (existingPrimary) {
        [savedAnswer] = await db
          .update(answers)
          .set({
            responseText: parsed.data.responseText,
            wordCount: wc,
            savedAt: now,
          })
          .where(eq(answers.id, existingPrimary.id))
          .returning();
      } else {
        [savedAnswer] = await db
          .insert(answers)
          .values({
            sessionId: sessionRow.id,
            questionId: parsed.data.questionId,
            isFollowUp: false,
            responseText: parsed.data.responseText,
            wordCount: wc,
            startedAt: now,
            savedAt: now,
          })
          .returning();
      }
    }

    if (parsed.data.currentQuestionIndex !== undefined) {
      await db
        .update(candidateSessions)
        .set({ currentQuestionIndex: parsed.data.currentQuestionIndex })
        .where(eq(candidateSessions.id, sessionRow.id));
    }

    return res.json({ answer: savedAnswer });
  } catch (err) {
    console.error("Save answer error:", err);
    return res.status(500).json({ error: "Failed to save response." });
  }
});

router.post("/session/:token/follow-up", async (req, res) => {
  try {
    const token = req.params.token;
    const schema = z.object({
      questionId: z.number().int(),
      responseText: z.string().max(20000),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request." });
    }

    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.sessionToken, token))
      .limit(1);

    if (!sessionRow || sessionRow.status !== "in_progress") {
      return res
        .status(400)
        .json({ error: "Interview session is not active." });
    }

    const [interview] = await db
      .select()
      .from(interviews)
      .where(eq(interviews.id, sessionRow.interviewId))
      .limit(1);

    if (!interview || !interview.allowFollowUps) {
      return res.json({ followUpCreated: false });
    }

    const allSessionAnswers = await db
      .select()
      .from(answers)
      .where(eq(answers.sessionId, sessionRow.id));

    const existingFollowUpForQuestion = allSessionAnswers.find(
      (a) => a.questionId === parsed.data.questionId && a.isFollowUp
    );
    if (existingFollowUpForQuestion) {
      return res.json({
        followUpCreated: false,
        existingFollowUp: existingFollowUpForQuestion,
      });
    }

    const totalFollowUps = allSessionAnswers.filter((a) => a.isFollowUp).length;
    if (totalFollowUps >= interview.maxFollowUpsPerInterview) {
      return res.json({ followUpCreated: false });
    }

    const [question] = await db
      .select()
      .from(interviewQuestions)
      .where(
        and(
          eq(interviewQuestions.id, parsed.data.questionId),
          eq(interviewQuestions.interviewId, interview.id)
        )
      )
      .limit(1);

    if (!question) {
      return res.status(404).json({ error: "Question not found." });
    }

    const primaryAnswer = allSessionAnswers.find(
      (a) => a.questionId === parsed.data.questionId && !a.isFollowUp
    );

    const decision = await generateAdaptiveFollowUp({
      jobTitle: interview.title,
      requiredSkills: interview.requiredSkills,
      experienceLevel: interview.experienceLevel,
      originalQuestion: question.prompt,
      expectedCriteria: question.expectedCriteria,
      candidateResponse: parsed.data.responseText,
    });

    if (
      !decision.shouldAskFollowUp ||
      !decision.followUpQuestion ||
      decision.mode !== "live_ai"
    ) {
      return res.json({ followUpCreated: false });
    }

    const [createdFollowUp] = await db
      .insert(answers)
      .values({
        sessionId: sessionRow.id,
        questionId: question.id,
        isFollowUp: true,
        followUpPrompt: decision.followUpQuestion,
        parentAnswerId: primaryAnswer?.id ?? null,
        responseText: "",
        wordCount: 0,
        startedAt: new Date(),
        savedAt: new Date(),
      })
      .returning();

    return res.json({
      followUpCreated: true,
      followUpAnswer: {
        id: createdFollowUp.id,
        questionId: createdFollowUp.questionId,
        isFollowUp: true,
        followUpPrompt: createdFollowUp.followUpPrompt,
        parentAnswerId: createdFollowUp.parentAnswerId,
        responseText: createdFollowUp.responseText,
        savedAt: createdFollowUp.savedAt,
      },
    });
  } catch (err) {
    console.error("Follow-up error:", err);
    return res.json({ followUpCreated: false });
  }
});

router.post("/session/:token/integrity", async (req, res) => {
  try {
    const token = req.params.token;
    const schema = z.object({
      eventType: z.enum([
        "copy",
        "paste",
        "tab_hidden",
        "tab_visible",
        "window_blur",
        "fullscreen_enter",
        "fullscreen_exit",
      ]),
      questionId: z.number().int().nullable().optional(),
      details: z.string().max(300).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid integrity event." });
    }

    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.sessionToken, token))
      .limit(1);

    if (!sessionRow || sessionRow.status !== "in_progress") {
      return res.json({ recorded: false });
    }

    await db.insert(integrityEvents).values({
      sessionId: sessionRow.id,
      candidateId: sessionRow.candidateId,
      interviewId: sessionRow.interviewId,
      questionId: parsed.data.questionId ?? null,
      eventType: parsed.data.eventType,
      details: parsed.data.details ?? null,
      occurredAt: new Date(),
    });

    return res.status(201).json({ recorded: true });
  } catch (err) {
    console.error("Integrity event error:", err);
    return res.status(500).json({ error: "Failed to log session event." });
  }
});

router.post("/session/:token/submit", async (req, res) => {
  try {
    const token = req.params.token;
    const [sessionRow] = await db
      .select()
      .from(candidateSessions)
      .where(eq(candidateSessions.sessionToken, token))
      .limit(1);

    if (!sessionRow) {
      return res.status(404).json({ error: "Session not found." });
    }

    if (
      sessionRow.status === "submitted" ||
      sessionRow.status === "evaluated"
    ) {
      return res.json({ status: sessionRow.status, alreadySubmitted: true });
    }

    const now = new Date();

    const [interview] = await db
      .select()
      .from(interviews)
      .where(eq(interviews.id, sessionRow.interviewId))
      .limit(1);

    const questions = await db
      .select()
      .from(interviewQuestions)
      .where(eq(interviewQuestions.interviewId, sessionRow.interviewId))
      .orderBy(asc(interviewQuestions.orderIndex));

    const existingAnswers = await db
      .select()
      .from(answers)
      .where(eq(answers.sessionId, sessionRow.id));

    for (const q of questions) {
      const hasPrimary = existingAnswers.some(
        (a) => a.questionId === q.id && !a.isFollowUp
      );
      if (!hasPrimary) {
        await db.insert(answers).values({
          sessionId: sessionRow.id,
          questionId: q.id,
          isFollowUp: false,
          responseText: "",
          wordCount: 0,
          startedAt: now,
          savedAt: now,
          submittedAt: now,
        });
      }
    }

    await db
      .update(answers)
      .set({ submittedAt: now })
      .where(eq(answers.sessionId, sessionRow.id));

    await db
      .update(candidateSessions)
      .set({ status: "submitted", submittedAt: now })
      .where(eq(candidateSessions.id, sessionRow.id));

    await db.insert(integrityEvents).values({
      sessionId: sessionRow.id,
      candidateId: sessionRow.candidateId,
      interviewId: sessionRow.interviewId,
      questionId: null,
      eventType: "session_submitted",
      details: "Candidate submitted written interview responses",
      occurredAt: now,
    });

    try {
      const allAnswers = await db
        .select()
        .from(answers)
        .where(eq(answers.sessionId, sessionRow.id))
        .orderBy(asc(answers.id));

      const qMap = new Map(questions.map((q) => [q.id, q]));

      const evalResult = await evaluateCandidateSession({
        jobTitle: interview.title,
        experienceLevel: interview.experienceLevel,
        interviewRequirements: interview.interviewRequirements,
        requiredSkills: interview.requiredSkills,
        rubricWeights: interview.rubricWeights,
        answers: allAnswers.map((a) => {
          const q = qMap.get(a.questionId);
          return {
            answerId: a.id,
            questionId: a.questionId,
            questionPrompt: a.isFollowUp
              ? a.followUpPrompt || "Follow-up Question"
              : q?.prompt || "Question",
            skillTag: q?.skillTag || "General",
            expectedCriteria:
              q?.expectedCriteria || "Clear technical reasoning.",
            isFollowUp: a.isFollowUp,
            responseText: a.responseText,
          };
        }),
      });

      await db.insert(aiEvaluations).values({
        sessionId: sessionRow.id,
        overallScore: evalResult.overallScore,
        rubricBreakdown: interview.rubricWeights,
        questionEvaluations: evalResult.questionEvaluations,
        summaryExplanation: evalResult.summaryExplanation,
        strengths: evalResult.strengths,
        areasForImprovement: evalResult.areasForImprovement,
        evaluationMode: evalResult.evaluationMode,
        modelUsed: evalResult.modelUsed,
      });

      await db
        .update(candidateSessions)
        .set({ status: "evaluated", evaluationError: null })
        .where(eq(candidateSessions.id, sessionRow.id));
    } catch (evalErr) {
      console.error("Post-submit evaluation failed:", evalErr);
      await db
        .update(candidateSessions)
        .set({
          evaluationError:
            evalErr instanceof Error ? evalErr.message : "Evaluation error",
        })
        .where(eq(candidateSessions.id, sessionRow.id));
    }

    return res.json({ ok: true, submittedAt: now });
  } catch (err) {
    console.error("Submit interview error:", err);
    return res.status(500).json({ error: "Failed to submit interview." });
  }
});

export default router;

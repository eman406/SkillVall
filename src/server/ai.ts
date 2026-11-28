import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import type { QuestionEvaluationItem, RubricWeights } from "../db/schema.ts";

const GEMINI_MODEL = "gemini-4-hydrogen";
const FALLBACK_GEMINI_MODEL = "gemini-3.1-flash-lite";

function isTransientHighDemandError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("high demand")
  ) {
    return "The Gemini AI model is temporarily experiencing high demand (503). Please try again in a moment or use Demo Mode templates.";
  }
  return raw || "AI request failed.";
}

async function generateWithFallback(
  ai: GoogleGenAI,
  requestFactory: (model: string) => Promise<{ text?: string }>
): Promise<{ text: string; modelUsed: string }> {
  const attempts = [
    { model: GEMINI_MODEL, delayMs: 0 },
    { model: GEMINI_MODEL, delayMs: 800 },
    { model: FALLBACK_GEMINI_MODEL, delayMs: 400 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      const response = await requestFactory(attempt.model);
      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        throw new Error(`Empty response returned from ${attempt.model}.`);
      }
      return { text: rawText, modelUsed: attempt.model };
    } catch (err) {
      lastError = err;
      if (!isTransientHighDemandError(err)) {
        throw err;
      }
      console.warn(
        `Transient AI demand error on ${attempt.model}, retrying/falling back:`,
        err instanceof Error ? err.message : err
      );
    }
  }
  throw lastError;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function getAiStatus() {
  const configured = Boolean(getGeminiClient());
  return {
    aiConfigured: configured,
    modelName: configured ? GEMINI_MODEL : "unavailable",
  };
}

// ---------- Zod Validation Schemas ----------

const GeneratedQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        questionType: z.enum(["technical", "competency"]),
        prompt: z.string().min(15),
        skillTag: z.string().min(2),
        expectedCriteria: z.string().min(15),
      })
    )
    .min(1),
});

export type GeneratedQuestionDraft = z.infer<
  typeof GeneratedQuestionsSchema
>["questions"][number];

const FollowUpDecisionSchema = z.object({
  shouldAskFollowUp: z.boolean(),
  followUpQuestion: z.string().nullable(),
  rationale: z.string(),
});

const EvaluationResponseSchema = z.object({
  questionEvaluations: z.array(
    z.object({
      answerId: z.number().int(),
      technicalAccuracy: z.number().min(0).max(100),
      relevance: z.number().min(0).max(100),
      completeness: z.number().min(0).max(100),
      conceptualUnderstanding: z.number().min(0).max(100),
      explanation: z.string().min(10),
      evidenceQuote: z.string(),
      strengths: z.array(z.string()),
      improvements: z.array(z.string()),
    })
  ),
  summaryExplanation: z.string().min(20),
  strengths: z.array(z.string()).min(1),
  areasForImprovement: z.array(z.string()).min(1),
});

// ---------- 1. Question Generation ----------

export async function generateInterviewQuestions(params: {
  title: string;
  jobDescription: string;
  requiredSkills: string[];
  experienceLevel: string;
  questionCount: number;
  useDemoMode?: boolean;
}): Promise<{
  questions: GeneratedQuestionDraft[];
  mode: "live_ai" | "demo_mode";
}> {
  const ai = getGeminiClient();

  if (!ai) {
    if (params.useDemoMode) {
      return {
        questions: buildDemoQuestions(params),
        mode: "demo_mode",
      };
    }
    throw new Error(
      "GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY or explicitly choose Demo Mode to generate sample templates."
    );
  }

  try {
    const { text: rawText } = await generateWithFallback(ai, (model) =>
      ai.models.generateContent({
        model,
        contents: `Create exactly ${params.questionCount} written interview questions for:
Job Title: ${params.title}
Experience Level: ${params.experienceLevel}
Required Skills: ${params.requiredSkills.join(", ")}
Job Description:
${params.jobDescription}

Include a balanced mix of "technical" and "competency" questions calibrated to ${params.experienceLevel} level.
Focus on written explanation, reasoning, debugging methodology, architecture trade-offs, and applied scenarios (no coding IDE required).`,
        config: {
          systemInstruction:
            "You are an expert technical and competency assessment designer for SkillVal. Return structured, unambiguous written interview questions.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionType: {
                      type: Type.STRING,
                      description: "Either 'technical' or 'competency'.",
                    },
                    prompt: {
                      type: Type.STRING,
                      description: "Clear written interview question prompt.",
                    },
                    skillTag: {
                      type: Type.STRING,
                      description: "Specific skill or competency assessed.",
                    },
                    expectedCriteria: {
                      type: Type.STRING,
                      description:
                        "Concise rubric criteria describing what a strong response demonstrates.",
                    },
                  },
                  required: [
                    "questionType",
                    "prompt",
                    "skillTag",
                    "expectedCriteria",
                  ],
                },
              },
            },
            required: ["questions"],
          },
        },
      })
    );

    const parsed = GeneratedQuestionsSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      throw new Error("AI response did not match the expected question schema.");
    }

    return {
      questions: parsed.data.questions.slice(0, params.questionCount),
      mode: "live_ai",
    };
  } catch (err) {
    console.error("Gemini question generation error:", err);
    throw new Error(formatGeminiError(err));
  }
}

// ---------- 2. Adaptive Follow-Up Question Generation ----------

export async function generateAdaptiveFollowUp(params: {
  jobTitle: string;
  requiredSkills: string[];
  experienceLevel: string;
  originalQuestion: string;
  expectedCriteria: string;
  candidateResponse: string;
}): Promise<{
  shouldAskFollowUp: boolean;
  followUpQuestion: string | null;
  mode: "live_ai" | "unavailable";
}> {
  const words = params.candidateResponse.trim().split(/\s+/).filter(Boolean);
  if (words.length < 5) {
    return {
      shouldAskFollowUp: false,
      followUpQuestion: null,
      mode: "live_ai",
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      shouldAskFollowUp: false,
      followUpQuestion: null,
      mode: "unavailable",
    };
  }

  try {
    const { text: rawText } = await generateWithFallback(ai, (model) =>
      ai.models.generateContent({
        model,
        contents: `Role: ${params.jobTitle} (${params.experienceLevel})
Skills: ${params.requiredSkills.join(", ")}
Original Question: ${params.originalQuestion}
Assessment Criteria: ${params.expectedCriteria}
Candidate Response:
${params.candidateResponse}`,
        config: {
          systemInstruction:
            "You are conducting a structured written interview for SkillVal. Review the candidate's response to determine whether ONE concise (1-2 sentence) follow-up question would meaningfully clarify a vague point, probe trade-offs, or verify deeper understanding directly relevant to the job requirements. If the response is already thorough and clear, set shouldAskFollowUp to false and followUpQuestion to null.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              shouldAskFollowUp: { type: Type.BOOLEAN },
              followUpQuestion: { type: Type.STRING, nullable: true },
              rationale: { type: Type.STRING },
            },
            required: ["shouldAskFollowUp", "followUpQuestion", "rationale"],
          },
        },
      })
    );

    const parsed = FollowUpDecisionSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return { shouldAskFollowUp: false, followUpQuestion: null, mode: "live_ai" };
    }

    return {
      shouldAskFollowUp:
        parsed.data.shouldAskFollowUp && Boolean(parsed.data.followUpQuestion),
      followUpQuestion: parsed.data.followUpQuestion,
      mode: "live_ai",
    };
  } catch (err) {
    console.error("Gemini follow-up error:", err);
    return {
      shouldAskFollowUp: false,
      followUpQuestion: null,
      mode: "unavailable",
    };
  }
}

// ---------- 3. Answer & Competency Evaluation ----------

export interface EvaluableAnswerInput {
  answerId: number;
  questionId: number;
  questionPrompt: string;
  skillTag: string;
  expectedCriteria: string;
  isFollowUp: boolean;
  responseText: string;
}

export async function evaluateCandidateSession(params: {
  jobTitle: string;
  experienceLevel: string;
  requiredSkills: string[];
  rubricWeights: RubricWeights;
  answers: EvaluableAnswerInput[];
  useDemoMode?: boolean;
}): Promise<{
  overallScore: number;
  questionEvaluations: QuestionEvaluationItem[];
  summaryExplanation: string;
  strengths: string[];
  areasForImprovement: string[];
  evaluationMode: "live_ai" | "demo_mode";
  modelUsed: string;
}> {
  const ai = getGeminiClient();

  if (!ai) {
    if (params.useDemoMode) {
      return buildDemoEvaluation(params);
    }
    throw new Error(
      "GEMINI_API_KEY is not configured. Configure GEMINI_API_KEY in Settings > Secrets or choose explicit Demo Mode evaluation on the report."
    );
  }

  try {
    const { text: rawText, modelUsed } = await generateWithFallback(
      ai,
      (model) =>
        ai.models.generateContent({
          model,
          contents: `Role: ${params.jobTitle} (${params.experienceLevel})
Required Skills: ${params.requiredSkills.join(", ")}

Rubric Weights:
- Technical Accuracy: ${params.rubricWeights.technicalAccuracy}%
- Relevance: ${params.rubricWeights.relevance}%
- Completeness: ${params.rubricWeights.completeness}%
- Conceptual Understanding: ${params.rubricWeights.conceptualUnderstanding}%

Submitted Written Responses:
${params.answers
  .map(
    (a, idx) => `--- Item ${idx + 1} (answerId: ${a.answerId}, ${
      a.isFollowUp ? "Follow-up" : "Primary"
    }, Skill: ${a.skillTag}) ---
Question: ${a.questionPrompt}
Criteria: ${a.expectedCriteria}
Candidate Answer:
${a.responseText.trim() || "(No response submitted)"}`
  )
  .join("\n\n")}`,
          config: {
            systemInstruction: `You are an objective competency evaluator for SkillVal.
Evaluate each candidate response strictly against the question prompt, assessment criteria, and role requirements.
FAIRNESS & EVIDENCE RULES:
1. Ground every score and comment directly in what the candidate actually wrote.
2. Include a brief verbatim quote from the candidate's response in evidenceQuote (or "(No response submitted)" if blank).
3. Do not fabricate claims or skills unsupported by the written response.
4. Do not evaluate candidates based on personal characteristics, demographics, or unrelated attributes.
5. Score each criterion from 0 to 100. Keep explanations clear, specific, and supportive of human recruiter review.`,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questionEvaluations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      answerId: { type: Type.INTEGER },
                      technicalAccuracy: { type: Type.NUMBER },
                      relevance: { type: Type.NUMBER },
                      completeness: { type: Type.NUMBER },
                      conceptualUnderstanding: { type: Type.NUMBER },
                      explanation: { type: Type.STRING },
                      evidenceQuote: { type: Type.STRING },
                      strengths: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      improvements: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: [
                      "answerId",
                      "technicalAccuracy",
                      "relevance",
                      "completeness",
                      "conceptualUnderstanding",
                      "explanation",
                      "evidenceQuote",
                      "strengths",
                      "improvements",
                    ],
                  },
                },
                summaryExplanation: { type: Type.STRING },
                strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                areasForImprovement: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                "questionEvaluations",
                "summaryExplanation",
                "strengths",
                "areasForImprovement",
              ],
            },
          },
        })
    );

    const parsed = EvaluationResponseSchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      throw new Error("Gemini evaluation output failed schema validation.");
    }

    const answerMap = new Map(params.answers.map((a) => [a.answerId, a]));
    const w = params.rubricWeights;

    const questionEvaluations: QuestionEvaluationItem[] =
      parsed.data.questionEvaluations.map((ev) => {
        const src = answerMap.get(ev.answerId);
        const weighted = Math.round(
          (ev.technicalAccuracy * w.technicalAccuracy +
            ev.relevance * w.relevance +
            ev.completeness * w.completeness +
            ev.conceptualUnderstanding * w.conceptualUnderstanding) /
            100
        );
        return {
          answerId: ev.answerId,
          questionId: src?.questionId ?? 0,
          questionPrompt: src?.questionPrompt ?? "Interview Question",
          isFollowUp: src?.isFollowUp ?? false,
          score: Math.max(0, Math.min(100, weighted)),
          technicalAccuracy: Math.max(
            0,
            Math.min(100, Math.round(ev.technicalAccuracy))
          ),
          relevance: Math.max(0, Math.min(100, Math.round(ev.relevance))),
          completeness: Math.max(
            0,
            Math.min(100, Math.round(ev.completeness))
          ),
          conceptualUnderstanding: Math.max(
            0,
            Math.min(100, Math.round(ev.conceptualUnderstanding))
          ),
          explanation: ev.explanation,
          evidenceQuote: ev.evidenceQuote,
          strengths: ev.strengths,
          improvements: ev.improvements,
        };
      });

    const overallScore =
      questionEvaluations.length > 0
        ? Math.round(
            questionEvaluations.reduce((acc, q) => acc + q.score, 0) /
              questionEvaluations.length
          )
        : 0;

    return {
      overallScore,
      questionEvaluations,
      summaryExplanation: parsed.data.summaryExplanation,
      strengths: parsed.data.strengths,
      areasForImprovement: parsed.data.areasForImprovement,
      evaluationMode: "live_ai",
      modelUsed,
    };
  } catch (err) {
    console.error("Gemini evaluation error:", err);
    throw new Error(formatGeminiError(err));
  }
}

// ---------- Explicit Demo Mode Helpers (Only when explicitly requested by user) ----------

function buildDemoQuestions(params: {
  title: string;
  requiredSkills: string[];
  experienceLevel: string;
  questionCount: number;
}): GeneratedQuestionDraft[] {
  const skills =
    params.requiredSkills.length > 0
      ? params.requiredSkills
      : ["Problem Solving", "System Design", "Collaboration"];

  const templates: GeneratedQuestionDraft[] = [
    {
      questionType: "technical",
      skillTag: skills[0],
      prompt: `[Demo Template] For a ${params.experienceLevel} ${params.title} role, describe how you design, validate, and maintain a reliable workflow involving ${skills[0]}. Which edge cases and trade-offs do you evaluate first?`,
      expectedCriteria: `Demonstrates applied knowledge of ${skills[0]}, identifies edge cases, and explains architectural trade-offs.`,
    },
    {
      questionType: "competency",
      skillTag: "Root Cause Analysis",
      prompt: `[Demo Template] Describe a difficult technical or operational issue you diagnosed in a recent project. How did you isolate the root cause, align with stakeholders, and prevent recurrence?`,
      expectedCriteria: `Demonstrates structured troubleshooting, clear communication, and durable prevention.`,
    },
    {
      questionType: "technical",
      skillTag: skills[1] ?? skills[0],
      prompt: `[Demo Template] Suppose a system relying on ${skills[1] ?? skills[0]} degrades under increased load or changing requirements. How would you diagnose bottlenecks and choose between immediate mitigation and refactoring?`,
      expectedCriteria: `Explains diagnostic signals, measurement criteria, and balanced mitigation decisions.`,
    },
    {
      questionType: "competency",
      skillTag: "Decision-Making Under Ambiguity",
      prompt: `[Demo Template] Tell us about a time you made an architectural or product trade-off with incomplete information. How did you communicate risks and evaluate the outcome?`,
      expectedCriteria: `Articulates risks, trade-offs, and objective post-implementation reflection.`,
    },
    {
      questionType: "technical",
      skillTag: skills[2] ?? skills[0],
      prompt: `[Demo Template] What practices do you rely on to verify correctness, security, and maintainability when working with ${skills[2] ?? skills[0]} in a collaborative team?`,
      expectedCriteria: `Covers verification, testing, input validation, and collaborative code review practices.`,
    },
  ];

  const out: GeneratedQuestionDraft[] = [];
  for (let i = 0; i < params.questionCount; i++) {
    out.push(templates[i % templates.length]);
  }
  return out;
}

function buildDemoEvaluation(params: {
  jobTitle: string;
  experienceLevel: string;
  requiredSkills: string[];
  rubricWeights: RubricWeights;
  answers: EvaluableAnswerInput[];
}) {
  const w = params.rubricWeights;
  const skillTokens = params.requiredSkills.map((s) => s.toLowerCase());

  const questionEvaluations: QuestionEvaluationItem[] = params.answers.map(
    (ans) => {
      const text = ans.responseText.trim();
      const words = text.split(/\s+/).filter(Boolean);
      const wordCount = words.length;
      const lower = text.toLowerCase();

      if (wordCount === 0) {
        return {
          answerId: ans.answerId,
          questionId: ans.questionId,
          questionPrompt: ans.questionPrompt,
          isFollowUp: ans.isFollowUp,
          score: 0,
          technicalAccuracy: 0,
          relevance: 0,
          completeness: 0,
          conceptualUnderstanding: 0,
          explanation: "[Explicit Demo Mode] No written response was submitted.",
          evidenceQuote: "(No response submitted)",
          strengths: [],
          improvements: ["Provide a written explanation addressing the prompt."],
        };
      }

      const criteriaWords = ans.expectedCriteria
        .toLowerCase()
        .split(/\W+/)
        .filter((t) => t.length > 4);
      const matchedCriteria = criteriaWords.filter((cw) =>
        lower.includes(cw)
      ).length;
      const matchedSkills = skillTokens.filter((sk) =>
        lower.includes(sk)
      ).length;

      const depthFactor = Math.min(1, wordCount / 85);
      const signalBoost = Math.min(20, matchedCriteria * 4 + matchedSkills * 6);

      const technicalAccuracy = Math.min(
        92,
        Math.round(42 + depthFactor * 30 + signalBoost)
      );
      const relevance = Math.min(
        95,
        Math.round(48 + depthFactor * 28 + Math.min(18, matchedCriteria * 5))
      );
      const completeness = Math.min(
        90,
        Math.round(35 + Math.min(1, wordCount / 100) * 45 + matchedSkills * 4)
      );
      const conceptualUnderstanding = Math.min(
        92,
        Math.round(44 + depthFactor * 30 + signalBoost * 0.8)
      );

      const score = Math.round(
        (technicalAccuracy * w.technicalAccuracy +
          relevance * w.relevance +
          completeness * w.completeness +
          conceptualUnderstanding * w.conceptualUnderstanding) /
          100
      );

      const snippet =
        words.slice(0, 22).join(" ") + (words.length > 22 ? "..." : "");

      return {
        answerId: ans.answerId,
        questionId: ans.questionId,
        questionPrompt: ans.questionPrompt,
        isFollowUp: ans.isFollowUp,
        score,
        technicalAccuracy,
        relevance,
        completeness,
        conceptualUnderstanding,
        explanation: `[Explicit Demo Mode] Deterministic heuristic summary based on ${wordCount} words and ${matchedCriteria} criteria alignments. Configure GEMINI_API_KEY for semantic AI reasoning.`,
        evidenceQuote: `"${snippet}"`,
        strengths:
          wordCount >= 35
            ? ["Provided a structured written response with supporting context."]
            : ["Submitted a concise response addressing the prompt."],
        improvements:
          wordCount < 50
            ? ["Expand on concrete steps, trade-offs, and validation criteria."]
            : ["Human review recommended to verify depth of technical examples."],
      };
    }
  );

  const overallScore =
    questionEvaluations.length > 0
      ? Math.round(
          questionEvaluations.reduce((sum, q) => sum + q.score, 0) /
            questionEvaluations.length
        )
      : 0;

  return {
    overallScore,
    questionEvaluations,
    summaryExplanation: `[Explicit Demo Mode — Triggered Manually Without GEMINI_API_KEY] Deterministic heuristic review across ${questionEvaluations.length} items for ${params.jobTitle} (${params.experienceLevel}). Recruiter verification required.`,
    strengths: [
      `Completed ${
        questionEvaluations.filter((q) => q.score > 0).length
      } of ${questionEvaluations.length} assessment prompts.`,
      "All responses preserved verbatim for recruiter evaluation.",
    ],
    areasForImprovement: [
      "Enable GEMINI_API_KEY in environment secrets for semantic AI scoring.",
      "Review individual answers directly for technical depth and specificity.",
    ],
    evaluationMode: "demo_mode" as const,
    modelUsed: "explicit-demo-heuristic-v1",
  };
}

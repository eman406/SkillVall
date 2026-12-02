import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { z } from "zod";
import type { QuestionEvaluationItem, RubricWeights } from "../db/schema.ts";

const GEMINI_MODEL = "gemini-4-hydrogen";
const FALLBACK_GEMINI_MODEL = "gemini-3.1-flash-lite";

function isRetryableGeminiError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("504") ||
    msg.includes("500") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("empty response") ||
    msg.includes("fetch failed") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("failed schema validation") ||
    msg.includes("did not match the expected") ||
    msg.includes("unexpected token") ||
    msg.includes("json")
  );
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand")
  ) {
    return "The Gemini AI model is temporarily experiencing high demand (503). Please try again in a moment or use Demo Mode.";
  }
  if (lower.includes("429") || lower.includes("resource_exhausted")) {
    return "Gemini API rate limit temporarily reached (429). Please wait a moment and try again or use Demo Mode.";
  }
  return raw || "AI request failed.";
}

function parseGeminiJson(rawText: string): unknown {
  let cleaned = rawText.trim();
  // Strip optional markdown code fences if a fallback model adds them
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Model returned non-JSON output.");
  }
}

async function generateWithFallback<T>(
  _ai: GoogleGenAI,
  requestFactory: (model: string) => Promise<{ text?: string }>,
  parseAndValidate: (rawText: string) => T
): Promise<{ data: T; modelUsed: string }> {
  const attempts = [
    { model: GEMINI_MODEL, delayMs: 0 },
    { model: GEMINI_MODEL, delayMs: 1200 },
    { model: FALLBACK_GEMINI_MODEL, delayMs: 600 },
    { model: FALLBACK_GEMINI_MODEL, delayMs: 1800 },
    { model: GEMINI_MODEL, delayMs: 2500 },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      const jitter = Math.floor(Math.random() * 250);
      await new Promise((r) => setTimeout(r, attempt.delayMs + jitter));
    }
    try {
      const response = await requestFactory(attempt.model);
      const rawText = (response.text ?? "").trim();
      if (!rawText) {
        throw new Error(`Empty response returned from ${attempt.model}.`);
      }
      const data = parseAndValidate(rawText);
      return { data, modelUsed: attempt.model };
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err) || i === attempts.length - 1) {
        throw err;
      }
      console.warn(
        `Retryable Gemini error on ${attempt.model} (attempt ${i + 1}/${attempts.length}):`,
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

function normalizeQuestionType(val: unknown): "technical" | "competency" {
  return String(val ?? "")
    .toLowerCase()
    .includes("comp")
    ? "competency"
    : "technical";
}

const GeneratedQuestionsSchema = z.object({
  questions: z
    .array(
      z.object({
        questionType: z
          .union([z.string(), z.undefined()])
          .transform((v) => normalizeQuestionType(v)),
        prompt: z.string().trim().min(5),
        skillTag: z
          .string()
          .trim()
          .nullish()
          .transform((v) => (v && v.length >= 2 ? v : "General Competency")),
        expectedCriteria: z
          .string()
          .trim()
          .nullish()
          .transform((v) =>
            v && v.length >= 5
              ? v
              : "Clear reasoning, technical accuracy, and structured explanation."
          ),
      })
    )
    .min(1),
});

export type GeneratedQuestionDraft = {
  questionType: "technical" | "competency";
  prompt: string;
  skillTag: string;
  expectedCriteria: string;
};

const FollowUpDecisionSchema = z.object({
  shouldAskFollowUp: z.coerce.boolean(),
  followUpQuestion: z.string().nullish().transform((v) => v?.trim() || null),
  rationale: z.string().nullish().transform((v) => v?.trim() || ""),
});

const EvaluationItemRawSchema = z.object({
  answerId: z.coerce.number().optional(),
  technicalAccuracy: z.coerce.number().catch(0),
  relevance: z.coerce.number().catch(0),
  completeness: z.coerce.number().catch(0),
  conceptualUnderstanding: z.coerce.number().catch(0),
  explanation: z
    .string()
    .nullish()
    .transform((v) => v?.trim() || "Evaluated against role rubric criteria."),
  evidenceQuote: z
    .string()
    .nullish()
    .transform((v) => v?.trim() || "(No verbatim quote cited)"),
  strengths: z
    .array(z.string().trim())
    .nullish()
    .transform((arr) => (arr || []).filter(Boolean)),
  improvements: z
    .array(z.string().trim())
    .nullish()
    .transform((arr) => (arr || []).filter(Boolean)),
});

const EvaluationResponseSchema = z.object({
  questionEvaluations: z.array(EvaluationItemRawSchema).default([]),
  summaryExplanation: z
    .string()
    .nullish()
    .transform(
      (v) =>
        v?.trim() ||
        "Candidate responses were evaluated against the configured role rubric."
    ),
  strengths: z
    .array(z.string().trim())
    .nullish()
    .transform((arr) => (arr || []).filter(Boolean)),
  areasForImprovement: z
    .array(z.string().trim())
    .nullish()
    .transform((arr) => (arr || []).filter(Boolean)),
});

function clampScore(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

// ---------- 1. Question Generation ----------

export async function generateInterviewQuestions(params: {
  title: string;
  jobDescription: string;
  interviewRequirements?: string;
  requiredSkills: string[];
  experienceLevel: string;
  questionDifficulty?: string;
  scenarioPreference?: string;
  questionCount: number;
  variationSeed?: string;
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

  const difficulty = params.questionDifficulty || "standard";
  const scenarioMode = params.scenarioPreference || "scenario_focused";
  const scenarioGuidance =
    scenarioMode === "scenario_focused"
      ? "Prioritize realistic, scenario-based applied prompts (production incidents, trade-off decisions, debugging ambiguous symptoms, design constraints, stakeholder conflicts) instead of textbook definitions or generic recall questions."
      : "Combine applied scenario-based prompts with structured conceptual reasoning questions that probe real understanding beyond definitions.";

  try {
    const { data: validated } = await generateWithFallback(
      ai,
      (model) =>
        ai.models.generateContent({
          model,
          contents: `Create exactly ${params.questionCount} written interview questions for:
Job Title: ${params.title}
Experience Level: ${params.experienceLevel}
Question Difficulty / Competency Depth: ${difficulty}
Scenario Preference: ${scenarioMode}
Required Skills: ${params.requiredSkills.join(", ")}
Job Description:
${params.jobDescription}
${
  params.interviewRequirements?.trim()
    ? `\nSpecific Interview Requirements:\n${params.interviewRequirements.trim()}\n`
    : ""
}${
  params.variationSeed
    ? `\nVariation Directive (${params.variationSeed}): Generate fresh, distinct scenarios and angles rather than generic boilerplate prompts.\n`
    : ""
}
Include a balanced mix of "technical" and "competency" questions calibrated to ${params.experienceLevel} experience and ${difficulty} difficulty.
${scenarioGuidance}
All prompts must be answerable via thoughtful written explanation (no coding IDE required).`,
          config: {
            ...(model === GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction:
              "You are an expert technical and competency assessment designer for SkillVal. Design authentic, scenario-driven written interview questions that reveal real practical reasoning and judgment rather than rote memorization.",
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
                        description:
                          "Clear scenario-based written interview question prompt.",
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
        }),
      (rawText) => {
        const parsed = GeneratedQuestionsSchema.safeParse(
          parseGeminiJson(rawText)
        );
        if (!parsed.success) {
          throw new Error(
            "AI response did not match the expected question schema."
          );
        }
        return parsed.data;
      }
    );

    return {
      questions: validated.questions.slice(0, params.questionCount),
      mode: "live_ai",
    };
  } catch (err) {
    console.error("Gemini question generation error:", err);
    throw new Error(formatGeminiError(err));
  }
}

export async function generateQuestionVariation(params: {
  title: string;
  jobDescription: string;
  interviewRequirements?: string;
  requiredSkills: string[];
  experienceLevel: string;
  questionDifficulty?: string;
  scenarioPreference?: string;
  currentPrompt: string;
  questionType: "technical" | "competency";
  skillTag: string;
  useDemoMode?: boolean;
}): Promise<{
  question: GeneratedQuestionDraft;
  mode: "live_ai" | "demo_mode";
}> {
  const ai = getGeminiClient();

  if (!ai) {
    if (params.useDemoMode) {
      const variants = buildDemoQuestions({
        title: params.title,
        interviewRequirements: params.interviewRequirements,
        requiredSkills: [params.skillTag, ...params.requiredSkills],
        experienceLevel: params.experienceLevel,
        questionDifficulty: params.questionDifficulty,
        scenarioPreference: params.scenarioPreference,
        questionCount: 3,
        variationOffset: Math.floor(Math.random() * 4) + 1,
      });
      const candidate =
        variants.find((v) => v.prompt !== params.currentPrompt) || variants[0];
      return {
        question: {
          questionType: params.questionType,
          skillTag: params.skillTag,
          prompt: candidate.prompt,
          expectedCriteria: candidate.expectedCriteria,
        },
        mode: "demo_mode",
      };
    }
    throw new Error(
      "GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY or choose Demo Mode."
    );
  }

  try {
    const { data: validated } = await generateWithFallback(
      ai,
      (model) =>
        ai.models.generateContent({
          model,
          contents: `Generate ONE alternative scenario-based written interview question for:
Job Title: ${params.title}
Experience Level: ${params.experienceLevel}
Question Difficulty: ${params.questionDifficulty || "standard"}
Question Type: ${params.questionType}
Target Skill Tag: ${params.skillTag}
${
  params.interviewRequirements?.trim()
    ? `Interview Requirements: ${params.interviewRequirements.trim()}\n`
    : ""
}
Existing Question to Replace (do NOT repeat the same scenario):
${params.currentPrompt}

Create a distinctly different real-world scenario assessing the same competency (${params.skillTag}) at comparable rigor.`,
          config: {
            ...(model === GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction:
              "You are an expert assessment designer for SkillVal. Return one alternative scenario-based written interview question inside the questions array.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      questionType: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                      skillTag: { type: Type.STRING },
                      expectedCriteria: { type: Type.STRING },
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
        }),
      (rawText) => {
        const parsed = GeneratedQuestionsSchema.safeParse(
          parseGeminiJson(rawText)
        );
        if (!parsed.success || parsed.data.questions.length === 0) {
          throw new Error(
            "AI response did not match the expected question schema."
          );
        }
        return parsed.data;
      }
    );

    return {
      question: {
        ...validated.questions[0],
        questionType: params.questionType,
      },
      mode: "live_ai",
    };
  } catch (err) {
    console.error("Gemini variation error:", err);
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
    const { data: decision } = await generateWithFallback(
      ai,
      (model) =>
        ai.models.generateContent({
          model,
          contents: `Role: ${params.jobTitle} (${params.experienceLevel})
Skills: ${params.requiredSkills.join(", ")}
Original Question: ${params.originalQuestion}
Assessment Criteria: ${params.expectedCriteria}
Candidate Response:
${params.candidateResponse}`,
          config: {
            ...(model === GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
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
        }),
      (rawText) => {
        const parsed = FollowUpDecisionSchema.safeParse(
          parseGeminiJson(rawText)
        );
        if (!parsed.success) {
          throw new Error("Follow-up decision failed schema validation.");
        }
        return parsed.data;
      }
    );

    return {
      shouldAskFollowUp:
        decision.shouldAskFollowUp && Boolean(decision.followUpQuestion),
      followUpQuestion: decision.followUpQuestion,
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
  interviewRequirements?: string;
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

  if (params.answers.length === 0) {
    return {
      overallScore: 0,
      questionEvaluations: [],
      summaryExplanation: "No written responses were submitted for evaluation.",
      strengths: ["Session submitted."],
      areasForImprovement: ["No written answers were recorded."],
      evaluationMode: "live_ai",
      modelUsed: GEMINI_MODEL,
    };
  }

  try {
    const { data: validated, modelUsed } = await generateWithFallback(
      ai,
      (model) =>
        ai.models.generateContent({
          model,
          contents: `Role: ${params.jobTitle} (${params.experienceLevel})
Required Skills: ${params.requiredSkills.join(", ")}
${
  params.interviewRequirements?.trim()
    ? `Interview Requirements: ${params.interviewRequirements.trim()}\n`
    : ""
}
Provide thorough, evidence-backed rubric explanations grounded in the candidate's written response.

Rubric Weights:
- Technical Accuracy: ${params.rubricWeights.technicalAccuracy}%
- Relevance: ${params.rubricWeights.relevance}%
- Completeness: ${params.rubricWeights.completeness}%
- Conceptual Understanding: ${params.rubricWeights.conceptualUnderstanding}%

Evaluate ALL ${params.answers.length} items below and return one item in questionEvaluations for each exact answerId listed.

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
            ...(model === GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            systemInstruction: `You are an objective competency evaluator for SkillVal.
Evaluate each candidate response strictly against the question prompt, assessment criteria, and role requirements.
FAIRNESS & EVIDENCE RULES:
1. Ground every score and comment directly in what the candidate actually wrote.
2. Include a brief verbatim quote from the candidate's response in evidenceQuote (or "(No response submitted)" if blank).
3. Do not fabricate claims or skills unsupported by the written response.
4. Do not evaluate candidates based on personal characteristics, demographics, or unrelated attributes.
5. Score each criterion from 0 to 100. Keep explanations clear, specific, and supportive of human recruiter review.
6. Always return valid JSON matching the schema, including non-empty strengths and areasForImprovement lists.`,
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
        }),
      (rawText) => {
        const jsonObj = parseGeminiJson(rawText);
        const parsed = EvaluationResponseSchema.safeParse(jsonObj);
        if (!parsed.success) {
          console.error(
            "Gemini evaluation Zod issues:",
            JSON.stringify(parsed.error.issues),
            "Raw snippet:",
            rawText.slice(0, 500)
          );
          throw new Error(
            "Gemini evaluation output failed schema validation."
          );
        }
        return parsed.data;
      }
    );

    const answerMap = new Map(params.answers.map((a) => [a.answerId, a]));
    const w = params.rubricWeights;
    const matchedIds = new Set<number>();

    const mappedItems: QuestionEvaluationItem[] = [];

    validated.questionEvaluations.forEach((ev, idx) => {
      const exactId =
        ev.answerId !== undefined ? Math.round(ev.answerId) : undefined;
      let src = exactId !== undefined ? answerMap.get(exactId) : undefined;
      if (!src && params.answers[idx] && !matchedIds.has(params.answers[idx].answerId)) {
        src = params.answers[idx];
      }
      if (!src) return;
      if (matchedIds.has(src.answerId)) return;
      matchedIds.add(src.answerId);

      const isBlank = src.responseText.trim().length === 0;
      const technicalAccuracy = isBlank ? 0 : clampScore(ev.technicalAccuracy);
      const relevance = isBlank ? 0 : clampScore(ev.relevance);
      const completeness = isBlank ? 0 : clampScore(ev.completeness);
      const conceptualUnderstanding = isBlank
        ? 0
        : clampScore(ev.conceptualUnderstanding);

      const weighted = Math.round(
        (technicalAccuracy * w.technicalAccuracy +
          relevance * w.relevance +
          completeness * w.completeness +
          conceptualUnderstanding * w.conceptualUnderstanding) /
          100
      );

      mappedItems.push({
        answerId: src.answerId,
        questionId: src.questionId,
        questionPrompt: src.questionPrompt,
        isFollowUp: src.isFollowUp,
        score: clampScore(weighted),
        technicalAccuracy,
        relevance,
        completeness,
        conceptualUnderstanding,
        explanation: isBlank
          ? "No written response was submitted for this prompt."
          : ev.explanation,
        evidenceQuote: isBlank ? "(No response submitted)" : ev.evidenceQuote,
        strengths: ev.strengths.length > 0 ? ev.strengths : [],
        improvements:
          ev.improvements.length > 0
            ? ev.improvements
            : isBlank
              ? ["Provide a written explanation addressing the prompt."]
              : [],
      });
    });

    // Guarantee every answer has an evaluation entry even if the model omitted a blank item
    for (const src of params.answers) {
      if (!matchedIds.has(src.answerId)) {
        const isBlank = src.responseText.trim().length === 0;
        mappedItems.push({
          answerId: src.answerId,
          questionId: src.questionId,
          questionPrompt: src.questionPrompt,
          isFollowUp: src.isFollowUp,
          score: 0,
          technicalAccuracy: 0,
          relevance: 0,
          completeness: 0,
          conceptualUnderstanding: 0,
          explanation: isBlank
            ? "No written response was submitted for this prompt."
            : "This response was not scored in the AI batch; recruiter review is recommended.",
          evidenceQuote: isBlank
            ? "(No response submitted)"
            : `"${src.responseText.trim().slice(0, 120)}"`,
          strengths: [],
          improvements: ["Review written response directly."],
        });
      }
    }

    const orderIndex = new Map(params.answers.map((a, i) => [a.answerId, i]));
    mappedItems.sort(
      (a, b) =>
        (orderIndex.get(a.answerId) ?? 0) - (orderIndex.get(b.answerId) ?? 0)
    );

    const overallScore =
      mappedItems.length > 0
        ? Math.round(
            mappedItems.reduce((acc, q) => acc + q.score, 0) /
              mappedItems.length
          )
        : 0;

    return {
      overallScore,
      questionEvaluations: mappedItems,
      summaryExplanation: validated.summaryExplanation,
      strengths:
        validated.strengths.length > 0
          ? validated.strengths
          : ["Written submission recorded for recruiter review."],
      areasForImprovement:
        validated.areasForImprovement.length > 0
          ? validated.areasForImprovement
          : ["Review individual question responses and follow-ups for depth."],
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
  interviewRequirements?: string;
  requiredSkills: string[];
  experienceLevel: string;
  questionDifficulty?: string;
  scenarioPreference?: string;
  questionCount: number;
  variationOffset?: number;
}): GeneratedQuestionDraft[] {
  const skills =
    params.requiredSkills.length > 0
      ? params.requiredSkills
      : ["Problem Solving", "System Design", "Collaboration"];
  const difficulty = params.questionDifficulty || "standard";
  const reqHint = params.interviewRequirements?.trim()
    ? ` Align your approach with: ${params.interviewRequirements.trim().slice(0, 120)}.`
    : "";

  const templates: GeneratedQuestionDraft[] = [
    {
      questionType: "technical",
      skillTag: skills[0],
      prompt: `[Demo Scenario · ${difficulty}] You join a ${params.experienceLevel} ${params.title} team where a core workflow using ${skills[0]} experiences intermittent failures during peak usage. Walk through how you would isolate the root cause, evaluate trade-offs between quick mitigation and structural fixes, and verify reliability.${reqHint}`,
      expectedCriteria: `Demonstrates structured ${skills[0]} troubleshooting, identifies edge cases, and justifies practical trade-offs.`,
    },
    {
      questionType: "competency",
      skillTag: "Root Cause & Stakeholder Alignment",
      prompt: `[Demo Scenario · ${difficulty}] Describe a situation where a technical or operational issue forced you to balance competing priorities under a tight deadline. How did you communicate constraints to stakeholders and prevent the issue from recurring?`,
      expectedCriteria: `Demonstrates structured diagnosis, transparent communication, and measurable prevention.`,
    },
    {
      questionType: "technical",
      skillTag: skills[1] ?? skills[0],
      prompt: `[Demo Scenario · ${difficulty}] A product requirement introduces 5x higher data volume to a component built with ${skills[1] ?? skills[0]}. Explain the failure modes you anticipate, what telemetry you would inspect first, and how you would redesign the workflow safely.`,
      expectedCriteria: `Identifies bottlenecks, observability signals, and scalable design decisions in ${skills[1] ?? skills[0]}.`,
    },
    {
      questionType: "competency",
      skillTag: "Decision-Making Under Ambiguity",
      prompt: `[Demo Scenario · ${difficulty}] Imagine you must recommend an architecture or process direction for ${params.title} while key requirements are still evolving. How would you document assumptions, keep options reversible, and validate your decision early?`,
      expectedCriteria: `Articulates risk management, reversible trade-offs, and evidence-driven validation.`,
    },
    {
      questionType: "technical",
      skillTag: skills[2] ?? skills[0],
      prompt: `[Demo Scenario · ${difficulty}] During a peer review of a critical change involving ${skills[2] ?? skills[0]}, you spot subtle security and maintainability risks right before release. How would you evaluate severity, verify correctness, and guide the fix constructively?`,
      expectedCriteria: `Covers verification rigor, security boundaries, and constructive team engineering standards.`,
    },
  ];

  const offset = params.variationOffset ?? 0;
  const out: GeneratedQuestionDraft[] = [];
  for (let i = 0; i < params.questionCount; i++) {
    out.push(templates[(i + offset) % templates.length]);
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

import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db/index.ts";
import {
  recruiters,
  rubricWeightsSchema,
  DEFAULT_RUBRIC_WEIGHTS,
} from "../../db/schema.ts";
import {
  createRecruiterSession,
  hashPassword,
  requireRecruiter,
  revokeRecruiterSession,
  verifyPassword,
  type AuthRequest,
} from "../auth.ts";
import { getAiStatus } from "../ai.ts";

const router = Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  email: z.string().trim().email("Valid email address is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  organization: z.string().trim().min(2, "Organization name is required"),
});

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

const settingsSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  organization: z.string().trim().min(2, "Organization is required"),
  defaultRubricWeights: rubricWeightsSchema,
});

function sanitizeRecruiter(r: {
  id: number;
  uid: string | null;
  fullName: string;
  email: string;
  organization: string;
  defaultRubricWeights: typeof DEFAULT_RUBRIC_WEIGHTS;
  createdAt: Date;
}) {
  return {
    id: r.id,
    uid: r.uid,
    fullName: r.fullName,
    email: r.email,
    organization: r.organization,
    defaultRubricWeights: r.defaultRubricWeights,
    createdAt: r.createdAt,
  };
}

router.post("/register", async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid input" });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const existing = await db
      .select()
      .from(recruiters)
      .where(eq(recruiters.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      return res
        .status(409)
        .json({ error: "An account with this email already exists." });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db
      .insert(recruiters)
      .values({
        fullName: parsed.data.fullName,
        email: normalizedEmail,
        passwordHash,
        organization: parsed.data.organization,
        defaultRubricWeights: DEFAULT_RUBRIC_WEIGHTS,
      })
      .returning();

    const token = await createRecruiterSession(created.id);
    return res.status(201).json({
      token,
      recruiter: sanitizeRecruiter(created),
      aiStatus: getAiStatus(),
    });
  } catch (err) {
    console.error("Register error:", err);
    return res.status(500).json({ error: "Failed to register account." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Email and password are required." });
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const [recruiter] = await db
      .select()
      .from(recruiters)
      .where(eq(recruiters.email, normalizedEmail))
      .limit(1);

    if (!recruiter || !recruiter.passwordHash) {
      return res.status(401).json({
        error:
          "Invalid email or password. If you signed up with Google, use Google Sign-In.",
      });
    }

    const valid = await verifyPassword(
      parsed.data.password,
      recruiter.passwordHash
    );
    if (!valid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = await createRecruiterSession(recruiter.id);
    return res.json({
      token,
      recruiter: sanitizeRecruiter(recruiter),
      aiStatus: getAiStatus(),
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Failed to sign in." });
  }
});

router.post("/logout", async (req, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer svs_")) {
    const rawToken = authHeader.slice("Bearer ".length).trim();
    await revokeRecruiterSession(rawToken).catch(() => {});
  }
  return res.json({ ok: true });
});

router.get("/me", requireRecruiter, async (req: AuthRequest, res) => {
  return res.json({
    recruiter: sanitizeRecruiter(req.recruiter!),
    aiStatus: getAiStatus(),
  });
});

router.patch("/settings", requireRecruiter, async (req: AuthRequest, res) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || "Invalid settings" });
    }

    const [updated] = await db
      .update(recruiters)
      .set({
        fullName: parsed.data.fullName,
        organization: parsed.data.organization,
        defaultRubricWeights: parsed.data.defaultRubricWeights,
      })
      .where(eq(recruiters.id, req.recruiter!.id))
      .returning();

    return res.json({
      recruiter: sanitizeRecruiter(updated),
      aiStatus: getAiStatus(),
    });
  } catch (err) {
    console.error("Settings update error:", err);
    return res.status(500).json({ error: "Failed to update settings." });
  }
});

export default router;

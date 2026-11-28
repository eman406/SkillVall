import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../db/index.ts";
import {
  recruiters,
  recruiterSessions,
  DEFAULT_RUBRIC_WEIGHTS,
} from "../db/schema.ts";
import { adminAuth } from "./firebase-admin.ts";

export interface AuthenticatedRecruiter {
  id: number;
  uid: string | null;
  fullName: string;
  email: string;
  organization: string;
  defaultRubricWeights: typeof DEFAULT_RUBRIC_WEIGHTS;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  recruiter?: AuthenticatedRecruiter;
  authKind?: "firebase" | "session";
  sessionTokenHash?: string;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export async function createRecruiterSession(
  recruiterId: number
): Promise<string> {
  const rawToken = "svs_" + crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);

  await db.insert(recruiterSessions).values({
    recruiterId,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

export async function revokeRecruiterSession(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db
    .delete(recruiterSessions)
    .where(eq(recruiterSessions.tokenHash, tokenHash));
}

export async function upsertFirebaseRecruiter(params: {
  uid: string;
  email: string;
  fullName?: string;
}): Promise<AuthenticatedRecruiter> {
  const normalizedEmail = params.email.toLowerCase();
  const displayName =
    params.fullName?.trim() || normalizedEmail.split("@")[0] || "Recruiter";

  const [existingByUid] = await db
    .select()
    .from(recruiters)
    .where(eq(recruiters.uid, params.uid))
    .limit(1);

  if (existingByUid) {
    return {
      id: existingByUid.id,
      uid: existingByUid.uid,
      fullName: existingByUid.fullName,
      email: existingByUid.email,
      organization: existingByUid.organization,
      defaultRubricWeights: existingByUid.defaultRubricWeights,
      createdAt: existingByUid.createdAt,
    };
  }

  const [existingByEmail] = await db
    .select()
    .from(recruiters)
    .where(eq(recruiters.email, normalizedEmail))
    .limit(1);

  if (existingByEmail) {
    const [updated] = await db
      .update(recruiters)
      .set({ uid: params.uid })
      .where(eq(recruiters.id, existingByEmail.id))
      .returning();

    return {
      id: updated.id,
      uid: updated.uid,
      fullName: updated.fullName,
      email: updated.email,
      organization: updated.organization,
      defaultRubricWeights: updated.defaultRubricWeights,
      createdAt: updated.createdAt,
    };
  }

  const [created] = await db
    .insert(recruiters)
    .values({
      uid: params.uid,
      fullName: displayName,
      email: normalizedEmail,
      organization: "SkillVal Workspace",
      defaultRubricWeights: DEFAULT_RUBRIC_WEIGHTS,
    })
    .onConflictDoUpdate({
      target: recruiters.uid,
      set: { email: normalizedEmail },
    })
    .returning();

  return {
    id: created.id,
    uid: created.uid,
    fullName: created.fullName,
    email: created.email,
    organization: created.organization,
    defaultRubricWeights: created.defaultRubricWeights,
    createdAt: created.createdAt,
  };
}

export async function requireRecruiter(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Authentication required. Please sign in." });
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ error: "Authentication token missing." });
  }

  try {
    if (token.startsWith("svs_")) {
      const tokenHash = hashToken(token);
      const [sessionRow] = await db
        .select()
        .from(recruiterSessions)
        .where(
          and(
            eq(recruiterSessions.tokenHash, tokenHash),
            gt(recruiterSessions.expiresAt, new Date())
          )
        )
        .limit(1);

      if (!sessionRow) {
        return res
          .status(401)
          .json({ error: "Session expired or invalid. Please sign in again." });
      }

      const [recruiter] = await db
        .select()
        .from(recruiters)
        .where(eq(recruiters.id, sessionRow.recruiterId))
        .limit(1);

      if (!recruiter) {
        return res.status(401).json({ error: "Recruiter account not found." });
      }

      req.recruiter = {
        id: recruiter.id,
        uid: recruiter.uid,
        fullName: recruiter.fullName,
        email: recruiter.email,
        organization: recruiter.organization,
        defaultRubricWeights: recruiter.defaultRubricWeights,
        createdAt: recruiter.createdAt,
      };
      req.authKind = "session";
      req.sessionTokenHash = tokenHash;
      return next();
    }

    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      return res
        .status(401)
        .json({ error: "Verified account email is required." });
    }

    const recruiter = await upsertFirebaseRecruiter({
      uid: decoded.uid,
      email: decoded.email,
      fullName: decoded.name,
    });
    req.recruiter = recruiter;
    req.authKind = "firebase";
    return next();
  } catch (err) {
    console.error("Auth verification failed:", err);
    return res.status(401).json({ error: "Invalid or expired session." });
  }
}

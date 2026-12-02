import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "../db/index.ts";
import {
  recruiters,
  recruiterSessions,
  DEFAULT_RUBRIC_WEIGHTS,
} from "../db/schema.ts";
import { adminAuth } from "./firebase-admin.ts";

const OWNER_ADMIN_EMAIL = "e.zaheer406@gmail.com";

export interface AuthenticatedRecruiter {
  id: number;
  uid: string | null;
  fullName: string;
  email: string;
  organization: string;
  role: string;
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

function toAuthenticatedRecruiter(r: {
  id: number;
  uid: string | null;
  fullName: string;
  email: string;
  organization: string;
  role: string;
  defaultRubricWeights: typeof DEFAULT_RUBRIC_WEIGHTS;
  createdAt: Date;
}): AuthenticatedRecruiter {
  return {
    id: r.id,
    uid: r.uid,
    fullName: r.fullName,
    email: r.email,
    organization: r.organization,
    role: r.role || "recruiter",
    defaultRubricWeights: r.defaultRubricWeights,
    createdAt: r.createdAt,
  };
}

export async function shouldAssignAdminRole(email: string): Promise<boolean> {
  if (email.toLowerCase() === OWNER_ADMIN_EMAIL) return true;
  const [adminRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(recruiters)
    .where(eq(recruiters.role, "admin"));
  return (adminRow?.count ?? 0) === 0;
}

async function ensureOwnerAdminRole<T extends { id: number; email: string; role: string }>(
  row: T
): Promise<T> {
  if (row.role !== "admin" && row.email.toLowerCase() === OWNER_ADMIN_EMAIL) {
    const [updated] = await db
      .update(recruiters)
      .set({ role: "admin" })
      .where(eq(recruiters.id, row.id))
      .returning();
    return (updated as unknown as T) || { ...row, role: "admin" };
  }
  return row;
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
    const ensured = await ensureOwnerAdminRole(existingByUid);
    return toAuthenticatedRecruiter(ensured);
  }

  const [existingByEmail] = await db
    .select()
    .from(recruiters)
    .where(eq(recruiters.email, normalizedEmail))
    .limit(1);

  if (existingByEmail) {
    const assignAdmin =
      existingByEmail.role === "admin" ||
      normalizedEmail === OWNER_ADMIN_EMAIL;
    const [updated] = await db
      .update(recruiters)
      .set({
        uid: params.uid,
        role: assignAdmin ? "admin" : existingByEmail.role,
      })
      .where(eq(recruiters.id, existingByEmail.id))
      .returning();

    return toAuthenticatedRecruiter(updated);
  }

  const assignAdmin = await shouldAssignAdminRole(normalizedEmail);
  const [created] = await db
    .insert(recruiters)
    .values({
      uid: params.uid,
      fullName: displayName,
      email: normalizedEmail,
      organization: "SkillVal Workspace",
      role: assignAdmin ? "admin" : "recruiter",
      defaultRubricWeights: DEFAULT_RUBRIC_WEIGHTS,
    })
    .onConflictDoUpdate({
      target: recruiters.uid,
      set: { email: normalizedEmail },
    })
    .returning();

  return toAuthenticatedRecruiter(created);
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export async function requireRecruiter(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice("Bearer ".length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.sv_session) {
      token = cookies.sv_session.trim();
    }
  }

  if (!token) {
    return res
      .status(401)
      .json({ error: "Authentication required. Please sign in." });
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

      const ensured = await ensureOwnerAdminRole(recruiter);

      req.recruiter = toAuthenticatedRecruiter(ensured);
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

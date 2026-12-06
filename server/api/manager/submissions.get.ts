import { defineEventHandler, getQuery } from "h3";
import { getDb } from "../../db";
import { presentSubmission, type SubmissionRow } from "../../services/submissions";
import { requireCan } from "../../utils/auth";
import { page } from "../../utils/http";

const STATUSES = ["pending", "approved", "rejected", "withdrawn"];

export default defineEventHandler((event) => {
  requireCan(event, "submission.read_all");
  const db = getDb();
  const q = getQuery(event);
  const { limit, offset } = page(event);
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (typeof q.status === "string" && STATUSES.includes(q.status)) {
    where.push("s.status = ?");
    args.push(q.status);
  }
  if (typeof q.flagged === "string" && q.flagged === "1") where.push("s.flags <> '[]'");
  if (typeof q.search === "string" && q.search.trim()) {
    where.push("(i.description LIKE ? OR p.name LIKE ? OR s.matnr LIKE ?)");
    const like = `%${q.search.trim().slice(0, 40).replace(/[%_]/g, "")}%`;
    args.push(like, like, like);
  }
  const sql = `FROM submissions s JOIN items i ON i.matnr = s.matnr JOIN suppliers p ON p.lifnr = s.lifnr ${where.length ? "WHERE " + where.join(" AND ") : ""}`;
  const total = (db.prepare(`SELECT COUNT(*) n ${sql}`).get(...args) as { n: number }).n;
  const rows = db.prepare(`SELECT s.* ${sql} ORDER BY (s.status = 'pending') DESC, s.id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset) as SubmissionRow[];
  return { total, submissions: rows.map((r) => presentSubmission(db, r)) };
});

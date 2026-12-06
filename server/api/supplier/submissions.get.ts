import { defineEventHandler } from "h3";
import { getDb } from "../../db";
import { presentSubmission, type SubmissionRow } from "../../services/submissions";
import { requireCan } from "../../utils/auth";
import { page } from "../../utils/http";

export default defineEventHandler((event) => {
  const user = requireCan(event, "submission.read_own");
  const db = getDb();
  const { limit, offset } = page(event);
  const rows = db.prepare("SELECT * FROM submissions WHERE lifnr = ? ORDER BY id DESC LIMIT ? OFFSET ?").all(user.lifnr, limit, offset) as SubmissionRow[];
  const total = (db.prepare("SELECT COUNT(*) n FROM submissions WHERE lifnr = ?").get(user.lifnr) as { n: number }).n;
  return { total, submissions: rows.map((r) => presentSubmission(db, r)) };
});

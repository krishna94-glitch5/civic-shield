import express from "express";
import multer from "multer";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { pool } from "../db.js";
import { processAndUploadImage } from "../storage.js";

const router = express.Router();

let supabaseAuthClient = null;
function getSupabaseAuth() {
  if (!supabaseAuthClient) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_ANON_KEY;
    if (!url || !key) {
      throw new Error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY in backend/.env");
    }
    supabaseAuthClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseAuthClient;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

const VALID_STATUSES = ["Submitted", "Seen", "In Progress", "Resolved"];
const VALID_VERDICTS = ["still_broken", "partially_fixed", "fixed"];

// Bengaluru + Devanahalli pilot bounding box
const BENGALURU_BOUNDS = {
  minLat: 12.7,
  maxLat: 13.5,
  minLng: 77.3,
  maxLng: 78.0,
};

function getSecret() {
  return process.env.VOTE_SALT || process.env.SUPABASE_SECRET_KEY || "civic-shield-salt";
}

function parsePositiveId(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return null;
  const parsed = Number.parseInt(value.trim(), 10);
  return parsed > 0 ? parsed : null;
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateTrackingCode() {
  const hex = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `CS-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

// One-way private hash of verified user ID (keeps votes/flags private yet 1-per-account)
function hashUserId(userId) {
  return crypto
    .createHash("sha256")
    .update(`user:${userId}:${getSecret()}`)
    .digest("hex");
}
// One-way private hash of reporter IP (never stores raw IP, enables spam blocking)
function getReporterHash(req) {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  return crypto
    .createHash("sha256")
    .update(`reporter:${ip}:${getSecret()}`)
    .digest("hex");
}

async function getVerifiedUser(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const { data, error } = await getSupabaseAuth().auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch (err) {
    console.error("Supabase auth verification error:", err.message);
    return null;
  }
}

async function requireVerifiedUser(req, res, next) {
  const user = await getVerifiedUser(req);
  if (!user) {
    return res.status(401).json({
      error: "Please sign in as a verified citizen to verify, flag, or review reports.",
    });
  }
  req.user = user;
  req.voterHash = hashUserId(user.id);
  next();
}

function requireAdmin(req, res, next) {
  const adminSecret = process.env.ADMIN_SECRET;
  if (!adminSecret) {
    return res.status(503).json({
      error: "Admin status updates are disabled until ADMIN_SECRET is configured.",
    });
  }
  const providedKey = req.headers["x-admin-key"];
  if (!providedKey || !safeEqual(providedKey, adminSecret)) {
    return res.status(401).json({ error: "Unauthorized: invalid admin key." });
  }
  next();
}

// 1. POST /api/complaints — 100% Anonymous submission (zero login required)
router.post("/", upload.single("image"), async (req, res) => {
  try {const reporterHash = getReporterHash(req);

    // 1. Reject blocked spammers
    const blockedRes = await pool.query(
      "SELECT id FROM blocked_reporters WHERE reporter_hash = $1",
      [reporterHash]
    );
    if (blockedRes.rows.length > 0) {
      return res.status(403).json({
        error: "Submitting reports from this network has been blocked due to spam or policy violations.",
      });
    }

    // 2. Basic anti-spam rate limit (max 5 reports per hour per network)
    const rateRes = await pool.query(
      "SELECT COUNT(*)::int AS recent_count FROM complaints WHERE reporter_hash = $1 AND created_at > NOW() - INTERVAL '1 hour'",
      [reporterHash]
    );
    if (rateRes.rows[0].recent_count >= 5) {
      return res.status(429).json({
        error: "Too many reports submitted recently. Please wait an hour before submitting again.",
      });
    }
    const { category, description, latitude, longitude } = req.body;
    const trimmedDescription = description?.trim() || "";
    const lat = Number.parseFloat(latitude);
    const lng = Number.parseFloat(longitude);

    if (!req.file) {
      return res.status(400).json({ error: "A photo of the issue is required." });
    }
    if (!category) {
      return res.status(400).json({ error: "Category is required." });
    }
    if (trimmedDescription.length < 10 || trimmedDescription.length > 1000) {
      return res.status(400).json({
        error: "Description must be between 10 and 1000 characters.",
      });
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: "Valid latitude and longitude are required." });
    }
    if (
      lat < BENGALURU_BOUNDS.minLat ||
      lat > BENGALURU_BOUNDS.maxLat ||
      lng < BENGALURU_BOUNDS.minLng ||
      lng > BENGALURU_BOUNDS.maxLng
    ) {
      return res.status(400).json({
        error: "Location is outside the Bengaluru pilot service area.",
      });
    }

    const deptResult = await pool.query(
      "SELECT id, name FROM departments WHERE category = $1",
      [category]
    );
    if (deptResult.rows.length === 0) {
      return res.status(400).json({
        error: "Invalid category. Choose from: Roads, Water, Waste, Lights, Drainage.",
      });
    }
    const department = deptResult.rows[0];

    const wardResult = await pool.query(
      `SELECT id, name
       FROM wards
       ORDER BY ST_Distance(center, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) ASC
       LIMIT 1`,
      [lng, lat]
    );
    if (wardResult.rows.length === 0) {
      return res.status(500).json({ error: "No wards configured in database." });
    }
    const ward = wardResult.rows[0];

    const imageUrl = await processAndUploadImage(req.file.buffer);
    const trackingCode = generateTrackingCode();

    const insertResult = await pool.query(
      `INSERT INTO complaints
        (tracking_code, category, description, image_url, location, latitude, longitude, ward_id, department_id, reporter_hash)
       VALUES
        ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, $7, $8, $9, $10, $11)
       RETURNING id, tracking_code, category, description, image_url, latitude, longitude, status, upvotes, created_at`,
      [
        trackingCode,
        category,
        trimmedDescription,
        imageUrl,
        lng,
        lat,
        lat,
        lng,
        ward.id,
        department.id,
        reporterHash,
      ]
    );
    res.status(201).json({
      message: "Complaint submitted anonymously",
      complaint: {
        ...insertResult.rows[0],
        ward_name: ward.name,
        department_name: department.name,
        user_action: null,
        review_count: 0,
        fixed_count: 0,
        avg_rating: null,
      },
    });
  } catch (err) {
    console.error("POST /api/complaints error:", err);
    res.status(500).json({ error: "Failed to submit complaint", details: err.message });
  }
});

// 2. GET /api/complaints — Public feed + signed-in user's action + citizen review stats
router.get("/", async (req, res) => {
  try {
    const user = await getVerifiedUser(req);
    const voterHash = user ? hashUserId(user.id) : null;

    const { category, ward_id, status } = req.query;
    const conditions = ["c.is_hidden = FALSE"];
    const values = [voterHash];

    if (category) {
      values.push(category);
      conditions.push(`c.category = $${values.length}`);
    }
    if (ward_id) {
      const parsedWard = parsePositiveId(String(ward_id));
      if (parsedWard) {
        values.push(parsedWard);
        conditions.push(`c.ward_id = $${values.length}`);
      }
    }
    if (status) {
      values.push(status);
      conditions.push(`c.status = $${values.length}`);
    }

    const query = `
      SELECT
        c.id, c.tracking_code, c.category, c.description, c.image_url,
        c.latitude, c.longitude, c.status, c.upvotes, c.created_at,
        w.id AS ward_id, w.name AS ward_name,
        d.id AS department_id, d.name AS department_name,
        ca.action_type AS user_action,
        COALESCE(rv.review_count, 0) AS review_count,
        COALESCE(rv.fixed_count, 0) AS fixed_count,
        rv.avg_rating
      FROM complaints c
      LEFT JOIN wards w ON c.ward_id = w.id
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN complaint_actions ca
        ON ca.complaint_id = c.id AND ca.voter_hash = $1
      LEFT JOIN (
        SELECT
          complaint_id,
          COUNT(*)::int AS review_count,
          COUNT(*) FILTER (WHERE verdict = 'fixed')::int AS fixed_count,
          ROUND(AVG(rating)::numeric, 1) AS avg_rating
        FROM complaint_reviews
        GROUP BY complaint_id
      ) rv ON rv.complaint_id = c.id
      WHERE ${conditions.join(" AND ")}
      ORDER BY c.created_at DESC
    `;

    const result = await pool.query(query, values);
    res.json({ count: result.rows.length, complaints: result.rows });
  } catch (err) {
    console.error("GET /api/complaints error:", err);
    res.status(500).json({ error: "Failed to fetch complaints" });
  }
});

// 3. GET /api/complaints/admin/all — Admin view of all complaints
router.get("/admin/all", requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        c.id, c.tracking_code, c.category, c.description, c.image_url,
        c.latitude, c.longitude, c.status, c.upvotes, c.flag_count,
        c.is_hidden, c.created_at,
        (c.reporter_hash IS NOT NULL) AS has_reporter_hash,
        EXISTS (
          SELECT 1 FROM blocked_reporters br WHERE br.reporter_hash = c.reporter_hash
        ) AS is_reporter_blocked,
        w.name AS ward_name,
        d.name AS department_name
      FROM complaints c
      LEFT JOIN wards w ON c.ward_id = w.id
      LEFT JOIN departments d ON c.department_id = d.id
      ORDER BY c.created_at DESC
    `);

    res.json({ count: result.rows.length, complaints: result.rows });
  } catch (err) {
    console.error("GET /admin/all error:", err);
    res.status(500).json({ error: "Failed to load admin complaints" });
  }
});

// 4. GET /api/complaints/track/:code — Anonymous status lookup
router.get("/track/:code", async (req, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();
    const result = await pool.query(
      `SELECT
        c.id, c.tracking_code, c.category, c.description, c.image_url,
        c.latitude, c.longitude, c.status, c.upvotes, c.created_at,
        w.name AS ward_name, d.name AS department_name
       FROM complaints c
       LEFT JOIN wards w ON c.ward_id = w.id
       LEFT JOIN departments d ON c.department_id = d.id
       WHERE c.tracking_code = $1`,
      [code]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "No complaint found with that tracking code." });
    }
    res.json({ complaint: result.rows[0] });
  } catch (err) {
    console.error("GET /track error:", err);
    res.status(500).json({ error: "Failed to look up complaint" });
  }
});

async function toggleComplaintAction(req, res, targetAction) {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid complaint ID" });
  }

  const voterHash = req.voterHash;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const complaintRes = await client.query(
      "SELECT id, upvotes, flag_count, is_hidden FROM complaints WHERE id = $1 AND is_hidden = FALSE FOR UPDATE",
      [id]
    );
    if (complaintRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Complaint not found" });
    }

    const existingRes = await client.query(
      "SELECT id, action_type FROM complaint_actions WHERE complaint_id = $1 AND voter_hash = $2",
      [id, voterHash]
    );
    const existing = existingRes.rows[0];

    let upvoteDelta = 0;
    let flagDelta = 0;
    let nextAction = targetAction;

    if (existing?.action_type === targetAction) {
      await client.query("DELETE FROM complaint_actions WHERE id = $1", [existing.id]);
      if (targetAction === "upvote") upvoteDelta = -1;
      if (targetAction === "flag") flagDelta = -1;
      nextAction = null;
    } else if (existing) {
      await client.query(
        "UPDATE complaint_actions SET action_type = $1, created_at = NOW() WHERE id = $2",
        [targetAction, existing.id]
      );
      if (targetAction === "upvote") {
        upvoteDelta = 1;
        flagDelta = -1;
      } else {
        upvoteDelta = -1;
        flagDelta = 1;
      }
    } else {
      await client.query(
        "INSERT INTO complaint_actions (complaint_id, action_type, voter_hash) VALUES ($1, $2, $3)",
        [id, targetAction, voterHash]
      );
      if (targetAction === "upvote") upvoteDelta = 1;
      if (targetAction === "flag") flagDelta = 1;
    }

    const updatedRes = await client.query(
      `UPDATE complaints
       SET upvotes = GREATEST(0, upvotes + $1),
           flag_count = GREATEST(0, flag_count + $2),
           is_hidden = CASE WHEN GREATEST(0, flag_count + $2) >= 5 THEN TRUE ELSE is_hidden END
       WHERE id = $3
       RETURNING id, tracking_code, upvotes, flag_count, is_hidden`,
      [upvoteDelta, flagDelta, id]
    );

    await client.query("COMMIT");
    res.json({ ...updatedRes.rows[0], user_action: nextAction });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error(`PATCH /${targetAction} error:`, err);
    res.status(500).json({ error: `Failed to update ${targetAction}` });
  } finally {
    client.release();
  }
}

// 5. PATCH /api/complaints/:id/upvote — Verified citizen toggle
router.patch("/:id/upvote", requireVerifiedUser, (req, res) =>
  toggleComplaintAction(req, res, "upvote")
);

// 6. PATCH /api/complaints/:id/flag — Verified citizen flag toggle
router.patch("/:id/flag", requireVerifiedUser, (req, res) =>
  toggleComplaintAction(req, res, "flag")
);

// 7. GET /api/complaints/:id/reviews — Public ground-truth citizen reviews
router.get("/:id/reviews", async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid complaint ID" });
  }

  try {
    const user = await getVerifiedUser(req);
    const result = await pool.query(
      `SELECT id, complaint_id, user_id, author_name, verdict, rating, comment, created_at, updated_at
       FROM complaint_reviews
       WHERE complaint_id = $1
       ORDER BY updated_at DESC`,
      [id]
    );

    const reviews = result.rows.map(({ user_id, ...rest }) => ({
      ...rest,
      is_mine: Boolean(user && user.id === user_id),
    }));

    const summary = {
      review_count: reviews.length,
      fixed_count: reviews.filter((r) => r.verdict === "fixed").length,
      partially_fixed_count: reviews.filter((r) => r.verdict === "partially_fixed").length,
      still_broken_count: reviews.filter((r) => r.verdict === "still_broken").length,
      avg_rating:
        reviews.length > 0
          ? Number(
              (reviews.reduce((sum, r) => sum + Number(r.rating), 0) / reviews.length).toFixed(1)
            )
          : null,
    };

    res.json({ summary, reviews });
  } catch (err) {
    console.error("GET /reviews error:", err);
    res.status(500).json({ error: "Failed to load citizen reviews" });
  }
});

// 8. POST /api/complaints/:id/reviews — Add or update verified citizen review
router.post("/:id/reviews", requireVerifiedUser, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid complaint ID" });
  }

  const { verdict, rating, comment } = req.body;
  const parsedRating = Number.parseInt(rating, 10);
  const trimmedComment = comment?.trim() || "";

  if (!VALID_VERDICTS.includes(verdict)) {
    return res.status(400).json({ error: "Choose a valid ground-check outcome." });
  }
  if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
    return res.status(400).json({ error: "Rating must be between 1 and 5 stars." });
  }
  if (trimmedComment.length < 5 || trimmedComment.length > 500) {
    return res.status(400).json({
      error: "Review comment must be between 5 and 500 characters.",
    });
  }

  const displayName = (
    req.user.user_metadata?.display_name ||
    req.user.user_metadata?.full_name ||
    req.user.user_metadata?.name ||
    req.user.email?.split("@")[0] ||
    "Verified Citizen"
  ).slice(0, 60);

  try {
    const existsRes = await pool.query(
      "SELECT id FROM complaints WHERE id = $1 AND is_hidden = FALSE",
      [id]
    );
    if (existsRes.rows.length === 0) {
      return res.status(404).json({ error: "Complaint not found" });
    }

    const upsertRes = await pool.query(
      `INSERT INTO complaint_reviews (complaint_id, user_id, author_name, verdict, rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (complaint_id, user_id)
       DO UPDATE SET
         author_name = EXCLUDED.author_name,
         verdict = EXCLUDED.verdict,
         rating = EXCLUDED.rating,
         comment = EXCLUDED.comment,
         updated_at = NOW()
       RETURNING id, complaint_id, author_name, verdict, rating, comment, created_at, updated_at`,
      [id, req.user.id, displayName, verdict, parsedRating, trimmedComment]
    );

    const statsRes = await pool.query(
      `SELECT
         COUNT(*)::int AS review_count,
         COUNT(*) FILTER (WHERE verdict = 'fixed')::int AS fixed_count,
         ROUND(AVG(rating)::numeric, 1) AS avg_rating
       FROM complaint_reviews
       WHERE complaint_id = $1`,
      [id]
    );

    res.status(201).json({
      review: { ...upsertRes.rows[0], is_mine: true },
      summary: statsRes.rows[0],
    });
  } catch (err) {
    console.error("POST /reviews error:", err);
    res.status(500).json({ error: "Failed to save citizen review" });
  }
});

// 9. PATCH /api/complaints/:id/status — Admin-protected status update
router.patch("/:id/status", requireAdmin, async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      return res.status(400).json({ error: "Invalid complaint ID" });
    }
    const { status } = req.body;
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed: ${VALID_STATUSES.join(", ")}`,
      });
    }

    const result = await pool.query(
      `UPDATE complaints
       SET status = $1
       WHERE id = $2
       RETURNING id, tracking_code, status`,
      [status, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Complaint not found" });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error("PATCH /status error:", err);
    res.status(500).json({ error: "Failed to update status" });
  }
});

// 10. PATCH /api/complaints/:id/visibility — Hide spam or restore report
router.patch("/:id/visibility", requireAdmin, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid complaint ID" });
  }

  const { is_hidden } = req.body;
  if (typeof is_hidden !== "boolean") {
    return res.status(400).json({ error: "is_hidden must be true or false" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const result = is_hidden
      ? await client.query(
          `UPDATE complaints
           SET is_hidden = TRUE
           WHERE id = $1
           RETURNING id, tracking_code, flag_count, is_hidden`,
          [id]
        )
      : await client.query(
          `UPDATE complaints
           SET is_hidden = FALSE, flag_count = 0
           WHERE id = $1
           RETURNING id, tracking_code, flag_count, is_hidden`,
          [id]
        );

    if (result.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Complaint not found" });
    }

    if (!is_hidden) {
      await client.query(
        "DELETE FROM complaint_actions WHERE complaint_id = $1 AND action_type = 'flag'",
        [id]
      );
    }

    await client.query("COMMIT");
    res.json(result.rows[0]);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("PATCH /visibility error:", err);
    res.status(500).json({ error: "Failed to update visibility" });
  } finally {
    client.release();
  }
});

// 11. DELETE /api/complaints/:id — Permanently remove complaint, reviews, votes & stored photo
router.delete("/:id", requireAdmin, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid complaint ID" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const foundRes = await client.query(
      "SELECT id, tracking_code, image_url FROM complaints WHERE id = $1",
      [id]
    );
    if (foundRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Complaint not found" });
    }
    const target = foundRes.rows[0];

    await client.query("DELETE FROM complaint_actions WHERE complaint_id = $1", [id]);
    await client.query("DELETE FROM complaint_reviews WHERE complaint_id = $1", [id]);
    await client.query("DELETE FROM complaints WHERE id = $1", [id]);

    await client.query("COMMIT");

    // Best-effort cleanup of the uploaded photo in Supabase Storage
    if (target.image_url) {
      try {
        const match = target.image_url.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/);
        if (match) {
          const [, bucket, filePath] = match;
          await getSupabaseAuth().storage.from(bucket).remove([decodeURIComponent(filePath)]);
        }
      } catch (storageErr) {
        console.warn("Storage cleanup skipped:", storageErr.message);
      }
    }

    res.json({ deleted: true, id: target.id, tracking_code: target.tracking_code });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("DELETE /api/complaints/:id error:", err);
    res.status(500).json({ error: "Failed to delete complaint" });
  } finally {
    client.release();
  }
});

// 12. POST /api/complaints/:id/block-reporter — Block spammer & hide report
router.post("/:id/block-reporter", requireAdmin, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid complaint ID" });
  }

  const reason = req.body?.reason?.trim() || "Spam or unrelated content";
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const foundRes = await client.query(
      "SELECT id, tracking_code, reporter_hash FROM complaints WHERE id = $1",
      [id]
    );
    if (foundRes.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Complaint not found" });
    }

    const { tracking_code, reporter_hash } = foundRes.rows[0];
    if (!reporter_hash) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "This older report has no reporter fingerprint recorded.",
      });
    }

    await client.query(
      `INSERT INTO blocked_reporters (reporter_hash, reason)
       VALUES ($1, $2)
       ON CONFLICT (reporter_hash) DO NOTHING`,
      [reporter_hash, reason]
    );

    // Automatically hide the spam report as well
    await client.query("UPDATE complaints SET is_hidden = TRUE WHERE id = $1", [id]);

    await client.query("COMMIT");
    res.json({ blocked: true, id, tracking_code, is_hidden: true });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("POST /block-reporter error:", err);
    res.status(500).json({ error: "Failed to block reporter" });
  } finally {
    client.release();
  }
});

// 13. DELETE /api/complaints/:id/block-reporter — Unblock a previously blocked reporter
router.delete("/:id/block-reporter", requireAdmin, async (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(400).json({ error: "Invalid complaint ID" });
  }

  try {
    const foundRes = await pool.query(
      "SELECT id, tracking_code, reporter_hash FROM complaints WHERE id = $1",
      [id]
    );
    if (foundRes.rows.length === 0) {
      return res.status(404).json({ error: "Complaint not found" });
    }

    const { tracking_code, reporter_hash } = foundRes.rows[0];
    if (reporter_hash) {
      await pool.query("DELETE FROM blocked_reporters WHERE reporter_hash = $1", [reporter_hash]);
    }

    res.json({ blocked: false, id, tracking_code });
  } catch (err) {
    console.error("DELETE /block-reporter error:", err);
    res.status(500).json({ error: "Failed to unblock reporter" });
  }
});
export default router;
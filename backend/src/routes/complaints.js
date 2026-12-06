import express from "express";
import multer from "multer";
import crypto from "crypto";
import { pool } from "../db.js";
import { processAndUploadImage } from "../storage.js";

const router = express.Router();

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
const VOTER_COOKIE = "cs_voter";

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

function signToken(rawId) {
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(rawId)
    .digest("hex")
    .slice(0, 24);
  return `${rawId}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [rawId, sig] = parts;
  if (!rawId || !sig) return null;
  const expected = signToken(rawId).split(".")[1];
  return safeEqual(sig, expected) ? rawId : null;
}

function parseCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  const match = header
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`));
  if (!match) return null;
  try {
    return decodeURIComponent(match.slice(name.length + 1));
  } catch {
    return null;
  }
}

function getOrCreateVoterHash(req, res) {
  let rawId = verifyToken(parseCookie(req, VOTER_COOKIE));

  if (!rawId) {
    rawId = crypto.randomBytes(16).toString("hex");
    const isProd = process.env.NODE_ENV === "production";
    const cookieParts = [
      `${VOTER_COOKIE}=${encodeURIComponent(signToken(rawId))}`,
      "Path=/",
      "HttpOnly",
      isProd ? "SameSite=None" : "SameSite=Lax",
      "Max-Age=31536000", // 1 year
    ];
    if (isProd) {
      cookieParts.push("Secure");
    }
    res.setHeader("Set-Cookie", cookieParts.join("; "));
  }

  return crypto
    .createHash("sha256")
    .update(`${rawId}:${getSecret()}`)
    .digest("hex");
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

// 1. POST /api/complaints — Submit anonymous issue + auto-route via PostGIS
router.post("/", upload.single("image"), async (req, res) => {
  try {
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
        (tracking_code, category, description, image_url, location, latitude, longitude, ward_id, department_id)
       VALUES
        ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, $7, $8, $9, $10)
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
      ]
    );

    res.status(201).json({
      message: "Complaint submitted anonymously",
      complaint: {
        ...insertResult.rows[0],
        ward_name: ward.name,
        department_name: department.name,
        user_action: null,
      },
    });
  } catch (err) {
    console.error("POST /api/complaints error:", err);
    res.status(500).json({ error: "Failed to submit complaint", details: err.message });
  }
});

// 2. GET /api/complaints — Public feed + current anonymous user's action per post
router.get("/", async (req, res) => {
  try {
    const voterHash = getOrCreateVoterHash(req, res);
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
        ca.action_type AS user_action
      FROM complaints c
      LEFT JOIN wards w ON c.ward_id = w.id
      LEFT JOIN departments d ON c.department_id = d.id
      LEFT JOIN complaint_actions ca
        ON ca.complaint_id = c.id AND ca.voter_hash = $1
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

// 3. GET /api/complaints/track/:code — Anonymous status lookup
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

  const voterHash = getOrCreateVoterHash(req, res);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock the complaint row so rapid double-clicks stay accurate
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
      // Clicking the active button again undoes the action
      await client.query("DELETE FROM complaint_actions WHERE id = $1", [existing.id]);
      if (targetAction === "upvote") upvoteDelta = -1;
      if (targetAction === "flag") flagDelta = -1;
      nextAction = null;
    } else if (existing) {
      // Switching between verify <-> flag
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
      // First action on this report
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

// 4. PATCH /api/complaints/:id/upvote — Toggle verify (or switch from flag)
router.patch("/:id/upvote", (req, res) => toggleComplaintAction(req, res, "upvote"));

// 5. PATCH /api/complaints/:id/flag — Toggle flag (or switch from verify)
router.patch("/:id/flag", (req, res) => toggleComplaintAction(req, res, "flag"));

// 6. PATCH /api/complaints/:id/status — Admin-protected status update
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

// 7. GET /api/complaints/admin/all — Admin view of all complaints (including hidden & flag counts)
router.get("/admin/all", requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        c.id, c.tracking_code, c.category, c.description, c.image_url,
        c.latitude, c.longitude, c.status, c.upvotes, c.flag_count,
        c.is_hidden, c.created_at,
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

// 8. PATCH /api/complaints/:id/visibility — Hide spam or restore a falsely flagged report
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

    // When restoring a report, reset its flag count and clear prior flags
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
export default router;
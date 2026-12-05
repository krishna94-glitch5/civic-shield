import express from "express";
import multer from "multer";
import crypto from "crypto";
import { pool } from "../db.js";
import { processAndUploadImage } from "../storage.js";

const router = express.Router();

// Store uploads in RAM only so raw photos with EXIF data never touch disk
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

function generateTrackingCode() {
  const hex = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `CS-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

// 1. POST /api/complaints — Submit anonymous issue + auto-route via PostGIS
router.post("/", upload.single("image"), async (req, res) => {
  try {
    const { category, description, latitude, longitude } = req.body;
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);

    if (!req.file) {
      return res.status(400).json({ error: "A photo of the issue is required." });
    }
    if (!category || !description?.trim()) {
      return res.status(400).json({ error: "Category and description are required." });
    }
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return res.status(400).json({ error: "Valid latitude and longitude are required." });
    }

    // Match category to municipal department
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

    // Auto-route to the nearest pilot ward using PostGIS (Longitude FIRST, then Latitude)
    const wardResult = await pool.query(
      `SELECT id, name
       FROM wards
       ORDER BY ST_Distance(center, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) ASC
       LIMIT 1`,
      [lng, lat]
    );
    const ward = wardResult.rows[0];

    // Strip EXIF metadata and upload to Supabase Storage
    const imageUrl = await processAndUploadImage(req.file.buffer);
    const trackingCode = generateTrackingCode();

    // Save complaint (zero PII)
    const insertResult = await pool.query(
      `INSERT INTO complaints
        (tracking_code, category, description, image_url, location, latitude, longitude, ward_id, department_id)
       VALUES
        ($1, $2, $3, $4, ST_SetSRID(ST_MakePoint($5, $6), 4326)::geography, $7, $8, $9, $10)
       RETURNING id, tracking_code, category, description, image_url, latitude, longitude, status, upvotes, created_at`,
      [
        trackingCode,
        category,
        description.trim(),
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
      },
    });
  } catch (err) {
    console.error("POST /api/complaints error:", err);
    res.status(500).json({ error: "Failed to submit complaint", details: err.message });
  }
});

// 2. GET /api/complaints — Public feed with optional filters (?category=&ward_id=&status=)
router.get("/", async (req, res) => {
  try {
    const { category, ward_id, status } = req.query;
    const conditions = ["c.is_hidden = FALSE"];
    const values = [];

    if (category) {
      values.push(category);
      conditions.push(`c.category = $${values.length}`);
    }
    if (ward_id) {
      values.push(parseInt(ward_id, 10));
      conditions.push(`c.ward_id = $${values.length}`);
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
        d.id AS department_id, d.name AS department_name
      FROM complaints c
      LEFT JOIN wards w ON c.ward_id = w.id
      LEFT JOIN departments d ON c.department_id = d.id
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

// 3. GET /api/complaints/track/:code — Anonymous status lookup by tracking code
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

// 4. PATCH /api/complaints/:id/upvote — Citizens verify/upvote an existing issue
router.patch("/:id/upvote", async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE complaints
       SET upvotes = upvotes + 1
       WHERE id = $1 AND is_hidden = FALSE
       RETURNING id, tracking_code, upvotes`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Complaint not found" });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Failed to upvote complaint" });
  }
});

// 5. PATCH /api/complaints/:id/flag — Community moderation (auto-hides at 5 flags)
router.patch("/:id/flag", async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE complaints
       SET flag_count = flag_count + 1,
           is_hidden = CASE WHEN flag_count + 1 >= 5 THEN TRUE ELSE is_hidden END
       WHERE id = $1
       RETURNING id, flag_count, is_hidden`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Complaint not found" });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Failed to flag complaint" });
  }
});

// 6. PATCH /api/complaints/:id/status — Update resolution progress
router.patch("/:id/status", async (req, res) => {
  try {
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
      [status, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Complaint not found" });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Failed to update status" });
  }
});

export default router;
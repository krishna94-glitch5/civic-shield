import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { pool } from "./db.js";
import complaintsRouter from "./routes/complaints.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// Health check
app.get("/api/health", async (req, res) => {
  try {
    const depts = await pool.query("SELECT * FROM departments");
    const wards = await pool.query("SELECT id, name FROM wards");
    res.json({
      status: "Civic Shield backend is running",
      departments: depts.rows,
      wards: wards.rows,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database connection failed", details: err.message });
  }
});

// Complaint endpoints
app.use("/api/complaints", complaintsRouter);

// Clean JSON errors for invalid uploads (e.g., >5MB or non-image files)
app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({ error: err.message });
  }
  next();
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
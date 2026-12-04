import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { pool } from "./db.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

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

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
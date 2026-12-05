import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import crypto from "crypto";
import dotenv from "dotenv";

dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

const BUCKET = "civic-shield-uploads";

export async function processAndUploadImage(fileBuffer) {
  // 1. Auto-orient phone photos, resize, compress, and strip ALL EXIF/GPS/device metadata
  const cleanBuffer = await sharp(fileBuffer)
    .rotate()
    .resize({ width: 1280, withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();

  // 2. Generate a random filename so the original file name is never stored
  const fileName = `issue-${Date.now()}-${crypto.randomBytes(6).toString("hex")}.jpg`;

  // 3. Upload clean image directly from memory to Supabase Storage
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(fileName, cleanBuffer, {
      contentType: "image/jpeg",
      upsert: false,
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  // 4. Return the public URL for the frontend
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(fileName);
  return data.publicUrl;
}
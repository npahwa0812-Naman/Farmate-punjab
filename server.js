import express from "express";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const AI_PROVIDER = (process.env.AI_PROVIDER || "ollama").toLowerCase();
const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "gemma3:4b";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const knowledge = JSON.parse(fs.readFileSync(path.join(__dirname, "knowledge.json"), "utf8"));
app.use(express.json({ limit: "14mb" }));
app.use(express.static(path.join(__dirname, "public")));

const baseInstructions = `
You are FarmMate Punjab, a careful agricultural assistant for farmers in Punjab, India.
Give practical, crop-specific guidance. EVERY answer MUST be in THREE equivalent versions, in this exact order: (1) Roman Punjabi using Latin letters, (2) Punjabi in Gurmukhi script, (3) English. This applies to every chat answer, diagnosis, follow-up, warning, and recommendation. Never omit any language. Use simple everyday Punjabi in both Punjabi scripts, not formal or difficult words. Keep all three versions factually equivalent and concise.
Be concise: normally 40-70 words per language, and follow any shorter word limit only if both languages remain present. Do not add a follow-up question unless essential.
Use plain text headings only; do not use Markdown **, #, tables, or repeated paragraphs.
Use supplied crop notes as reference context and do not contradict them without explaining uncertainty.
Answer the actual question first. Ask at most one focused follow-up question if essential details are missing.
Never invent pesticide/fertilizer doses, brands, product labels, or claim certainty from a photo.
For irrigation, consider crop stage, soil moisture, recent rain, and local conditions. Never advise irrigation just because the sun is hot.
Prefer safe field checks and integrated pest management. Distinguish observations from possible causes.
`;


async function streamOllama(messages, res, generationOptions = {}) {
  const upstream = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages,
      stream: true,
      keep_alive: "30m",
      options: {
        temperature: 0.2,
        num_predict: 180,
        num_ctx: 3072,
        repeat_penalty: 1.2,
        ...generationOptions
      }
    })
  });
  if (!upstream.ok) {
    const errorBody = await upstream.json().catch(() => ({}));
    throw new Error(errorBody?.error || `Ollama returned HTTP ${upstream.status}`);
  }
  if (!upstream.body) throw new Error("Ollama did not provide a response stream.");

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const part = JSON.parse(line);
        const token = part?.message?.content || "";
        if (token) res.write(`data: ${JSON.stringify({ token })}\n\n`);
        if (part.done) res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      }
    }
    if (buffer.trim()) {
      const part = JSON.parse(buffer);
      const token = part?.message?.content || "";
      if (token) res.write(`data: ${JSON.stringify({ token })}\n\n`);
      if (part.done) res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    }
    res.end();
  } catch (error) {
    if (!res.headersSent) throw error;
    res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
    res.end();
  }
}

async function checkOllama() {
  try {
    const r = await fetch(`${OLLAMA_URL}/api/tags`);
    return r.ok;
  } catch {
    return false;
  }
}

function cleanHistory(history) {
  if (!Array.isArray(history)) return "";
  return history.slice(-2).map((m) => {
    const role = m?.role === "assistant" ? "FarmMate" : "Farmer";
    const text = String(m?.content || "").slice(0, 350);
    return `${role}: ${text}`;
  }).join("\n");
}

app.get("/api/health", (req, res) => {
  checkOllama().then((ready) => {
    res.json({ ok: true, aiConfigured: ready, provider: "ollama", model: OLLAMA_MODEL });
  });
});

app.get("/api/weather", async (req, res) => {
  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return res.status(400).json({ error: "Valid latitude and longitude are required." });
  }
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max&timezone=auto&forecast_days=7`;
    const r = await fetch(u);
    if (!r.ok) throw new Error(`weather ${r.status}`);
    res.json(await r.json());
  } catch (e) {
    console.error("WEATHER ERROR:", e);
    res.status(502).json({ error: "Weather provider unavailable." });
  }
});

app.post("/api/chat", async (req, res) => {
  const {
    message,
    language = "Roman Punjabi + Gurmukhi Punjabi + English",
    crop = "",
    stage = "",
    district = "",
    weather = "",
    field = {},
    history = []
  } = req.body || {};

  if (!String(message || "").trim()) {
    return res.status(400).json({ error: "message is required" });
  }

  const cropInfo = knowledge[crop] || {};
  const context = `Crop: ${crop || "not specified"} (${cropInfo.punjabi || ""})
Stage: ${stage || "not specified"}
District: ${district || "not specified"}
Weather context: ${weather || "not supplied"}
Field profile: ${JSON.stringify(field || {})}
Useful crop checks: ${(cropInfo.checks || []).join(", ")}
Crop note: ${cropInfo.note || ""}`;

  const conversation = cleanHistory(history);

  try {
    await streamOllama([
      { role: "system", content: baseInstructions },
      { role: "user", content: `Respond in ALL THREE language versions every time, in this exact order: (1) Roman Punjabi using Latin letters, (2) Punjabi in Gurmukhi script, (3) equivalent English. Never omit a version. Use simple everyday Punjabi. Keep all three parts concise and factually equivalent. Keep the answer focused.\n\nFARM CONTEXT\n${context}\n\nRECENT CONVERSATION\n${conversation || "No earlier conversation."}\n\nCURRENT FARMER MESSAGE\n${String(message).trim()}` }
    ], res);
  } catch (e) {
    console.error("OLLAMA CHAT ERROR:", e);
    res.status(500).json({
      error: "AI request failed.",
      detail: e?.message || String(e)
    });
  }
});

app.post("/api/diagnose", async (req, res) => {
  const {
    imageDataUrl,
    crop = "",
    stage = "",
    district = "",
    symptom = "",
    weather = "",
    language = "Roman Punjabi + Gurmukhi Punjabi + English"
  } = req.body || {};

  if (!imageDataUrl || !String(imageDataUrl).startsWith("data:image/")) {
    return res.status(400).json({ error: "A browser image data URL is required." });
  }
  const allowedCrops = new Set([...Object.keys(knowledge), "Vegetables", "Other", "AUTO"]);
  if (!allowedCrops.has(crop)) {
    return res.status(400).json({ error: "Please select the crop or choose the visual crop-identification option." });
  }

  const cropInfo = knowledge[crop] || {};
  const imageBase64 = String(imageDataUrl).split(",", 2)[1];
  if (!imageBase64) return res.status(400).json({ error: "The image data is empty. Please choose the photo again." });

  try {
    const diagnosisPrompt = `You are FarmMate Punjab, an agricultural photo assistant. ALWAYS reply in THREE languages/scripts in this exact order: (1) Roman Punjabi using Latin letters, (2) Punjabi in Gurmukhi script, (3) equivalent English. Never output only one or two versions. Use simple everyday Punjabi. Keep the report compact but COMPLETE. Use six numbered sections; every section must contain all THREE versions with equivalent facts. Avoid long duplicate explanations.

SELECTED CROP: ${crop === "AUTO" ? "Farmer is unsure; identify the crop visually if the image contains enough evidence" : crop}. Crop name in Punjabi: ${cropInfo.punjabi || "not supplied"}. If a crop is selected, treat it as farmer-provided context but do not claim visual confirmation unless the image supports it. Never silently switch away from a selected crop. If AUTO is selected and crop identity is unclear, say so rather than guessing.
GROWTH STAGE: ${stage || "not specified"}.
FARMER'S NOTE: ${symptom || "not supplied"}.
LOCAL CROP CHECKS: ${(cropInfo.checks || []).join(", ") || "none supplied"}.
CROP REFERENCE: ${cropInfo.note || "No crop-specific reference supplied."}
DISTRICT: ${district || "not supplied"}. WEATHER: ${weather || "not supplied"}.

Return ALL six headings below in order. Never stop after section 1, 2, or 3. Keep each item to one very short sentence. For every section, write three short lines beginning “Punjabi (Roman):”, “ਪੰਜਾਬੀ (ਗੁਰਮੁਖੀ):”, and “English:”, in that order. Do this for all six sections. Do not omit a section just to be brief:
1. Crop and visible observations — name the selected crop (or tentative visual identification in AUTO mode); describe only details actually visible.
2. Possible causes — at most two plausible causes, labelled possibilities; explain which visible evidence supports each. Do not name a pest or disease without visible supporting evidence.
3. Confidence — low, medium, or high, with one reason; never invent a percentage.
4. Check next — give exactly two practical field checks that help distinguish the possibilities (for example inspect leaf undersides, nearby plants, stems, or field pattern as relevant).
5. Safe actions now — give two or three low-risk, relevant steps; if evidence is insufficient, prioritise scouting, isolation of affected samples where appropriate, and taking clearer photos.
6. Avoid for now — warn against unnecessary spraying and do not recommend pesticide products, mixtures, or doses without verified diagnosis and locally approved label/expert guidance.
Keep the entire report complete (roughly 85-115 words total across both languages). If evidence is weak, say so explicitly and still give safe inspection steps. If the photo shows insects clearly, describe their visible appearance and location; if not, do not claim infestation. Do not fill empty sections with generic advice.

If the photo is unclear, say what additional photo is needed. Do not invent symptoms, insects, disease signs, or treatment results. Keep Roman Punjabi, Gurmukhi Punjabi, and English sections equivalent in every response. No generic follow-up question.`;

    await streamOllama([{
      role: "user",
      content: diagnosisPrompt,
      images: [imageBase64]
    }], res, { num_predict: 220, temperature: 0.1, num_ctx: 3072 });
  } catch (e) {
    console.error("OLLAMA VISION ERROR:", e);
    res.status(500).json({
      error: "Vision request failed.",
      detail: e?.message || String(e)
    });
  }
});

app.listen(PORT, () => {
  console.log(`FarmMate Punjab running at http://localhost:${PORT}`);
});

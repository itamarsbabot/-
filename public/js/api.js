import { store } from "./store.js";

import { buildSystemPrompt, JSON_MODES } from "./prompts.js";
import { focusTopics } from "./topics.js";

// Streams the tutor's answer. onText(fullTextSoFar) is called as text arrives.
// messages use one shape everywhere: {role: "user"|"assistant", content: string | [{type:"text"|"image", ...}]}
export async function askTutor({ mode, subject, messages, onText, signal }) {
  const focus = focusTopics(subject);
  if (store.settings.provider === "claude") return askClaudeServer({ mode, subject, messages, focus, onText, signal });
  return askGemini({ mode, subject, messages, focus, onText, signal });
}

// Name, grade and notes from settings, for the tutor's instructions.
export function studentInfo() {
  const S = store.settings;
  const A = store.adult;
  return { name: S.name || "ליה", gender: S.gender === "male" ? "male" : "female", grade: S.grade || "י", about: S.about || "",
    track: S.track || "school", path: A.path || "", levelComputer: A.levelComputer || "", levelAi: A.levelAi || "" };
}

// ---------- Gemini (free tier, called straight from the device) ----------
const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
const FALLBACK_MODELS = ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-2.5-flash"];

function toGeminiContents(messages) {
  return messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: (typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content).map((p) =>
      p.type === "image" || p.type === "document"
        ? { inlineData: { mimeType: p.source.media_type, data: p.source.data } }
        : { text: p.text || " " }),
  }));
}

function geminiCandidates() {
  const { geminiModel, geminiModels } = store.settings;
  const list = [geminiModel, ...(geminiModels || []), ...FALLBACK_MODELS].filter(Boolean);
  return [...new Set(list)].slice(0, 4);
}

async function askGemini({ mode, subject, messages, focus, onText, signal }) {
  const key = store.settings.geminiKey;
  if (!key) throw new Error("חסר מפתח Gemini – הכניסי אותו בהגדרות ⚙︎");
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: buildSystemPrompt(mode, subject, focus, studentInfo()) }] },
    contents: toGeminiContents(messages),
    generationConfig: {
      maxOutputTokens: 32768,
      ...(JSON_MODES.has(mode) ? { responseMimeType: "application/json" } : {}),
    },
  });

  let lastErr;
  // If one model is out of free quota or missing, try the next one (each has its own quota).
  for (const model of geminiCandidates()) {
    const res = await fetch(`${GEMINI}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body,
      signal,
    });
    if (!res.ok) {
      lastErr = await geminiError(res);
      if ([404, 429, 500, 503].includes(res.status)) continue;
      throw lastErr;
    }
    return readGeminiStream(res, onText);
  }
  throw lastErr || new Error("אין מודל זמין");
}

async function geminiError(res) {
  let msg = "", status = "";
  try { const j = await res.json(); msg = j.error?.message || ""; status = j.error?.status || ""; } catch {}
  const he =
    res.status === 400 && /API key/i.test(msg) ? "מפתח Gemini לא תקין – בדקי אותו בהגדרות" :
    res.status === 402 ? "לפרויקט של המפתח הזה בגוגל אין יתרה (מסלול Prepaid). צריך מפתח מפרויקט חינמי בלי חיוב, או להטעין קרדיט ב-AI Studio" :
    res.status === 403 ? "למפתח אין הרשאה ל-Gemini API" :
    res.status === 429 && /prepay/i.test(msg) ? "לפרויקט של המפתח הזה בגוגל אין יתרה. צריך מפתח מפרויקט חינמי בלי חיוב" :
    res.status === 429 ? "נגמרה המכסה החינמית של Gemini כרגע – נסי שוב בעוד דקה (או מחר)" :
    res.status === 404 ? "המודל לא נמצא – לחצי \"בדיקת חיבור\" בהגדרות" :
    res.status >= 500 ? "Gemini עמוס כרגע – נסי שוב" :
    `שגיאה מ-Gemini (${res.status}${status ? " " + status : ""})`;
  const e = new Error(he);
  e.status = res.status;
  return e;
}

async function readGeminiStream(res, onText) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "", full = "", finish = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const ev = JSON.parse(line.slice(5));
      if (ev.error) throw new Error(ev.error.message || "שגיאה מ-Gemini");
      if (ev.promptFeedback?.blockReason) throw new Error("Gemini חסם את הבקשה – נסי לנסח אחרת");
      const c = ev.candidates?.[0];
      for (const p of c?.content?.parts || []) {
        if (p.text && !p.thought) { full += p.text; onText?.(full); }
      }
      if (c?.finishReason) finish = c.finishReason;
    }
  }
  if (!full && finish === "SAFETY") throw new Error("Gemini חסם את התשובה – נסי לנסח אחרת");
  if (!full) throw new Error("לא התקבלה תשובה מ-Gemini – נסי שוב");
  return full;
}

// Lists the models this key can use and picks the best free one.
export async function checkGeminiKey(key) {
  const res = await fetch(`${GEMINI}/models?pageSize=200`, { headers: { "x-goog-api-key": key } });
  if (!res.ok) throw await geminiError(res);
  const { models = [] } = await res.json();
  const ids = models
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((id) => /^gemini-/.test(id) && !/(image|tts|audio|live|embedding|vision|robotics|computer|native|exp-\d|learnlm)/.test(id));
  return ids.sort((a, b) => modelScore(b) - modelScore(a));
}

// Which model to prefer: the newest generation first; within it, the fast/cheap
// tier first (it is also the one on the free tier), then the stronger ones.
// Gemini 4 uses names instead of Flash/Pro: Hydrogen (fast), Neon (middle),
// Carbon and Argon (strongest).
const TIERS = [
  [/hydrogen/, 30], [/flash-lite/, 20], [/flash/, 30], [/neon/, 25],
  [/carbon/, 15], [/argon/, 14], [/pro/, 10],
];
function modelScore(id) {
  const v = parseFloat((id.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const tier = (TIERS.find(([re]) => re.test(id)) || [null, 5])[1];
  const stable = /preview|exp/.test(id) ? 0 : 0.5;
  const alias = /latest/.test(id) ? -0.2 : 0;
  return v * 100 + tier + stable + alias;
}

// Short Hebrew description for the model picker.
export function modelLabel(id) {
  const d =
    /hydrogen/.test(id) ? "מהיר וחסכוני – מומלץ" :
    /neon/.test(id) ? "מאוזן – חכם יותר, יקר פי 2" :
    /carbon|argon/.test(id) ? "הכי חזק – יקר יותר" :
    /flash-lite/.test(id) ? "הכי זול, פחות חזק" :
    /flash/.test(id) ? "מהיר וחסכוני" :
    /pro/.test(id) ? "חזק – יקר יותר" : "";
  return d ? `${id} · ${d}` : id;
}

// Refresh the list of models this key can use (new ones appear, retired ones go).
// Runs quietly at most every 3 days, or right away with force.
export async function refreshModels(force = false) {
  const S = store.settings;
  if (!S.geminiKey || S.provider === "claude") return;
  if (!force && Date.now() - (S.modelsCheckedAt || 0) < 3 * 864e5) return;
  const list = (await checkGeminiKey(S.geminiKey)).slice(0, 8);
  if (!list.length) return;
  store.setSetting("geminiModels", list);
  store.setSetting("modelsCheckedAt", Date.now());
  if (!S.geminiModelManual || !list.includes(S.geminiModel)) store.setSetting("geminiModel", list[0]);
  return list;

}

// ---------- Claude (optional, through the Netlify server) ----------
async function askClaudeServer({ mode, subject, messages, focus, onText, signal }) {
  const res = await fetch("api/tutor", {
    method: "POST",
    headers: { "content-type": "application/json", "x-access-code": store.settings.accessCode || "" },
    body: JSON.stringify({ mode, subject, messages, focus, student: studentInfo() }),
    signal,
  });
  if (!res.ok) {
    let msg = `שגיאה ${res.status}`;
    try { msg = (await res.json()).error || msg; } catch {}
    if (res.status === 401) msg += " – הכניסי קוד גישה בהגדרות";
    if (res.status === 404) msg = "שרת Claude לא מותקן באתר הזה – בהגדרות בחרי Gemini";
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "", full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const ev = JSON.parse(line);
      if (ev.error) throw new Error(ev.error);
      if (ev.t) { full += ev.t; onText?.(full); }
    }
  }
  return full;
}

// Build a user message from text + images ({data, mediaType}).
export function userContent(text, images = []) {
  // images = photos, handwriting, or PDFs (e.g. exported from GoodNotes)
  const parts = images.map((im) => ({
    type: im.mediaType === "application/pdf" ? "document" : "image",
    source: { type: "base64", media_type: im.mediaType, data: im.data },
  }));
  if (text) parts.push({ type: "text", text });
  return parts.length === 1 && parts[0].type === "text" ? text : parts;
}

// Pull a JSON object out of the model's reply, repairing un-doubled LaTeX backslashes.
export function extractJSON(text) {
  // The reply is either raw JSON (Gemini JSON mode) or JSON in a ```json fence.
  // Careful: strings inside the JSON may contain ```plot / ```svg fences of their own.
  let s = text.trim();
  if (!s.startsWith("{")) {
    const fence = s.match(/```json\s*([\s\S]*)```/) || s.match(/^```\s*([\s\S]*)```\s*$/);
    if (fence) s = fence[1];
  }
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("לא התקבלה תשובה תקינה מהמורה");
  s = repairBackslashes(s.slice(a, b + 1));
  return JSON.parse(s);
}

// LaTeX commands that start like a JSON escape (\frac looks like \f + "rac").
const LATEX_AFTER_ESCAPE = /^(?:frac|forall|flat|theta|tan|tanh|times|text|textbf|tau|to|tfrac|top|triangle|tilde|therefore|neq|ne|nabla|nu|not|ni|newline|beta|bar|binom|bmod|bot|boxed|bf|big|Big|because|rho|right|rightarrow|Rightarrow|rangle|rm|rfloor|rceil)(?![a-zA-Z])/;

function repairBackslashes(s) {
  let out = "", inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!inStr) { if (c === '"') inStr = true; out += c; continue; }
    if (c === '"') { inStr = false; out += c; continue; }
    if (c !== "\\") { out += c; continue; }
    const n = s[i + 1] ?? "";
    const nn = s[i + 2] ?? "";
    if (n === "\\" || n === '"' || n === "/") { out += c + n; i++; continue; }
    if (n === "u" && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) { out += c + n; i++; continue; }
    // \frac, \theta, \neq, \beta, \rho, \times ... are LaTeX, not JSON escapes.
    if ("bfnrt".includes(n) && n !== "" && LATEX_AFTER_ESCAPE.test(s.slice(i + 1, i + 12))) { out += "\\\\" + n; i++; continue; }
    if ("bfnrt".includes(n) && n !== "") { out += c + n; i++; continue; }
    out += "\\\\"; // any other backslash (\sqrt, \cdot, \alpha, \left ...)
  }
  return out;
}

// Downscale a photo/file to JPEG for upload.
export async function fileToImage(file, max = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = bad;
      im.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL("image/jpeg", 0.85);
    return { mediaType: "image/jpeg", data: dataUrl.split(",")[1], preview: dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

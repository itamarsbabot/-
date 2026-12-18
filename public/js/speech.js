// Voice: read answers aloud (speechSynthesis) and dictate questions (SpeechRecognition).
// Both are built into Safari on iPad/iPhone – no extra cost.
import { toast } from "./render.js";

const synth = window.speechSynthesis;
let heVoice = null;
let enVoice = null;
let current = null; // { button, onEnd }

function pickVoice() {
  if (!synth) return;
  const voices = synth.getVoices();
  heVoice = voices.find((v) => /^he/i.test(v.lang) && /premium|enhanced/i.test(v.name))
    || voices.find((v) => /^he/i.test(v.lang)) || null;
  enVoice = voices.find((v) => /^en-(US|GB)/i.test(v.lang) && /premium|enhanced/i.test(v.name))
    || voices.find((v) => /^en-(US|GB)/i.test(v.lang)) || null;
}
if (synth) {
  pickVoice();
  synth.addEventListener?.("voiceschanged", pickVoice);
}

export const canSpeak = !!synth;

// iOS only allows speech that starts from a tap. Call this inside a tap handler once.
export function unlockSpeech() {
  if (!synth || synth.speaking) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  synth.speak(u);
}

// LaTeX + Markdown → something that sounds right in Hebrew.
const SAY = [
  [/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, " $1 חלקי $2 "],
  [/\\sqrt\[(\d+)\]\{([^{}]*)\}/g, " שורש מסדר $1 של $2 "],
  [/\\sqrt\{([^{}]*)\}/g, " שורש של $1 "],
  [/\^\{?2\}?/g, " בריבוע "], [/\^\{?3\}?/g, " בשלישית "],
  [/\^\{([^{}]*)\}/g, " בחזקת $1 "], [/\^(\w)/g, " בחזקת $1 "],
  [/_\{([^{}]*)\}/g, " $1 "], [/_(\w)/g, " $1 "],
  [/\\(?:cdot|times)/g, " כפול "], [/\\div/g, " חלקי "], [/\\pm/g, " פלוס מינוס "],
  [/\\(?:leq|le)\b/g, " קטן או שווה "], [/\\(?:geq|ge)\b/g, " גדול או שווה "], [/\\(?:neq|ne)\b/g, " שונה מ "],
  [/\\approx/g, " בערך "], [/\\infty/g, " אינסוף "], [/\\pi/g, " פאי "], [/\\theta/g, " תטא "],
  [/\\alpha/g, " אלפא "], [/\\beta/g, " בטא "], [/\\Delta/g, " דלתא "], [/\\mu/g, " מיו "], [/\\omega/g, " אומגה "],
  [/\\(?:Rightarrow|implies)/g, " ולכן "], [/\\(?:to|rightarrow)/g, " שואף ל "], [/\\vec\{([^{}]*)\}/g, " וקטור $1 "],
  [/\\(?:sin|cos|tan|log|ln)/g, (m) => " " + m.slice(1) + " "],
  [/\\text\{([^{}]*)\}/g, " $1 "], [/\\(?:left|right|,|;|!|quad|qquad)/g, " "],
  [/\\[a-zA-Z]+/g, " "], [/[{}]/g, " "],
  [/=/g, " שווה "], [/</g, " קטן מ "], [/>/g, " גדול מ "], [/\+/g, " פלוס "],
  [/(\d)\s*-\s*(\d)/g, "$1 מינוס $2"], [/(^|\s)-(\s*\w)/g, "$1 מינוס $2"],
  [/≤/g, " קטן או שווה "], [/≥/g, " גדול או שווה "], [/≠/g, " שונה מ "], [/√/g, " שורש "], [/²/g, " בריבוע "], [/π/g, " פאי "],
];

export function toSpeech(md) {
  let s = String(md)
    .replace(/```(?:plot|svg)[\s\S]*?(```|$)/g, " (ראי את השרטוט) ")
    .replace(/```[\s\S]*?(```|$)/g, " ");
  // only rewrite symbols inside math, so normal Hebrew text stays untouched
  s = s.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g, (_, a, b) => {
    let m = a ?? b;
    for (const [re, rep] of SAY) m = m.replace(re, rep);
    return ` ${m} `;
  });
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/[*_`>#|~]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function stopSpeaking() {
  if (!synth) return;
  if (synth.speaking || synth.pending) synth.cancel();
  if (current) { clearTimeout(current.watch); current.button?.classList.remove("on"); current.onEnd?.(); current = null; }
}

export function isSpeaking(button) {
  return current && current.button === button;
}

// Utterances are kept here so the browser does not drop them before they finish.
let queue = [];

// Speak a Markdown answer. Long text is split into sentences (iOS cuts long utterances).
// iPad quirks handled here: speaking right after cancel() is silently dropped, so we
// wait a moment; voices load late, so we look for the Hebrew voice on every call;
// and if nothing starts, we say what to check instead of staying silent.
export function speak(md, { button, onEnd } = {}) {
  if (!synth) { toast("הדפדפן הזה לא יודע להקריא", 4000); return false; }
  const text = toSpeech(md);
  const chunks = text.match(/[^.!?\n:]+[.!?\n:]*/g)?.map((c) => c.trim()).filter(Boolean) || [];
  if (!chunks.length) return false;
  const busy = synth.speaking || synth.pending || !!current;
  stopSpeaking();
  const me = { button, onEnd, watch: 0 };
  current = me;
  button?.classList.add("on");
  const finish = () => { if (current === me) { clearTimeout(me.watch); button?.classList.remove("on"); current = null; onEnd?.(); } };
  const start = () => {
    if (current !== me) return;
    pickVoice();
    if (synth.paused) synth.resume();
    queue = chunks.map((c, i) => {
      const u = new SpeechSynthesisUtterance(c);
      // English sentences (English lessons) get an English voice.
      const english = /[A-Za-z]/.test(c) && !/[\u0590-\u05FF]/.test(c);
      u.lang = english ? "en-US" : "he-IL";
      try { const v = english ? enVoice : heVoice; if (v) u.voice = v; } catch { /* lang alone is enough */ }
      u.rate = 1;
      u.onerror = (e) => {
        if (e.error === "interrupted" || e.error === "canceled") return;
        finish();
        toast(e.error === "not-allowed" ? "לחצי שוב על 🔊 כדי לשמוע" : "ההקראה לא עבדה – ראי ⚙︎ הגדרות ← בדיקת קול", 5000);
      };
      if (i === chunks.length - 1) u.onend = finish;
      return u;
    });
    queue.forEach((u) => synth.speak(u));
    // Nothing after 2.5 seconds? Usually silent mode, volume, or no Hebrew voice.
    me.watch = setTimeout(() => {
      if (current === me && !synth.speaking) {
        finish();
        toast("לא שומעים? בדקי שהאייפד לא במצב שקט ושהעוצמה גבוהה. עוד בדיקות: ⚙︎ ← בדיקת קול", 6000);
      }
    }, 2500);
  };
  if (busy) setTimeout(start, 250); else start();
  return true;
}

// For the voice test in settings.
export function voiceInfo() {
  pickVoice();
  const voices = synth ? synth.getVoices() : [];
  return {
    canSpeak: !!synth,
    voices: voices.length,
    hebrewVoice: heVoice ? heVoice.name : null,
    standalone: isStandalone(),
    canListen: canUseRecognition(),
  };
}

// ---------- dictation ----------
const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;

// Opened from the Home Screen icon (not a Safari tab)?
export function isStandalone() {
  return window.navigator.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches;
}
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

// Safari's speech recognition does not work in a Home Screen app on iPad/iPhone,
// so there we use the keyboard's own dictation (the 🎤 key) instead.
export function canUseRecognition() {
  return !!Rec && !(isIOS && isStandalone());
}
export const canListen = true; // the mic button always shows; it falls back to keyboard dictation

// Starts listening; onText(text, final) gets the transcript. Returns a stop() function.
export function listen({ onText, onEnd, onError }) {
  const r = new Rec();
  r.lang = "he-IL";
  r.interimResults = true;
  r.continuous = false;
  let finalText = "";
  r.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) finalText += t; else interim += t;
    }
    onText?.(finalText + interim, false);
  };
  r.onerror = (e) => onError?.(e.error);
  r.onend = () => onEnd?.(finalText.trim());
  r.start();
  return () => { try { r.stop(); } catch {} };
}

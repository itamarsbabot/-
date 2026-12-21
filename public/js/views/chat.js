import { h, setRich, toast } from "../render.js";
import { g, gx } from "../gender.js";
import { store } from "../store.js";
import { askTutor, userContent } from "../api.js";
import { Composer } from "../composer.js";
import { SUBJECTS, allTopics } from "../curriculum.js";
import { pickerTopics } from "../topics.js";
import { canSpeak, speak, stopSpeaking, isSpeaking, unlockSpeech } from "../speech.js";
import { goodnotesButton } from "../goodnotes.js";

let handoff = null;
// Open a chat with a first message already sent (e.g. from a practice question).
export function openChatWith(mode, text, images = []) {
  handoff = { mode, text, images };
  location.hash = `#/${mode}`;
}

const INTRO = {
  "ai-chat": "שלום {name}! כאן אפשר לשאול כל שאלה על AI: איך מנסחים פרומפט, איזה כלי מתאים למה, או מה לעשות כשהתשובה לא טובה. אפשר להקליד, לדבר או לצרף צילום מסך.",
  tutor: "היי {name}! אני המורה הפרטי שלך ב{subj}. אפשר לבקש שאסביר נושא, לשאול שאלה, או לבחור נושא מהרשימה למטה. אפשר להקליד, לכתוב בעט או לצלם.",
  homework: "שולחים לי את השאלה – צילום של הדף, כתב יד בעט או הקלדה. אני לא אפתור במקומך 😉 – אכוון אותך עד שתגיעי לבד. כשתצטרכי: **רמז**, **הצעד הבא**, **בדיקה** של מה שכתבת, או **פתרון מלא**.",
};

const HW_CHIPS = [
  ["💡 רמז", "תני לי רמז אחד, בלי לגלות את התשובה."],
  ["👣 הצעד הבא", "מה הצעד הבא שאני צריכה לעשות?"],
  ["✅ בדקי את הפתרון שלי", "בדקי בבקשה את הפתרון שלי שורה-שורה ותגידי איפה טעיתי, בלי לתקן במקומי."],
  ["📖 פתרון מלא", "אני רוצה לראות פתרון מלא ומסודר, בבקשה."],
  ["📊 שרטוט", "תסבירי לי את זה עם שרטוט או גרף, בבקשה."],
];

const VISUAL_ASK = "תסבירי לי את זה שוב עם שרטוט או גרף, בבקשה.";
// Drawings and graphs make sense only in these subjects (not English, Tanakh, Hebrew…).
const VISUAL_SUBJECTS = new Set(["math", "physics", "biotech"]);

export function chatView(mode) {
  const subject = store.subject;
  const key = `${mode}:${subject}`;
  let msgs = store.getChat(key).map((m) => ({ ...m }));
  let busy = false;
  let ctrl = null;

  const list = h("div", { class: "chat-list", "aria-live": "polite" });
  const title = mode === "tutor" ? "שיעור פרטי" : mode === "ai-chat" ? "שאלות חופשיות על AI" : "עזרה בשיעורי בית";
  const subjName = mode === "ai-chat" ? "קורסי AI" : SUBJECTS[subject].name;

  const composer = new Composer({
    placeholder: mode === "homework" ? gx("הקלידי את השאלה, או צלמי / כתבי בעט…") : g("שאלי אותי כל דבר…", "שאל אותי כל דבר…"),
    sendLabel: "שליחה ←",
    onSend: (v) => send(v),
    mic: true,
    compact: true,
    // In voice mode, a finished dictation is sent right away – like a conversation.
    onDictated: () => { if (store.settings.voiceMode) composer.send(); },
  });

  // 🔊 button on each tutor answer.
  function speakButton(getText) {
    if (!canSpeak) return null;
    const b = h("button", { type: "button", class: "speak-btn", "aria-label": "הקראה", title: "הקראה" }, "🔊");
    b.addEventListener("click", () => { if (isSpeaking(b)) stopSpeaking(); else speak(getText(), { button: b }); });
    return b;
  }

  function bubble(m) {
    const body = h("div", { class: "bubble-body" });
    if (m.role === "assistant") setRich(body, m.text || "");
    else {
      if (m.text) setRich(body, m.text);
      for (const im of m.images || []) body.append(im.pdf
        ? h("div", { class: "msg-file" }, "📄 ", im.name || "קובץ PDF")
        : h("img", { class: "msg-img", src: im.preview, alt: im.handwriting ? "כתב יד" : "תמונה" }));
      if (m.hadImage && !(m.images || []).length) body.append(h("div", { class: "muted small" }, "📎 תמונה"));
    }
    const tools = m.role === "assistant" && m.text ? h("div", { class: "bubble-tools" }, speakButton(() => m.text)) : null;
    return h("div", { class: `bubble ${m.role}` }, body, tools);
  }

  function renderAll() {
    const intro = gx(INTRO[mode]).replace("{name}", store.settings.name).replace("{subj}", subjName);
    list.replaceChildren(bubble({ role: "assistant", text: intro }), ...msgs.map(bubble));
  }

  function apiMessages() {
    // Keep the last ~30 turns; must start with a user turn.
    let recent = msgs.slice(-30);
    while (recent.length && recent[0].role !== "user") recent = recent.slice(1);
    return recent.map((m) => ({
      role: m.role,
      content: m.role === "user"
        ? userContent((m.text || "") + (m.hadImage && !(m.images || []).length ? "\n[בהודעה זו צורפה תמונה שכבר לא זמינה]" : ""), m.images || [])
        : m.text || "…",
    }));
  }

  async function send({ text, images }) {
    if (busy) return;
    busy = true;
    stopSpeaking();
    msgs.push({ role: "user", text, images });
    composer.clear();
    list.append(bubble(msgs.at(-1)));
    const a = { role: "assistant", text: "" };
    const b = bubble(a);
    b.classList.add("typing");
    const body = b.querySelector(".bubble-body");
    body.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
    list.append(b);
    b.scrollIntoView({ behavior: "smooth", block: "end" });

    let raf = 0;
    ctrl = new AbortController();
    try {
      a.text = await askTutor({
        mode, subject, messages: apiMessages(), signal: ctrl.signal,
        onText: (t) => {
          a.text = t;
          if (!raf) raf = requestAnimationFrame(() => { raf = 0; setRich(body, a.text); });
        },
      });
      cancelAnimationFrame(raf);
      setRich(body, a.text);
      const sb = speakButton(() => a.text);
      if (sb) b.append(h("div", { class: "bubble-tools" }, sb));
      if (store.settings.voiceMode && sb) speak(a.text, { button: sb });
      msgs.push(a);
      store.setChat(key, msgs);
    } catch (e) {
      if (e.name === "AbortError") return;
      b.remove();
      // Leave her message in place so she can retry.
      const retry = h("div", { class: "bubble error" }, `⚠️ ${gx(e.message)} `,
        h("button", { class: "btn small", onclick: () => { retry.remove(); const last = msgs.pop(); list.lastChild?.remove(); send({ text: last.text, images: last.images || [] }); } }, gx("נסי שוב")));
      list.append(retry);
    } finally {
      b.classList.remove("typing");
      busy = false;
    }
  }

  const chips = mode === "homework"
    ? h("div", { class: "chips" }, ...HW_CHIPS.filter(([label]) => VISUAL_SUBJECTS.has(subject) || !label.includes("📊")).map(([label, text]) => [gx(label), gx(text)]).map(([label, text]) =>
        h("button", { class: "chip", type: "button", onclick: () => {
          const v = composer.value();
          send({ text: v.text ? `${v.text}\n\n${text}` : text, images: v.images });
        } }, label)))
    : mode === "ai-chat" ? h("div", { class: "chips" }, ...["איך כותבים פרומפט טוב?", "איך בודקים אם ה-AI צודק?", "איזה כלי AI מתאים לי?"].map((q) => h("button", { class: "chip", type: "button", onclick: () => send({ text: q, images: [] }) }, q)))
    : h("div", { class: "chips" },
        topicPicker((topic) => send({ text: `אני רוצה ללמוד את הנושא: ${topic}. תתחילי מהבסיס ותבני לי הבנה עמוקה.`, images: [] })),
        VISUAL_SUBJECTS.has(subject) && h("button", { class: "chip", type: "button", onclick: () => send({ text: VISUAL_ASK, images: [] }) }, "📊 תראי לי בשרטוט"));

  // Voice mode: answers are read aloud automatically, and speaking sends the question.
  const voiceBtn = canSpeak ? h("button", { type: "button", class: "btn small ghost voice-toggle" }) : null;
  const syncVoice = () => {
    if (!voiceBtn) return;
    voiceBtn.textContent = store.settings.voiceMode ? "🔊 מצב קולי: פועל" : "🔈 מצב קולי";
    voiceBtn.classList.toggle("on", !!store.settings.voiceMode);
  };
  voiceBtn?.addEventListener("click", () => {
    const on = !store.settings.voiceMode;
    store.setSetting("voiceMode", on);
    if (on) { unlockSpeech(); toast("מצב קולי: התשובות יוקראו בקול. לחצי 🎙️ כדי לדבר", 4000); }
    else stopSpeaking();
    syncVoice();
  });
  syncVoice();

  const el = h("section", { class: "chat" },
    h("div", { class: "view-head" },
      h("h2", {}, title, h("span", { class: "muted" }, ` · ${subjName}`)),
      h("div", { class: "row tight" }, voiceBtn,
      goodnotesButton("📤 GoodNotes", () => ({
        title: `${title} – ${subjName}`,
        blocks: msgs.length
          ? msgs.map((m) => m.role === "user"
              ? { title: "❓ " + store.settings.name, md: (m.text || "") + ((m.images || []).length || m.hadImage ? "\n\n_(צורפה תמונה או קובץ)_" : ""), boxed: true }
              : { md: m.text || "" })
          : [{ md: "_עדיין אין שיחה._" }],
      })),
      h("button", { class: "btn ghost small", onclick: () => {
        if (!msgs.length || confirm("להתחיל שיחה חדשה? השיחה הנוכחית תימחק.")) { ctrl?.abort(); msgs = []; store.clearChat(key); renderAll(); }
      } }, "שיחה חדשה"))),
    list,
    h("div", { class: "chat-input" }, chips, composer.el),
  );

  renderAll();
  // Keep the typing bar in view: on opening a conversation with history, and when tapping it.
  composer.text.addEventListener("focus", () => setTimeout(() => composer.el.scrollIntoView({ block: "end", behavior: "smooth" }), 350));
  if (msgs.length) setTimeout(() => composer.el.scrollIntoView({ block: "end" }), 60);
  if (handoff && handoff.mode === mode) {
    const t = handoff.text;
    const imgs = handoff.images || [];
    handoff = null;
    queueMicrotask(() => send({ text: t, images: imgs }));
  }
  return { el, cleanup: () => { ctrl?.abort(); stopSpeaking(); } };
}

function topicPicker(onPick) {
  const sel = h("select", { class: "select", "aria-label": gx("בחרי נושא ללמידה") },
    h("option", { value: "" }, gx("📚 בחרי נושא ללמוד…")),
    ...topicOptions(store.subject));
  sel.addEventListener("change", () => { if (sel.value) { onPick(sel.value); sel.value = ""; } });
  return sel;
}

// <option>s: current topics first, then the rest of the syllabus.
export function topicOptions(subject) {
  const main = pickerTopics(subject);
  const rest = allTopics(subject).map((t) => t.name).filter((n) => !main.includes(n));
  return [
    ...main.map((t) => h("option", { value: t }, t)),
    rest.length ? h("optgroup", { label: "עוד נושאים מהסילבוס" }, ...rest.map((t) => h("option", { value: t }, t))) : null,
  ];
}

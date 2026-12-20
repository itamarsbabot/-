// AI courses for adults: home (path, level, units) and a unit (lesson → exercise → quiz).
import { h, setRich, toast } from "../render.js";
import { store } from "../store.js";
import { askTutor, extractJSON } from "../api.js";
import { Composer } from "../composer.js";
import { CORE, PATHS, LEVELS, pathUnits, findUnit } from "../ai-course.js";
import { canSpeak, speak, stopSpeaking, isSpeaking } from "../speech.js";
import { goodnotesButton, exportPDF } from "../goodnotes.js";
import { g, gx } from "../gender.js";
import { loading, errorBox } from "./practice.js";

const isDone = (id) => !!store.unitState(id).done;

function speakBtn(getText) {
  if (!canSpeak) return null;
  const b = h("button", { type: "button", class: "speak-btn", "aria-label": "הקראה", title: "הקראה" }, "🔊");
  b.addEventListener("click", () => { if (isSpeaking(b)) stopSpeaking(); else speak(getText(), { button: b }); });
  return b;
}

// ---------------- home ----------------
export function adultHomeView() {
  const A = store.adult;
  const name = store.settings.name || "";
  const hello = h("div", { class: "hero" },
    h("h1", {}, `שלום${name ? `, ${name}` : ""}!`),
    h("p", { class: "muted" }, A.path ? `קורסי AI · מסלול ${PATHS[A.path].name}` : "קורסי AI למבוגרים – בעברית, עם תרגול אמיתי ומשוב"));

  if (!A.path || !A.levelComputer || !A.levelAi) return { el: h("section", { class: "home adult" }, hello, setupCard()) };

  const units = pathUnits(A.path);
  const done = units.filter((u) => isDone(u.id)).length;
  const next = units.find((u) => !isDone(u.id));
  const row = (u, i) => h("a", { class: "unit-row" + (isDone(u.id) ? " done" : u === next ? " next" : ""), href: `#/unit?id=${u.id}` },
    h("span", { class: "unit-num" }, isDone(u.id) ? "✓" : String(i + 1)),
    h("span", { class: "unit-main" }, h("b", {}, u.title), h("small", { class: "muted" }, u.goal)));

  const el = h("section", { class: "home adult" },
    hello,
    h("div", { class: "course-progress box" },
      h("div", { class: "row" }, h("b", {}, `התקדמות: ${done} מתוך ${units.length} יחידות`)),
      h("div", { class: "bar-track" }, h("span", { class: "bar-fill good", style: `width:${Math.round((100 * done) / units.length)}%` })),
      next
        ? h("a", { class: "btn primary big", href: `#/unit?id=${next.id}` }, `${done ? "להמשיך" : "להתחיל"}: ${next.title} ←`)
        : h("div", { class: "row" }, h("b", {}, "🎉 סיימת את כל הקורס!"), certificateButton(units))),
    h("h3", {}, "ליבה משותפת"),
    h("div", { class: "unit-list" }, ...CORE.map(row)),
    h("h3", {}, `${PATHS[A.path].icon} המסלול שלך: ${PATHS[A.path].name}`),
    h("div", { class: "unit-list" }, ...PATHS[A.path].units.map((u, i) => row(u, CORE.length + i))),
    h("div", { class: "row" },
      h("a", { class: "btn ghost", href: "#/tutor" }, gx("💬 שאלות חופשיות על AI")),
      done === units.length ? null : h("span", { class: "muted small" }, "📜 בסוף הקורס אפשר להפיק תעודת סיום"),
      h("button", { type: "button", class: "btn ghost small", onclick: () => {
        if (!confirm("לבחור מסלול ורמה מחדש? היחידות שכבר סיימת נשמרות.")) return;
        store.setAdult("path", ""); location.hash = "#/"; window.dispatchEvent(new HashChangeEvent("hashchange"));
      } }, "שינוי מסלול / רמה")),
  );
  return { el };
}

function setupCard() {
  const A = store.adult;
  let path = A.path || "";
  const pathBtns = Object.entries(PATHS).map(([id, p]) => {
    const b = h("button", { type: "button", class: "path-card", "aria-pressed": String(path === id) },
      h("span", { class: "card-icon" }, p.icon), h("b", {}, p.name), h("small", { class: "muted" }, p.who));
    b.addEventListener("click", () => { path = id; pathBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); });
    return b;
  });
  const sel = (opts, val, label) => {
    const s = h("select", { class: "select", "aria-label": label }, h("option", { value: "" }, "בחירה…"), ...opts.map(([v, t]) => h("option", { value: v }, t)));
    s.value = val || "";
    return s;
  };
  const comp = sel(LEVELS.computer, A.levelComputer, "ניסיון עם מחשבים");
  const ai = sel(LEVELS.ai, A.levelAi, "ניסיון עם AI");
  return h("div", { class: "box setup" },
    h("h3", {}, "1. במה AI יעזור לך?"),
    h("div", { class: "path-grid" }, ...pathBtns),
    h("h3", {}, "2. כמה ניסיון יש לך?"),
    h("label", { class: "field col" }, h("span", {}, "עם מחשבים וטלפון"), comp),
    h("label", { class: "field col" }, h("span", {}, "עם כלי AI (כמו ChatGPT או Gemini)"), ai),
    h("p", { class: "muted small" }, "המורה יתאים את הקצב ואת רמת ההסבר לתשובות."),
    h("div", { class: "row" }, h("button", { type: "button", class: "btn primary", onclick: () => {
      if (!path) return toast("בחרו מסלול");
      if (!comp.value || !ai.value) return toast("ענו על שתי שאלות הניסיון");
      store.setAdult("path", path); store.setAdult("levelComputer", comp.value); store.setAdult("levelAi", ai.value);
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } }, "שמירה והתחלה ←")));
}

function certificateButton(units) {
  return h("button", { type: "button", class: "btn primary", onclick: () => {
    const A = store.adult;
    const name = store.settings.name || "";
    const date = new Date().toLocaleDateString("he-IL");
    exportPDF("תעודת סיום", [{
      html: `<div class="cert"><div class="cert-top">🎓</div><h2>תעודת סיום</h2><p>מוענקת בזאת ל</p><p class="cert-name">${name.replace(/[<>&]/g, "")}</p>
        <p>על ${g("השלמת", "השלמת")} קורס <b>שימוש ב-AI</b> – מסלול <b>${PATHS[A.path].name}</b></p>
        <p class="muted">${units.length} יחידות: ${units.map((u) => u.title).join(" · ")}</p><p>${date}</p></div>`,
    }], { fileName: `תעודת סיום – ${name}` });
  } }, "📜 תעודת סיום (PDF)");
}

// ---------------- a unit ----------------
export function aiUnitView(params = {}) {
  const unit = findUnit(params.id);
  if (!unit) { location.hash = "#/"; return { el: h("div") }; }
  const subject = store.subject;
  let ctrl = null;
  const st = () => store.unitState(unit.id);
  const units = pathUnits(store.adult.path);
  const idx = units.findIndex((u) => u.id === unit.id);
  const nextUnit = units[idx + 1];

  const statusLine = h("div", { class: "unit-status" });
  const syncStatus = () => {
    const s = st();
    statusLine.replaceChildren(
      h("span", { class: "tag" + (s.lesson ? " ok" : "") }, s.lesson ? "✓ הסבר" : "1. הסבר"),
      h("span", { class: "tag" + (s.exercise ? " ok" : "") }, s.exercise ? "✓ תרגול" : "2. תרגול"),
      h("span", { class: "tag" + (s.quiz ? " ok" : "") }, s.quiz ? `✓ בוחן ${s.quizScore}/4` : "3. בוחן"));
    if (s.exercise && s.quiz && !s.done) { store.setUnitState(unit.id, { done: true }); toast("🎉 היחידה הושלמה!"); syncStatus(); doneBox.hidden = false; }
  };

  // 1. lesson
  const lessonBody = h("div", { class: "q-text" });
  const lessonTools = h("div", { class: "row" });
  const lessonCard = h("article", { class: "q-card" }, h("div", { class: "q-meta" }, h("b", {}, "1. הסבר קצר")), lessonBody, lessonTools);
  async function loadLesson(force = false) {
    if (st().lessonText && !force) { showLesson(st().lessonText); return; }
    lessonBody.replaceChildren(loading("מכינה הסבר…"));
    ctrl = new AbortController();
    try {
      const text = await askTutor({ mode: "ai-lesson", subject, signal: ctrl.signal,
        messages: [{ role: "user", content: `יחידה: ${unit.title}\nמטרה: ${unit.goal}` }],
        onText: (t) => setRich(lessonBody, t) });
      store.setUnitState(unit.id, { lessonText: text, lesson: true });
      showLesson(text);
      syncStatus();
    } catch (e) {
      if (e.name !== "AbortError") lessonBody.replaceChildren(errorBox(e.message, () => loadLesson(force)));
    }
  }
  function showLesson(text) {
    setRich(lessonBody, text);
    lessonTools.replaceChildren(speakBtn(() => text),
      goodnotesButton("📤 שמירה כ-PDF", () => ({ title: unit.title, blocks: [{ md: text }] })),
      h("button", { type: "button", class: "btn small ghost", onclick: () => loadLesson(true) }, "הסבר אחר ↻"));
  }

  // 2. exercise
  const composer = new Composer({ placeholder: gx("כתבי כאן את הפרומפט שלך…"), mic: true });
  const runOut = h("div", { class: "run-out", hidden: true });
  const fbOut = h("div", {});
  let lastRun = "";
  const runBtn = h("button", { type: "button", class: "btn primary", onclick: async () => {
    const v = composer.value();
    if (!v.text) return toast("כתבו קודם פרומפט");
    runBtn.disabled = true;
    runOut.hidden = false;
    runOut.replaceChildren(h("div", { class: "run-label" }, "🤖 התשובה של ה-AI"), loading("ה-AI עונה…"));
    const body = h("div", { class: "q-text" });
    ctrl = new AbortController();
    try {
      lastRun = await askTutor({ mode: "ai-run", subject, signal: ctrl.signal, messages: [{ role: "user", content: v.text }],
        onText: (t) => { runOut.replaceChildren(h("div", { class: "run-label" }, "🤖 התשובה של ה-AI"), body); setRich(body, t); } });
      fbBtn.disabled = false;
    } catch (e) {
      if (e.name !== "AbortError") runOut.replaceChildren(errorBox(e.message));
    } finally { runBtn.disabled = false; }
  } }, "▶️ הרצה ב-AI");
  const fbBtn = h("button", { type: "button", class: "btn", disabled: true, onclick: async () => {
    const v = composer.value();
    fbBtn.disabled = true;
    fbOut.replaceChildren(loading("המורה בודקת…"));
    ctrl = new AbortController();
    try {
      const raw = await askTutor({ mode: "ai-feedback", subject, signal: ctrl.signal, messages: [{ role: "user", content:
        `התרגיל: ${unit.exercise.task}\nקריטריונים:\n${unit.exercise.criteria.map((c, i) => `${i + 1}. ${c}`).join("\n")}\n\nהפרומפט של הלומד/ת:\n${v.text}\n\nהתשובה שכלי ה-AI החזיר:\n${lastRun.slice(0, 6000)}` }] });
      const r = extractJSON(raw);
      const passed = !!r.passed;
      if (passed) { store.setUnitState(unit.id, { exercise: true }); syncStatus(); }
      const fb = h("div", {}); setRich(fb, r.feedback || "");
      fbOut.replaceChildren(h("div", { class: `feedback ${passed ? "good" : "mid"}` },
        h("div", { class: "score" }, passed ? "✓" : "↻"),
        h("div", {},
          h("b", {}, passed ? "התרגיל עבר!" : gx("כמעט – נסי לשפר ולהריץ שוב")),
          h("ul", { class: "crit" }, ...(r.criteria || []).map((c) => h("li", { class: c.met ? "ok" : "no" }, `${c.met ? "✓" : "✗"} ${c.name}`, c.note ? h("small", { class: "muted" }, ` – ${c.note}`) : null))),
          fb,
          r.better_prompt ? h("details", { class: "sol" }, h("summary", {}, "💡 גרסה משופרת של הפרומפט"),
            h("pre", { class: "better", dir: "auto" }, r.better_prompt),
            h("button", { type: "button", class: "btn small", onclick: () => { composer.text.value = r.better_prompt; composer.autosize(); composer.text.focus(); } }, "להשתמש בגרסה הזו")) : null)));
    } catch (e) {
      if (e.name !== "AbortError") fbOut.replaceChildren(errorBox(e.message));
    } finally { fbBtn.disabled = false; }
  } }, "✓ משוב מהמורה");
  const exCard = h("article", { class: "q-card" },
    h("div", { class: "q-meta" }, h("b", {}, "2. תרגול עם כלי AI")),
    h("p", {}, h("b", {}, "המשימה: "), unit.exercise.task),
    h("p", { class: "muted small" }, "התרגיל עובר כש:"),
    h("ul", { class: "crit" }, ...unit.exercise.criteria.map((c) => h("li", {}, c))),
    composer.el,
    h("div", { class: "row" }, runBtn, fbBtn),
    h("p", { class: "muted small" }, "קודם מריצים ורואים מה ה-AI עונה, ואחר כך מבקשים משוב. אפשר לשפר ולהריץ שוב כמה פעמים שרוצים. לא לכתוב פרטים אישיים רגישים."),
    runOut, fbOut);

  // 3. quiz
  const quizBody = h("div", {});
  const quizBtn = h("button", { type: "button", class: "btn primary", onclick: () => makeQuiz() }, "צור בוחן");
  async function makeQuiz() {
    quizBody.replaceChildren(loading("מכינה בוחן…"));
    ctrl = new AbortController();
    try {
      const raw = await askTutor({ mode: "ai-quiz", subject, signal: ctrl.signal, messages: [{ role: "user", content: `יחידה: ${unit.title}\nמטרה: ${unit.goal}${st().lessonText ? `\n\nההסבר שהלומד/ת קיבל/ה:\n${st().lessonText.slice(0, 4000)}` : ""}` }] });
      const qs = (extractJSON(raw).questions || []).slice(0, 4);
      if (!qs.length) throw new Error("הבוחן שהתקבל ריק – נסו שוב");
      const forms = qs.map((q, qi) => h("fieldset", { class: "quiz-q" },
        h("legend", {}, `${qi + 1}. ${q.q}`),
        ...q.options.map((o, oi) => h("label", { class: "quiz-opt" }, h("input", { type: "radio", name: `q${qi}`, value: String(oi) }), h("span", {}, o)))));
      const check = h("button", { type: "button", class: "btn primary", onclick: () => {
        let score = 0;
        forms.forEach((f, qi) => {
          const sel = f.querySelector("input:checked");
          const ok = sel && +sel.value === +qs[qi].correct;
          if (ok) score++;
          f.querySelectorAll(".quiz-opt").forEach((l, oi) => l.classList.toggle("right", oi === +qs[qi].correct));
          f.querySelector(".explain")?.remove();
          f.append(h("p", { class: "explain " + (ok ? "ok-text" : "bad-text") }, `${ok ? "✓ נכון" : "✗ לא נכון"} – ${qs[qi].explain || ""}`));
        });
        const passed = score >= 3;
        if (passed) store.setUnitState(unit.id, { quiz: true, quizScore: score });
        toast(passed ? `✓ ${score}/4 – הבוחן עבר` : `${score}/4 – צריך 3 לפחות. אפשר לנסות בוחן חדש`, 5000);
        syncStatus();
      } }, "בדיקה");
      quizBody.replaceChildren(...forms, h("div", { class: "row" }, check, h("button", { type: "button", class: "btn ghost", onclick: makeQuiz }, "בוחן חדש ↻")));
    } catch (e) {
      if (e.name !== "AbortError") quizBody.replaceChildren(errorBox(e.message, makeQuiz));
    }
  }
  const quizCard = h("article", { class: "q-card" }, h("div", { class: "q-meta" }, h("b", {}, "3. בוחן קצר")),
    h("p", { class: "muted small" }, "4 שאלות. עוברים עם 3 תשובות נכונות."), quizBody, h("div", { class: "row" }, quizBtn));

  const doneBox = h("div", { class: "feedback good", hidden: !st().done },
    h("div", { class: "score" }, "🎉"),
    h("div", {}, h("b", {}, "היחידה הושלמה!"),
      h("div", { class: "row" }, nextUnit ? h("a", { class: "btn primary", href: `#/unit?id=${nextUnit.id}` }, `ליחידה הבאה: ${nextUnit.title} ←`) : h("a", { class: "btn primary", href: "#/" }, "לסיום הקורס ←"))));

  const el = h("section", { class: "ai-unit" },
    h("div", { class: "view-head" }, h("h2", {}, `יחידה ${idx + 1}: ${unit.title}`), h("a", { class: "btn ghost small", href: "#/" }, "כל היחידות")),
    h("p", { class: "muted" }, `🎯 בסוף היחידה: ${unit.goal}`),
    statusLine, lessonCard, exCard, quizCard, doneBox);
  syncStatus();
  loadLesson();
  return { el, cleanup: () => { ctrl?.abort(); stopSpeaking(); } };
}

import { h, toast } from "../render.js";
import { g } from "../gender.js";
import { store } from "../store.js";
import { checkGeminiKey, modelLabel } from "../api.js";
import { speak, unlockSpeech, voiceInfo } from "../speech.js";
import { SUBJECTS, SUBJECT_IDS } from "../curriculum.js";
import { applyChrome, enabledSubjects } from "../chrome.js";

export function settingsView() {
  const S = store.settings;
  const link = (href, text) => h("a", { href, target: "_blank", rel: "noopener" }, text || href.replace(/^https:\/\//, ""));

  // ---------- 1. the student ----------
  const name = h("input", { class: "input", value: S.name || "ליה", "aria-label": "שם התלמיד/ה" });
  // Female / male: how the tutor and the app address the student.
  let gender = S.gender === "male" ? "male" : "female";
  const genderBtns = [["female", "נקבה"], ["male", "זכר"]].map(([v, t]) => {
    const b = h("button", { type: "button", class: "seg-btn", "aria-pressed": String(gender === v) }, t);
    b.addEventListener("click", () => {
      gender = v;
      genderBtns.forEach((x, i) => x.setAttribute("aria-pressed", String(["female", "male"][i] === v)));
      about.placeholder = v === "male" ? "למשל: אוהב אתגרים, מתקשה בגאומטריה, לומד בכיתה מדעית…" : "למשל: אוהבת אתגרים, מתקשה בגאומטריה, לומדת בכיתה מדעית…";
    });
    return b;
  });
  const grade = h("select", { class: "select", "aria-label": "כיתה" },
    ...[["י", "כיתה י׳"], ["יא", "כיתה יא׳"], ["יב", "כיתה יב׳"]].map(([v, t]) => h("option", { value: v }, t)));
  grade.value = S.grade || "י";
  const about = h("textarea", { class: "input about", rows: 3, placeholder: g("למשל: אוהבת אתגרים, מתקשה בגאומטריה, לומדת בכיתה מדעית…", "למשל: אוהב אתגרים, מתקשה בגאומטריה, לומד בכיתה מדעית…") });
  about.value = S.about || "";
  const subjectBoxes = SUBJECT_IDS.map((id) => {
    const cb = h("input", { type: "checkbox", value: id, checked: enabledSubjects().includes(id) });
    return { id, cb, el: h("label", { class: "check" }, cb, h("span", {}, SUBJECTS[id].full)) };
  });
  const saveStudent = h("button", { class: "btn primary", type: "button", onclick: () => {
    const subjects = subjectBoxes.filter((b) => b.cb.checked).map((b) => b.id);
    if (!subjects.length) return toast("צריך לבחור לפחות מקצוע אחד");
    store.setSetting("name", name.value.trim() || "ליה");
    store.setSetting("gender", gender);
    store.setSetting("track", track);
    store.setSetting("grade", grade.value);
    store.setSetting("about", about.value.trim());
    store.setSetting("subjects", subjects);
    applyChrome();
    toast("נשמר ✓");
    location.hash === "#/settings" && window.dispatchEvent(new HashChangeEvent("hashchange"));
  } }, "שמירה");

  // Who uses the app: a high-school student, or an adult taking the AI courses.
  let track = S.track === "adult" ? "adult" : "school";
  const schoolOnly = [];
  const syncTrack = () => schoolOnly.forEach((el) => { el.hidden = track === "adult"; });
  const trackBtns = [["school", "🎒 תלמיד/ה בתיכון"], ["adult", "🧑‍💼 מבוגר/ת – קורסי AI"]].map(([v, t]) => {
    const b = h("button", { type: "button", class: "seg-btn", "aria-pressed": String(track === v) }, t);
    b.addEventListener("click", () => { track = v; trackBtns.forEach((x, i) => x.setAttribute("aria-pressed", String(["school", "adult"][i] === v))); syncTrack(); });
    return b;
  });
  const gradeField = h("label", { class: "field col" }, h("span", {}, "כיתה"), grade,
    h("small", { class: "muted" }, "קובעת את נושאי ברירת המחדל בתרגול ובמבחנים, כל עוד לא סימנתם נושאים במסך 🗂️ הסילבוס."));
  const subjectsField = h("div", { class: "field col" }, h("span", {}, "מקצועות – סמנו את המקצועות שלומדים"),
    h("div", { class: "checks" }, ...subjectBoxes.map((b) => b.el)),
    h("small", { class: "muted" }, "רק המקצועות שמסומנים יופיעו בראש המסך."));
  schoolOnly.push(gradeField, subjectsField);

  const studentBox = h("div", { class: "box" },
    h("div", { class: "field col" }, h("span", {}, "מי משתמש/ת באפליקציה?"),
      h("div", { class: "seg wrap", role: "group", "aria-label": "סוג משתמש" }, ...trackBtns),
      h("small", { class: "muted" }, "תלמידי תיכון – מקצועות בגרות. מבוגרים – קורסי AI (שימוש ב-AI בעבודה, בעסק, בבית ובגיל הזהב). לכל אחד מסך בית, תוכן והתקדמות משלו.")),
    h("label", { class: "field col" }, h("span", {}, "שם"), name,
      h("small", { class: "muted" }, "ברירת המחדל היא ליה. אפשר לשנות לשם של התלמיד/ה – המורה יפנה בשם הזה, והוא יופיע בראש המסך.")),
    h("div", { class: "field col" }, h("span", {}, "מגדר"),
      h("div", { class: "seg", role: "group", "aria-label": "מגדר" }, ...genderBtns),
      h("small", { class: "muted" }, "המורה והאפליקציה יפנו בהתאם (\"צלמי\" / \"צלם\"). ברירת המחדל: נקבה.")),
    gradeField,
    h("label", { class: "field col" }, h("span", {}, "מה כדאי שהמורה יידע (לא חובה)"), about),
    subjectsField,
    h("div", { class: "row" }, saveStudent));
  syncTrack();

  // ---------- 2. connecting the tutor (AI) ----------
  const provider = h("select", { class: "select" },
    h("option", { value: "gemini" }, "Gemini של גוגל (חינמי או בתשלום – לפי המפתח)"),
    h("option", { value: "claude" }, "Claude (רק אם הותקן שרת Netlify – ראו README)"));
  provider.value = S.provider || "gemini";

  const key = h("input", { class: "input", type: "password", value: S.geminiKey, autocomplete: "off", placeholder: "AIza…", dir: "ltr", "aria-label": "מפתח Gemini" });
  key.addEventListener("change", () => store.setSetting("geminiKey", key.value.trim()));
  const model = h("select", { class: "select", dir: "ltr", "aria-label": "מודל" });
  const status = h("p", { class: "small" });
  const connState = h("p", { class: "conn-state" });
  const syncConn = () => {
    const ok = store.settings.provider === "claude" || !!store.settings.geminiKey;
    connState.className = "conn-state " + (ok ? "ok" : "bad");
    connState.textContent = store.settings.provider === "claude" ? "ספק: Claude דרך שרת"
      : store.settings.geminiKey ? `✓ מחובר${store.settings.geminiModel ? ` · מודל ${store.settings.geminiModel}` : ""}`
      : "⚠️ המורה עוד לא מחובר – עקבו אחרי 3 השלבים כאן למטה";
  };
  const fillModels = (list, chosen) => {
    model.replaceChildren(...(list.length ? list : ["gemini-4-hydrogen"]).map((m) => h("option", { value: m }, modelLabel(m))));
    if (chosen && list.includes(chosen)) model.value = chosen;
  };
  fillModels(S.geminiModels || [], S.geminiModel);
  // Picking a model by hand is saved right away and kept on later refreshes.
  model.addEventListener("change", () => {
    store.setSetting("geminiModel", model.value);
    store.setSetting("geminiModelManual", true);
    syncConn();
    toast("המודל נשמר ✓");
  });

  const check = h("button", { class: "btn primary", type: "button", onclick: async () => {
    const k = key.value.trim();
    if (!k) return toast("הדביקו קודם את המפתח");
    check.disabled = true;
    status.textContent = "בודקת…";
    try {
      const list = await checkGeminiKey(k);
      if (!list.length) throw new Error("המפתח תקין אבל אין מודלים זמינים");
      store.setSetting("geminiKey", k);
      store.setSetting("provider", "gemini");
      store.setSetting("geminiModels", list.slice(0, 8));
      store.setSetting("geminiModel", list[0]);
      store.setSetting("geminiModelManual", false);
      store.setSetting("modelsCheckedAt", Date.now());
      fillModels(list.slice(0, 8), list[0]);
      status.textContent = `✓ מחובר! נבחר המודל ${list[0]}. אפשר להתחיל ללמוד.`;
      status.className = "small ok-text";
    } catch (e) {
      status.textContent = `⚠️ ${e.message} – ראו "פתרון בעיות" למטה`;
      status.className = "small bad-text";
    } finally {
      check.disabled = false;
      syncConn();
    }
  } }, "בדיקת חיבור ושמירה");

  const step = (n, title, ...body) => h("div", { class: "step" }, h("div", { class: "step-n" }, n), h("div", { class: "step-body" }, h("b", {}, title), ...body));
  const geminiBox = h("div", {},
    step("1", "יוצרים מפתח API בגוגל (פעם אחת, כ-3 דקות)",
      h("ol", {},
        h("li", {}, "נכנסים ל-", link("https://aistudio.google.com/apikey"), " ומתחברים עם חשבון גוגל (של ההורה)."),
        h("li", {}, "לוחצים ", h("b", {}, "Create API key"), ". אם מבקשים לבחור פרויקט – בוחרים ", h("b", {}, "Create project"), ", נותנים שם (למשל \"מורה פרטי\") ולוחצים ", h("b", {}, "Create key"), "."),
        h("li", {}, "ליד המפתח לוחצים על אייקון ההעתקה (שני ריבועים). המפתח מתחיל ב-", h("code", {}, "AIza"), "."))),
    step("2", "בוחרים: חינם או בתשלום",
      h("ul", {},
        h("li", {}, h("b", {}, "חינם (Free): "), "לא עולה כלום, אבל יש מגבלה של מספר שאלות ביום. כשמגיעים אליה – מחכים קצת או למחרת. במסלול החינמי גוגל רשאית להשתמש בתוכן לשיפור המודלים."),
        h("li", {}, h("b", {}, "בתשלום (מומלץ לשימוש קבוע): "), "באותו דף, ליד המפתח, לוחצים ", h("b", {}, "Set up billing"), ", מוסיפים כרטיס אשראי ומטעינים קרדיט (למשל 10$). אחרי זה ליד המפתח כתוב ", h("b", {}, "Tier 1"), ". עלות משוערת: 1–3 סנט לשאלה – בדרך כלל כמה דולרים בחודש."),
        h("li", {}, "בתשלום מומלץ ", h("b", {}, "לא"), " להפעיל טעינה אוטומטית (auto-reload), ולהגדיר תקרת הוצאה בלשונית Billing. את השימוש רואים ב-", link("https://aistudio.google.com/usage"), "."),
        h("li", {}, "⚠️ מנויים כמו Google AI Pro, Gemini Advanced או ChatGPT Plus ", h("b", {}, "לא"), " עובדים עם האפליקציה – צריך מפתח API."))),
    step("3", "מחברים כאן",
      h("p", {}, "מדביקים את המפתח בשדה ולוחצים \"בדיקת חיבור ושמירה\". אמור להופיע ✓ מחובר."),
      h("label", { class: "field col" }, h("span", {}, "מפתח Gemini API"), key),
      h("div", { class: "row" }, check),
      status,
      h("p", { class: "muted small" }, "המפתח נשמר רק במכשיר הזה – בכל אייפד או אייפון מכניסים אותו פעם אחת. כל משפחה משתמשת במפתח משלה: השימוש נגבה מבעל המפתח, ולכן לא משתפים אותו.")),
    step("4", "בחירת מודל (לא חובה)",
      h("p", {}, "האפליקציה בוחרת לבד את המודל המהיר והחסכוני. לתשובות חזקות יותר (ויקרות יותר) אפשר לבחור מודל אחר:"),
      h("label", { class: "field" }, h("span", {}, "מודל"), model)),
    h("details", { class: "faq" },
      h("summary", {}, "🛠 פתרון בעיות"),
      h("dl", {},
        h("dt", {}, "\"מפתח Gemini לא תקין\""), h("dd", {}, "מעתיקים שוב את המפתח במלואו (מתחיל ב-AIza), בלי רווחים, ולוחצים שוב \"בדיקת חיבור ושמירה\"."),
        h("dt", {}, "\"אין יתרה\" / שגיאה 402"), h("dd", {}, "הפרויקט בתשלום והקרדיט נגמר. מטעינים קרדיט ב-Billing, או יוצרים מפתח חדש בפרויקט חדש (חינמי)."),
        h("dt", {}, "\"נגמרה המכסה החינמית\""), h("dd", {}, "הגעתם למגבלה של המסלול החינמי. מחכים דקה (או עד מחר), או עוברים לתשלום (שלב 2)."),
        h("dt", {}, "\"המודל לא נמצא\""), h("dd", {}, "לוחצים \"בדיקת חיבור ושמירה\" – רשימת המודלים תתעדכן."),
        h("dt", {}, "\"Gemini עמוס\""), h("dd", {}, "עומס זמני אצל גוגל. מנסים שוב בעוד רגע."),
        h("dt", {}, "לא קורה כלום / תשובה לא מגיעה"), h("dd", {}, "בודקים שיש אינטרנט. סוגרים את האפליקציה לגמרי ופותחים שוב."),
        h("dt", {}, "השינויים באפליקציה לא מופיעים"), h("dd", {}, "סוגרים ופותחים את האפליקציה פעמיים – העדכון נטען ברקע."))));

  const code = h("input", { class: "input", type: "password", value: S.accessCode, autocomplete: "off", "aria-label": "קוד גישה" });
  code.addEventListener("change", () => store.setSetting("accessCode", code.value.trim()));
  const claudeBox = h("div", { class: "box" },
    h("label", { class: "field col" }, h("span", {}, "קוד גישה לשרת"), code),
    h("p", { class: "muted small" }, "עובד רק אם האפליקציה הותקנה ב-Netlify עם מפתח Claude (ההוראות בקובץ README של הפרויקט). אם אינכם בטוחים – בחרו Gemini."));

  const syncBoxes = () => { geminiBox.hidden = provider.value !== "gemini"; claudeBox.hidden = provider.value !== "claude"; };
  provider.addEventListener("change", () => { store.setSetting("provider", provider.value); syncBoxes(); syncConn(); });
  syncBoxes();
  syncConn();

  // ---------- 3. display and writing ----------
  const pen = h("input", { type: "checkbox", checked: S.penOnly });
  pen.addEventListener("change", () => { store.setSetting("penOnly", pen.checked); toast("נשמר ✓"); });

  const el = h("section", { class: "settings" },
    h("div", { class: "view-head" }, h("h2", {}, "הגדרות")),
    h("p", { class: "muted" }, "כל מה שצריך כדי להתחיל נמצא כאן – פרטי התלמיד/ה, חיבור המורה, והסבר מלא לכל שלב."),
    h("p", {}, h("a", { class: "btn small ghost", href: "guide.html", target: "_blank", rel: "noopener" }, "📘 מדריך התקנה ושימוש מלא – לשיתוף ולהדפסה")),
    h("h3", {}, "👩‍🎓 התלמיד/ה"),
    studentBox,
    h("h3", {}, "🤖 חיבור המורה (בינה מלאכותית)"),
    connState,
    h("label", { class: "field" }, h("span", {}, "ספק"), provider),
    geminiBox, claudeBox,
    h("h3", {}, "🎨 תצוגה וכתיבה"),
    h("div", { class: "box" },
      h("label", { class: "field" }, pen, h("span", {}, "עט בלבד – כף היד והאצבע לא כותבות על משטח הכתיבה (מומלץ עם Apple Pencil)")),
      themeSwitch()),
    voiceTest(),
    h("hr"),
    h("h3", {}, "📲 התקנה על האייפד / האייפון"),
    h("ol", {},
      h("li", {}, "פותחים את האתר ב-Safari: ", link("https://itamarsbabot.github.io/-/")),
      h("li", {}, "לוחצים על כפתור השיתוף ⬆︎ ואז \"הוספה למסך הבית\"."),
      h("li", {}, "פותחים את האפליקציה מהאייקון, ומחברים את המורה (שלבים 1–3 למעלה).")),
    h("p", { class: "muted small" }, "טיפ: עם Apple Pencil אפשר גם לכתוב ישירות בתיבות הטקסט (Scribble) – הכתב יהפוך להקלדה."),
    h("hr"),
    h("h3", {}, "💾 נתונים"),
    h("p", { class: "muted small" }, "כל ההתקדמות נשמרת רק במכשיר הזה. הגיבוי לא כולל את המפתח."),
    h("div", { class: "row" },
      h("button", { class: "btn ghost", onclick: () => {
        const blob = new Blob([store.exportData()], { type: "application/json" });
        h("a", { href: URL.createObjectURL(blob), download: "tutor-progress.json" }).click();
      } }, "ייצוא גיבוי"),
      h("button", { class: "btn ghost danger", onclick: () => {
        if (confirm("למחוק את כל נתוני ההתקדמות?")) { store.resetProgress(); toast("נמחק"); }
      } }, "איפוס התקדמות")),
  );
  return { el };
}

// Dark-mode switch. Saved immediately; "follow device" clears the choice.
function themeSwitch() {
  const sysDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = () => (store.settings.theme || (sysDark() ? "dark" : "light")) === "dark";
  const input = h("input", { type: "checkbox", role: "switch", "aria-label": "מצב כהה" });
  const note = h("span", { class: "muted small" });
  const reset = h("button", { type: "button", class: "link-btn" }, "לפי הגדרות המכשיר");
  const apply = (theme) => {
    store.setSetting("theme", theme);
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    sync();
  };
  const sync = () => {
    input.checked = isDark();
    note.textContent = store.settings.theme ? "" : "(כרגע לפי המכשיר)";
    reset.hidden = !store.settings.theme;
  };
  input.addEventListener("change", () => apply(input.checked ? "dark" : "light"));
  reset.addEventListener("click", () => apply(""));
  sync();
  return h("div", { class: "switch-row" },
    h("span", {}, "🌙 מצב כהה ", note, " ", reset),
    h("label", { class: "switch" }, input, h("span", { class: "track" })));
}

// Voice check: plays a test sentence and shows what this device supports,
// with the iPad settings to look at if something is missing.
function voiceTest() {
  const info = h("dl", {});
  const show = () => {
    const v = voiceInfo();
    const row = (k, val) => [h("dt", {}, k), h("dd", {}, val)];
    info.replaceChildren(
      ...row("הקראה", v.canSpeak ? "נתמכת ✓" : "לא נתמכת ✗"),
      ...row("קול בעברית", v.hebrewVoice ? `${v.hebrewVoice} ✓` : v.voices ? "לא נמצא ✗ – צריך להוריד (פירוט למטה)" : "עוד לא ידוע – לחצו \"השמעת בדיקה\""),
      ...row("פתוח מ", v.standalone ? "אייקון במסך הבית" : "Safari"),
      ...row("דיבור במקום הקלדה", v.canListen ? "דרך כפתור 🎙️ באפליקציה" : "דרך המיקרופון שבמקלדת של האייפד 🎤"),
    );
  };
  show();
  return h("div", { class: "voice-test" },
    h("hr"),
    h("h3", {}, "🔊 בדיקת קול"),
    h("div", { class: "row" },
      h("button", { type: "button", class: "btn", onclick: () => {
        unlockSpeech();
        speak(`שלום ${store.settings.name}, זו בדיקת קול. ${g("אם את שומעת אותי", "אם אתה שומע אותי")}, ההקראה עובדת.`);
        setTimeout(show, 600);
      } }, "▶️ השמעת בדיקה")),
    info,
    h("details", {},
      h("summary", {}, "לא שומעים או שהדיבור לא עובד? מה לבדוק באייפד"),
      h("ol", {},
        h("li", {}, "שהאייפד לא במצב שקט (מרכז הבקרה ← פעמון) ושעוצמת הקול גבוהה."),
        h("li", {}, "קול עברי: הגדרות ← נגישות ← תוכן מוקרא ← קולות ← עברית ← להוריד קול (למשל Carmit)."),
        h("li", {}, "הכתבה: הגדרות ← כללי ← מקלדת ← \"הפעלת הכתבה\" דלוק, ושמקלדת עברית מותקנת."),
        h("li", {}, "מיקרופון: הגדרות ← אפליקציות ← Safari ← מיקרופון ← \"לשאול\" או \"לאפשר\"."),
        h("li", {}, "אחרי שינוי – לסגור את האפליקציה לגמרי ולפתוח שוב."))));
}

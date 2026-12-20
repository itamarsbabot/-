// The app's frame: the name in the top bar and the subject switch.
import { store } from "./store.js";
import { SUBJECTS, SUBJECT_IDS } from "./curriculum.js";
import { h } from "./render.js";

export function enabledSubjects() {
  const list = (store.settings.subjects || []).filter((s) => SUBJECT_IDS.includes(s));
  return list.length ? list : SUBJECT_IDS.slice(0, 3);
}

let changeHandler = () => true;
// fn(subject) → false to cancel (e.g. leaving an exam in progress)
export function onSubjectChange(fn) { changeHandler = fn; }

// Up to 3 subjects: tabs. More: a drop-down, so the top bar always fits.
function buildSwitch(enabled) {
  const sw = document.querySelector(".subject-switch");
  if (!sw) return;
  sw.hidden = enabled.length < 2 || store.settings.track === "adult";
  if (enabled.length <= 3) {
    sw.className = "subject-switch";
    sw.setAttribute("role", "tablist");
    sw.replaceChildren(...enabled.map((id) => {
      const s = SUBJECTS[id];
      const label = s.short && s.short !== s.name
        ? [h("span", { class: "lbl-full" }, s.name), h("span", { class: "lbl-short" }, s.short)]
        : [s.name];
      const b = h("button", { type: "button", role: "tab", title: s.name }, ...label);
      b.dataset.subject = id;
      b.classList.toggle("on", id === store.subject);
      b.setAttribute("aria-selected", id === store.subject);
      b.addEventListener("click", () => changeHandler(id));
      return b;
    }));
  } else {
    sw.className = "subject-switch as-select";
    sw.removeAttribute("role");
    const sel = h("select", { class: "subject-select", "aria-label": "מקצוע" },
      ...enabled.map((id) => h("option", { value: id }, SUBJECTS[id].name)));
    sel.value = store.subject;
    sel.addEventListener("change", () => { if (!changeHandler(sel.value)) sel.value = store.subject; });
    sw.replaceChildren(sel);
  }
}

export function applyChrome() {
  const name = store.settings.name || "ליה";
  const brand = document.querySelector(".brand span");
  if (brand) brand.textContent = `המורה של ${name}`;
  document.title = `המורה של ${name}`;

  // If the current subject was turned off, move to the first chosen one.
  const enabled = enabledSubjects();
  if (!enabled.includes(store.subject)) store.setSetting("subject", enabled[0]);
  buildSwitch(enabled);
  document.documentElement.dataset.subject = store.subject;
}

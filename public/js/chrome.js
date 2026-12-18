// The app's frame: the name in the top bar and which subject tabs show.
import { store } from "./store.js";
import { SUBJECT_IDS } from "./curriculum.js";

export function enabledSubjects() {
  const list = (store.settings.subjects || []).filter((s) => SUBJECT_IDS.includes(s));
  return list.length ? list : SUBJECT_IDS;
}

export function applyChrome() {
  const name = store.settings.name || "ליה";
  const brand = document.querySelector(".brand span");
  if (brand) brand.textContent = `המורה של ${name}`;
  document.title = `המורה של ${name}`;

  // Only the subjects she studies; if the current one was turned off, move to the first.
  const enabled = enabledSubjects();
  if (!enabled.includes(store.subject)) store.setSetting("subject", enabled[0]);
  for (const b of document.querySelectorAll("[data-subject]")) {
    b.hidden = !enabled.includes(b.dataset.subject);
    b.classList.toggle("on", b.dataset.subject === store.subject);
    b.setAttribute("aria-selected", b.dataset.subject === store.subject);
  }
  const sw = document.querySelector(".subject-switch");
  if (sw) sw.hidden = enabled.length < 2;
  document.documentElement.dataset.subject = store.subject;
}

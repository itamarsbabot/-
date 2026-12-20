import { store } from "./store.js";
import { homeView } from "./views/home.js";
import { chatView } from "./views/chat.js";
import { practiceView } from "./views/practice.js";
import { testView } from "./views/test.js";
import { progressView } from "./views/progress.js";
import { settingsView } from "./views/settings.js";
import { guard } from "./guard.js";
import { syllabusView } from "./views/syllabus.js";
import { seedLearnedTopics } from "./topics.js";
import { applyChrome, onSubjectChange } from "./chrome.js";
import { refreshModels } from "./api.js";
import { adultHomeView, aiUnitView } from "./views/adult.js";

const adult = () => store.settings.track === "adult";
// Adults see only the AI courses; school screens send them back home.
const school = (view) => (p) => (adult() ? adultHomeView(p) : view(p));

seedLearnedTopics();
// Keep the Gemini model list current (new models, retired ones) – quietly.
refreshModels().catch(() => {});

const routes = {
  "": (p) => (adult() ? adultHomeView(p) : homeView(p)),
  tutor: (p) => chatView(adult() ? "ai-chat" : "tutor", p),
  homework: school((p) => chatView("homework", p)),
  practice: school(practiceView),
  quiz: school((p) => testView("quiz", p)),
  exam: school((p) => testView("exam", p)),
  progress: school(progressView),
  settings: settingsView,
  syllabus: school(syllabusView),
  unit: (p) => (adult() ? aiUnitView(p) : homeView(p)),
};

let cleanup = null;

function parse() {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  return { name: path, params: Object.fromEntries(new URLSearchParams(query)) };
}

async function render() {
  const { name, params } = parse();
  const view = routes[name] || homeView;
  cleanup?.();
  cleanup = null;
  const main = document.getElementById("view");
  main.replaceChildren();
  const result = await view(params);
  if (result?.el) main.append(result.el);
  cleanup = result?.cleanup || null;
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

let lastHash = location.hash;
window.addEventListener("hashchange", () => {
  if (guard.leave && !guard.leave()) {
    history.replaceState(null, "", lastHash);
    return;
  }
  guard.leave = null;
  lastHash = location.hash;
  render();
});

window.addEventListener("beforeunload", (e) => {
  if (guard.leave) { e.preventDefault(); e.returnValue = ""; }
});

// Subject switch in the top bar (built by chrome.js from the chosen subjects).
onSubjectChange((subject) => {
  if (subject === store.subject) return true;
  if (guard.leave && !guard.leave()) return false;
  guard.leave = null;
  store.setSetting("subject", subject);
  applyChrome();
  render();
  return true;
});
applyChrome();

// Wait for KaTeX/marked (deferred scripts) before the first render.
window.addEventListener("load", render);

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

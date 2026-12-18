// Answer box: keyboard text + quick math symbols + Apple Pencil pad + photo.
import { h, toast } from "./render.js";
import { gx } from "./gender.js";
import { PencilPad } from "./pad.js";
import { fileToAttachment, ATTACH_ACCEPT } from "./goodnotes.js";
import { canListen, listen, canUseRecognition } from "./speech.js";

const SYMBOLS = [
  ["√", "√"], ["²", "²"], ["³", "³"], ["^", "^"], ["π", "π"], ["°", "°"],
  ["≤", "≤"], ["≥", "≥"], ["≠", "≠"], ["±", "±"], ["·", "·"], ["÷", "÷"],
  ["∞", "∞"], ["Δ", "Δ"], ["α", "α"], ["β", "β"], ["θ", "θ"], ["μ", "μ"],
  ["→", "→"], ["⇐", "⇐"], ["⇔", "⇔"], ["∈", "∈"], ["∪", "∪"], ["½", "½"],
];

export class Composer {
  constructor({ placeholder = "כתבי כאן…", sendLabel = null, onSend = null, padOpen = false, compact = false, mic = false, onDictated = null } = {}) {
    this.images = [];
    this.pad = null;
    this.onSend = onSend;
    this.onDictated = onDictated;
    this.stopListening = null;

    this.text = h("textarea", { class: "comp-text", rows: compact ? 1 : 3, placeholder: gx(placeholder), dir: "auto" });
    this.text.addEventListener("input", () => this.autosize());
    // Paste an image (e.g. copied in GoodNotes with the lasso tool, or a screenshot).
    this.text.addEventListener("paste", (e) => {
      const files = [...(e.clipboardData?.items || [])].filter((it) => it.kind === "file").map((it) => it.getAsFile()).filter(Boolean);
      if (files.length) { e.preventDefault(); this.addFiles(files); }
    });
    this.text.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && this.onSend) { e.preventDefault(); this.send(); }
    });

    // One scrollable row of symbols, with a button to fold it away.
    this.symBar = h("div", { class: "sym-wrap", hidden: true },
      h("div", { class: "sym-bar" },
        ...SYMBOLS.map(([label, ins]) => h("button", { type: "button", class: "sym", onclick: () => this.insert(ins) }, label))),
      h("button", { type: "button", class: "sym-close", "aria-label": "סגירת הסימנים", title: "סגירה", onclick: () => this.toggleSymbols(false) }, "⌄"));

    this.thumbs = h("div", { class: "thumbs" });
    this.padHolder = h("div", { class: "pad-holder" });

    this.file = h("input", { type: "file", accept: ATTACH_ACCEPT, multiple: true, hidden: true, onchange: (e) => this.addFiles(e.target.files) });

    this.padBtn = h("button", { type: "button", class: "chip", onclick: () => this.togglePad() }, "✏️ כתב יד");
    const actions = h("div", { class: "comp-actions" },
      this.padBtn,
      h("button", { type: "button", class: "chip", onclick: () => this.file.click() }, "📷 תמונה / קובץ"),
      this.symBtn = h("button", { type: "button", class: "chip", onclick: () => this.toggleSymbols() }, "∑ סימנים"),
      h("span", { class: "spacer" }),
      mic && canListen ? (this.micBtn = h("button", { type: "button", class: "mic-btn", "aria-label": "דיבור", title: gx("לחצי ודברי"), onclick: () => this.toggleMic() }, "🎙️")) : null,
      sendLabel && h("button", { type: "button", class: "btn primary", onclick: () => this.send() }, sendLabel),
    );

    this.el = h("div", { class: "composer" + (compact ? " compact" : "") }, this.padHolder, this.thumbs, this.text, this.symBar, actions, this.file);
    if (padOpen) queueMicrotask(() => this.togglePad(true));
  }

  toggleSymbols(force) {
    this.symBar.hidden = !(force ?? this.symBar.hidden);
    this.symBtn.classList.toggle("on", !this.symBar.hidden);
  }

  // Dictation: speak in Hebrew, the text appears in the box.
  toggleMic() {
    if (this.stopListening) { this.stopListening(); return; }
    // In the Home Screen app, Safari's recognition doesn't work – use the keyboard's 🎤.
    if (!canUseRecognition()) { this.keyboardDictation(); return; }
    const before = this.text.value ? this.text.value.trimEnd() + " " : "";
    this.micBtn.classList.add("on");
    try {
      this.stopListening = listen({
        onText: (t) => { this.text.value = before + t; this.autosize(); },
        onEnd: (finalText) => {
          this.stopListening = null;
          this.micBtn.classList.remove("on");
          if (finalText && this.onDictated) this.onDictated();
        },
        onError: (err) => {
          if (err === "no-speech" || err === "aborted") toast("לא שמעתי – לחצי 🎙️ ודברי");
          else this.keyboardDictation();
        },
      });
    } catch {
      this.micBtn.classList.remove("on");
      this.stopListening = null;
      this.keyboardDictation();
    }
  }

  // The iPad's own dictation: works everywhere, in Hebrew. Opens the keyboard and shows how.
  keyboardDictation() {
    this.text.focus();
    if (!this.dictHint) {
      this.dictHint = h("div", { class: "dict-hint", role: "status" },
        gx("🎤 לחצי על "), h("b", {}, "המיקרופון שבמקלדת"), gx(" ודברי. עם מקלדת חיצונית: מקש 🎤 במקלדת, או כפתור 🎤 בפס הקטן שבתחתית המסך. כשתסיימי – לחצי שליחה."),
        h("button", { type: "button", class: "link-btn", onclick: () => this.hideDictHint() }, "הבנתי"));
      this.text.before(this.dictHint);
    }
    clearTimeout(this.dictTimer);
    this.dictTimer = setTimeout(() => this.hideDictHint(), 12000);
  }

  hideDictHint() {
    this.dictHint?.remove();
    this.dictHint = null;
  }

  autosize() {
    this.text.style.height = "auto";
    this.text.style.height = Math.min(320, this.text.scrollHeight + 2) + "px";
  }

  insert(s) {
    const t = this.text;
    const a = t.selectionStart ?? t.value.length, b = t.selectionEnd ?? a;
    t.value = t.value.slice(0, a) + s + t.value.slice(b);
    t.selectionStart = t.selectionEnd = a + s.length;
    t.focus();
  }

  togglePad(force) {
    const open = force ?? !this.pad;
    if (open && !this.pad) {
      this.pad = new PencilPad({ height: 340 });
      this.padHolder.append(this.pad.el);
    } else if (!open && this.pad) {
      if (!this.pad.isEmpty() && !confirm("לסגור את משטח הכתיבה? מה שכתבת יימחק.")) return;
      this.pad.destroy();
      this.pad.el.remove();
      this.pad = null;
    }
    this.padBtn.classList.toggle("on", !!this.pad);
  }

  async addFiles(files) {
    for (const f of files) {
      try {
        this.images.push(await fileToAttachment(f));
      } catch (e) {
        toast(e?.message?.includes("גדול") ? e.message : "לא הצלחתי לקרוא את הקובץ", 5000);
      }
    }
    this.file.value = "";
    this.renderThumbs();
  }

  renderThumbs() {
    this.thumbs.replaceChildren(...this.images.map((im, i) =>
      h("div", { class: "thumb" }, im.pdf ? h("span", { class: "thumb-file" }, "📄 ", im.name || "PDF") : h("img", { src: im.preview, alt: "תמונה מצורפת" }),
        h("button", { type: "button", "aria-label": "הסר", onclick: () => { this.images.splice(i, 1); this.renderThumbs(); } }, "×"))));
  }

  // {text, images:[{mediaType,data,preview}]} including the handwriting as an image.
  value() {
    const images = [...this.images];
    const ink = this.pad?.toImage();
    if (ink) images.push({ ...ink, handwriting: true });
    return { text: this.text.value.trim(), images };
  }

  isEmpty() {
    const v = this.value();
    return !v.text && !v.images.length;
  }

  clear() {
    this.text.value = "";
    this.images = [];
    this.renderThumbs();
    this.pad?.clear();
    this.autosize();
  }

  send() {
    if (!this.onSend) return;
    if (this.isEmpty()) { toast("כתבי משהו, צרפי תמונה או כתבי בעט"); return; }
    this.onSend(this.value());
  }
}

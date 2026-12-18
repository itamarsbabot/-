// Addressing the student as female (default) or male, from settings.
import { store } from "./store.js";

export const isMale = () => store.settings.gender === "male";
export const g = (female, male) => (isMale() ? male : female);

// Words the app says TO the student (or the student says about herself).
// Words aimed at the tutor ("בדקי", "תני", "תגידי", "שאלי אותי") are left alone.
const MAP = {
  "צלמי": "צלם", "כתבי": "כתוב", "בחרי": "בחר", "נסי": "נסה", "הכניסי": "הכנס", "סמני": "סמן",
  "לחצי": "לחץ", "דברי": "דבר", "תקבלי": "תקבל", "פתחי": "פתח", "צרפי": "צרף", "הקלידי": "הקלד",
  "ראי": "ראה", "תגיעי": "תגיע", "תצטרכי": "תצטרך", "תסיימי": "תסיים", "שתגיעי": "שתגיע", "כשתצטרכי": "כשתצטרך",
  "כשתסיימי": "כשתסיים", "עובדת": "עובד", "צריכה": "צריך", "אוהבת": "אוהב", "לומדת": "לומד", "מתקשה": "מתקשה",
  "הורידי": "הורד", "הדביקי": "הדבק", "חכי": "חכה", "תוכלי": "תוכל", "השתמשי": "השתמש",
};

export function gx(text) {
  if (!isMale() || !text) return text;
  return String(text).replace(/[\u05D0-\u05EA]+/g, (w) => {
    if (MAP[w]) return MAP[w];
    const p = w[0], rest = w.slice(1);
    if ("וש".includes(p) && MAP[rest]) return p + MAP[rest];
    return w;
  });
}

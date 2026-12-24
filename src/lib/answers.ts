/** Case, spacing, typographic apostrophes and the encoding of accents never make an answer wrong. */
function normalize(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function withoutAccents(text: string): string {
  return normalize(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * "accents": right letters, wrong or missing accents. Said to the learner because
 * the accent can be another form of the verb ("hatte" / "hätte", "hablo" / "habló").
 */
export function compareAnswer(expected: string, given: string): "exact" | "accents" | "wrong" {
  if (normalize(expected) === normalize(given)) return "exact";
  return withoutAccents(expected) === withoutAccents(given) ? "accents" : "wrong";
}

/** "suis allé/allée" is "suis allé" or "suis allée". Nothing when no word has several whole forms. */
function wordForms(form: string): string[] {
  const words = form.split(/\s+/);
  const index = words.findIndex((word) => word.includes("/") && word.split("/").every((part) => part.length > 1));
  if (index < 0) return [];
  return words[index].split("/").map((part) => words.map((word, i) => (i === index ? part : word)).join(" "));
}

/**
 * A form that has several is written "gehe / geh": any one of them is right, and so are all of
 * them. Without spaces ("hablara/hablase") they count as such only when each is as long as the
 * others, as "allé/e" is one form. When only one word has several forms ("suis allé/allée"), the
 * rest of the answer goes with each of them.
 */
export function compareForm(expected: string, given: string): "exact" | "accents" | "wrong" {
  const words = (form: string) => form.split(/\s+/).length;
  const spaced = expected.split(/\s+\/\s+/);
  const parts = spaced.length > 1 ? spaced : expected.split("/");
  const alternatives = parts.every((part) => part.length > 1 && words(part) === words(parts[0]));
  const forms = spaced.length > 1 || alternatives ? parts : wordForms(expected);
  const results = [expected, ...forms].map((form) => compareAnswer(form, given));
  return results.includes("exact") ? "exact" : results.includes("accents") ? "accents" : "wrong";
}

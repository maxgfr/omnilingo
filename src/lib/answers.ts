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

/**
 * A form that has several is written "gehe / geh": any one of them is right, and so are all of
 * them. Without spaces ("hablara/hablase") they count as such only when each is as long as the
 * others, as "allé/e" is one form.
 */
export function compareForm(expected: string, given: string): "exact" | "accents" | "wrong" {
  const words = (form: string) => form.split(/\s+/).length;
  const spaced = expected.split(/\s+\/\s+/);
  const parts = spaced.length > 1 ? spaced : expected.split("/");
  const alternatives = parts.every((part) => part.length > 1 && words(part) === words(parts[0]));
  const results = [expected, ...(spaced.length > 1 || alternatives ? parts : [])].map((form) => compareAnswer(form, given));
  return results.includes("exact") ? "exact" : results.includes("accents") ? "accents" : "wrong";
}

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

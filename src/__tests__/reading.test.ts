import { describe, it, expect } from "vitest";
import {
  readConjugations, readCorrection, readEvaluation, readExercises, readLesson, readMinedSentences, readSynonyms, readVerb,
} from "../lib/aiContent";
import { compareAnswer, compareForm } from "../lib/answers";
import { localDay, parseDbDate } from "../lib/dates";

describe("answers of a learner", () => {
  it("ignores case, spaces, typographic apostrophes and the encoding of accents", () => {
    expect(compareAnswer("L'été", " l\u2019e\u0301te\u0301 ")).toBe("exact");
    expect(compareAnswer("ich habe", "Ich  habe")).toBe("exact");
  });

  it("tells a missing accent from a wrong word", () => {
    expect(compareAnswer("hätte", "hatte")).toBe("accents");
    expect(compareAnswer("hätte", "habe")).toBe("wrong");
    expect(compareAnswer("hätte", "")).toBe("wrong");
  });
});

describe("dates", () => {
  it("reads the dates of the database as UTC", () => {
    expect(parseDbDate("2026-01-31 23:05:00").toISOString()).toBe("2026-01-31T23:05:00.000Z");
    expect(parseDbDate("2026-01-31T23:05:00Z").toISOString()).toBe("2026-01-31T23:05:00.000Z");
  });

  it("names a day after the calendar of the user, just before and after midnight", () => {
    expect(localDay(new Date(2026, 0, 31, 23, 59, 59))).toBe("2026-01-31");
    expect(localDay(new Date(2026, 1, 1, 0, 0, 0))).toBe("2026-02-01");
  });
});

describe("answers of the AI", () => {
  it("keeps only the exercises that can be answered", () => {
    const good = { type: "qcm", question: "Artikel?", options: ["der", "die"], correctIndex: 1 };
    expect(
      readExercises([
        good,
        { ...good, correctIndex: 2 },
        { ...good, correctIndex: "" },
        { type: "fill", sentence: "Ich ___" },
        { type: "trueFalse", statement: "Ja", isTrue: "maybe" },
        { type: "drawing" },
        null,
        "text",
      ]),
    ).toEqual([good]);
    expect(readExercises(null)).toEqual([]);
  });

  it("keeps the right option right when an empty one is left out", () => {
    const question = { type: "qcm", question: "___ Haus", options: ["", "das", "die", "der"] };
    expect(readExercises([{ ...question, correctIndex: 1 }, { ...question, correctIndex: 0 }])).toEqual([
      { type: "qcm", question: "___ Haus", options: ["das", "die", "der"], correctIndex: 0 },
    ]);
  });

  it("accepts any form of a verb that has several", () => {
    const ich = readConjugations({ present: { ich: ["gehe", "geh"] } }).present.ich;
    for (const answer of ["gehe", "geh", " Geh ", "gehe / geh"]) expect(compareForm(ich, answer)).toBe("exact");
    expect(compareForm(ich, "gehst")).toBe("wrong");
    expect(compareForm("hätte / habe", "hatte")).toBe("accents");
    expect(compareForm("hablara/hablase", "hablase")).toBe("exact");
    expect(compareForm("suis allé/e", "e")).toBe("wrong");
    expect(compareForm("suis allé/allée", "allée")).toBe("wrong");
    expect(compareForm("", "")).toBe("exact");
    // The auxiliary is written once for both forms of the participle.
    for (const answer of ["suis allé", "suis allée", "suis allé/allée"]) {
      expect(compareForm("suis allé/allée", answer)).toBe("exact");
    }
    expect(compareForm("suis allé/allée", "suis alle")).toBe("accents");
    expect(compareForm("suis allé/allée", "suis")).toBe("wrong");
  });

  it("takes what is in parentheses in the form of a verb as optional", () => {
    for (const answer of ["sommes allés", "sommes allées", "sommes allé(e)s"]) {
      expect(compareForm("sommes allé(e)s", answer)).toBe("exact");
    }
    for (const answer of ["êtes allé", "êtes allée", "êtes allés", "êtes allées"]) {
      expect(compareForm("êtes allé(e)(s)", answer)).toBe("exact");
    }
    expect(compareForm("sommes allé(e)s", "sommes allé")).toBe("wrong");
    expect(compareForm("(none)", "")).toBe("wrong");
  });

  it("refuses a lesson without a title or an explanation", () => {
    expect(readLesson('{"title": "Perfekt"}', 1)).toBeNull();
    expect(readLesson("sorry", 1)).toBeNull();
    const lesson = readLesson('{"title": "Perfekt", "explanation": "Text", "examples": "none", "level": "easy"}', 4);
    expect(lesson).toMatchObject({ title: "Perfekt", level: "A2", examples: [], exercises: [], language_pair_id: 4 });
  });

  it("reads a verb, or says why not", () => {
    expect(readVerb('{"error": "not a verb"}', 1, "Haus")).toBe("notAVerb");
    expect(readVerb("no", 1, "gehen")).toBe("invalidAiResponse");
    expect(readVerb('{"conjugations": {"present": {}}}', 1, "gehen")).toBe("noTensesFound");
    expect(readVerb('{"conjugations": {"present": {"ich": "gehe"}}}', 1, "gehen")).toMatchObject({
      infinitive: "gehen",
      conjugations: { present: { ich: "gehe" } },
    });
    expect(readConjugations({ present: { ich: ["gehe", "geh"], du: null }, past: "ging" })).toEqual({
      present: { ich: "gehe / geh" },
    });
  });

  it("finds a text faultless only when the AI says so", () => {
    const verdict = (answer: object, written: string) => readCorrection(JSON.stringify(answer), written)?.verdict;
    expect(verdict({ corrected: "I am here." }, "I is here")).toBe("incomplete");
    expect(verdict({ corrected: "I am here.", corrections: [] }, "I is here")).toBe("incomplete");
    expect(verdict({ corrected: "I am here.", corrections: ["is"] }, "I am here.")).toBe("incomplete");
    expect(verdict({ corrected: "I am here.", corrections: [{ wrong: "is", right: "am" }] }, "I is here")).toBe("corrected");
    expect(verdict({ corrected: "I am here.", corrections: [] }, " I am\nhere. ")).toBe("faultless");
  });

  it("never makes a mark up", () => {
    expect(readEvaluation('{"fluency": 4, "grammar": "3/5", "vocabulary": 2.4, "summary": "Good"}')).toEqual({
      fluency: 4, grammar: 3, vocabulary: 2, corrections: [], summary: "Good",
    });
    expect(readEvaluation('{"fluency": 4, "grammar": 3}')).toBeNull();
    expect(readEvaluation('{"fluency": 4, "grammar": 3, "vocabulary": 80}')).toBeNull();
    expect(readEvaluation('{"fluency": 4, "grammar": 3, "vocabulary": ""}')).toBeNull();
  });

  it("drops the parts that cannot be shown", () => {
    expect(readSynonyms('{"synonyms": [{"word": "Heim"}, {"word": {"a": 1}}], "antonyms": null}')).toEqual({
      synonyms: [{ word: "Heim", register: "", definition: "", example: { source: "", target: "" } }],
      antonyms: [],
    });
    expect(readSynonyms('{"synonyms": []}')).toBeNull();
    expect(readCorrection('{"corrections": []}', "")).toBeNull();
    expect(readMinedSentences('[{"sentence": "Ich gehe.", "keyWords": [null, {"word": "gehen"}]}]')).toEqual([
      { sentence: "Ich gehe.", translation: "", keyWords: [{ word: "gehen", translation: "", level: "" }], grammar: "" },
    ]);
  });
});

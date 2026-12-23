// What an AI answer must hold before a view shows it. Models leave fields out, add
// others or change their type: a part that cannot be shown is dropped, and an answer
// without its essential part is refused.

import { parseAiJson } from "./markdown";
import type { Exercise, GrammarTopic, Verb } from "../types";

type Fields = Record<string, unknown>;

function fields(value: unknown): Fields | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;
}

function text(value: unknown): string {
  if (typeof value === "number") return String(value);
  return typeof value === "string" ? value.trim() : "";
}

function texts(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

/** Read each item of a list, without the ones that cannot be read. */
function list<T>(value: unknown, read: (item: Fields) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const known = fields(item);
    const result = known && read(known);
    return result === null ? [] : [result];
  });
}

// ── Grammar ──────────────────────────────────────────────────────────

export function readExercises(value: unknown): Exercise[] {
  return list<Exercise>(value, (item) => {
    switch (item.type) {
      case "qcm": {
        const question = text(item.question);
        const index = text(item.correctIndex);
        // The index counts the options as they were written, those left out included.
        const written = Array.isArray(item.options) ? item.options.map(text) : [];
        if (!question || !/^\d+$/.test(index) || !written[Number(index)]) return null;
        const options = written.filter(Boolean);
        if (options.length < 2) return null;
        const correctIndex = written.slice(0, Number(index)).filter(Boolean).length;
        return { type: "qcm", question, options, correctIndex };
      }
      case "fill": {
        const sentence = text(item.sentence);
        const answer = text(item.answer);
        return sentence && answer ? { type: "fill", sentence, answer, hint: text(item.hint) || undefined } : null;
      }
      case "trueFalse": {
        const statement = text(item.statement);
        const isTrue = String(item.isTrue).toLowerCase();
        if (!statement || (isTrue !== "true" && isTrue !== "false")) return null;
        return { type: "trueFalse", statement, isTrue: isTrue === "true", explanation: text(item.explanation) || undefined };
      }
      default:
        return null;
    }
  });
}

export function readLesson(raw: string, pairId: number): GrammarTopic | null {
  const lesson = fields(parseAiJson<unknown>(raw));
  const title = text(lesson?.title);
  const explanation = text(lesson?.explanation);
  if (!lesson || !title || !explanation) return null;
  return {
    id: "ai-generated",
    language_pair_id: pairId,
    level: /^[ABC][12]$/.test(text(lesson.level)) ? text(lesson.level) : "A2",
    display_order: 0,
    title,
    title_source: text(lesson.title_source) || null,
    explanation,
    key_points: texts(lesson.key_points),
    examples: list(lesson.examples, (item) => {
      const source = text(item.source);
      return source ? { source, target: text(item.target), highlight: text(item.highlight) || undefined } : null;
    }),
    exercises: readExercises(lesson.exercises),
  };
}

// ── Conjugation ──────────────────────────────────────────────────────

/** The tenses that have at least one form. */
export function readConjugations(value: unknown): Verb["conjugations"] {
  const tenses: Verb["conjugations"] = {};
  for (const [tense, persons] of Object.entries(fields(value) ?? {})) {
    const forms: Record<string, string> = {};
    for (const [person, form] of Object.entries(fields(persons) ?? {})) {
      const known = Array.isArray(form) ? texts(form).join(" / ") : text(form);
      if (known) forms[person] = known;
    }
    if (Object.keys(forms).length > 0) tenses[tense] = forms;
  }
  return tenses;
}

export type VerbProblem = "notAVerb" | "invalidAiResponse" | "noTensesFound";

export function readVerb(raw: string, pairId: number, asked: string): Verb | VerbProblem {
  const verb = fields(parseAiJson<unknown>(raw));
  if (!verb) return "invalidAiResponse";
  if (verb.error) return "notAVerb";
  if (!fields(verb.conjugations)) return "invalidAiResponse";
  const conjugations = readConjugations(verb.conjugations);
  if (Object.keys(conjugations).length === 0) return "noTensesFound";
  return {
    id: -1,
    language_pair_id: pairId,
    infinitive: text(verb.infinitive) || asked,
    translation: text(verb.translation),
    level: text(verb.level) || null,
    verb_type: text(verb.verb_type) || null,
    auxiliary: text(verb.auxiliary) || null,
    is_separable: verb.is_separable === true,
    conjugations,
    examples: null,
  };
}

// ── Conversation ─────────────────────────────────────────────────────

export interface Evaluation {
  fluency: number;
  grammar: number;
  vocabulary: number;
  corrections: string[];
  summary: string;
}

/** Null when a score is missing: a mark is never made up. */
export function readEvaluation(raw: string): Evaluation | null {
  const evaluation = fields(parseAiJson<unknown>(raw));
  if (!evaluation) return null;
  const score = (value: unknown): number => {
    const mark = /^(\d+(?:[.,]\d+)?)(?:\s*\/\s*5)?$/.exec(text(value));
    const points = mark ? Number(mark[1].replace(",", ".")) : NaN;
    return points >= 1 && points <= 5 ? Math.round(points) : NaN;
  };
  const fluency = score(evaluation.fluency);
  const grammar = score(evaluation.grammar);
  const vocabulary = score(evaluation.vocabulary);
  if ([fluency, grammar, vocabulary].some(Number.isNaN)) return null;
  return { fluency, grammar, vocabulary, corrections: texts(evaluation.corrections), summary: text(evaluation.summary) };
}

// ── Writing tools ────────────────────────────────────────────────────

export interface Correction {
  corrected: string;
  corrections: { wrong: string; right: string; explanation: string }[];
  /**
   * "faultless": no correction, and the text given back as it was written. "incomplete": the
   * list of corrections is missing or partly unreadable, or the text was changed without one.
   */
  verdict: "faultless" | "corrected" | "incomplete";
  score: string;
  feedback: string;
}

export function readCorrection(raw: string, written: string): Correction | null {
  const result = fields(parseAiJson<unknown>(raw));
  const corrected = text(result?.corrected);
  if (!result || !corrected) return null;
  const corrections = list(result.corrections, (item) => {
    const wrong = text(item.wrong);
    const right = text(item.right);
    return wrong || right ? { wrong, right, explanation: text(item.explanation) } : null;
  });
  const allRead = Array.isArray(result.corrections) && result.corrections.length === corrections.length;
  const plain = (value: string) => value.normalize("NFC").replace(/\s+/g, " ").trim();
  const unchanged = plain(corrected) === plain(written);
  return {
    corrected,
    corrections,
    verdict: allRead && corrections.length > 0 ? "corrected" : allRead && unchanged ? "faultless" : "incomplete",
    score: text(result.score),
    feedback: text(result.feedback),
  };
}

export interface Rephrasing {
  alternatives: { text: string; tone: string; note: string }[];
}

export function readRephrasing(raw: string): Rephrasing | null {
  const alternatives = list(fields(parseAiJson<unknown>(raw))?.alternatives, (item) => {
    const wording = text(item.text);
    return wording ? { text: wording, tone: text(item.tone), note: text(item.note) } : null;
  });
  return alternatives.length > 0 ? { alternatives } : null;
}

export interface Synonyms {
  synonyms: { word: string; register: string; definition: string; example: { source: string; target: string } }[];
  antonyms: { word: string; definition: string }[];
}

export function readSynonyms(raw: string): Synonyms | null {
  const result = fields(parseAiJson<unknown>(raw));
  const synonyms = list(result?.synonyms, (item) => {
    const word = text(item.word);
    const example = fields(item.example);
    return word
      ? {
          word,
          register: text(item.register),
          definition: text(item.definition),
          example: { source: text(example?.source), target: text(example?.target) },
        }
      : null;
  });
  if (synonyms.length === 0) return null;
  const antonyms = list(result?.antonyms, (item) => {
    const word = text(item.word);
    return word ? { word, definition: text(item.definition) } : null;
  });
  return { synonyms, antonyms };
}

export interface MinedSentence {
  sentence: string;
  translation: string;
  keyWords: { word: string; translation: string; level: string }[];
  grammar: string;
}

export function readMinedSentences(raw: string): MinedSentence[] | null {
  const sentences = list(parseAiJson<unknown>(raw), (item) => {
    const sentence = text(item.sentence);
    return sentence
      ? {
          sentence,
          translation: text(item.translation),
          keyWords: list(item.keyWords, (kw) => {
            const word = text(kw.word);
            return word ? { word, translation: text(kw.translation), level: text(kw.level) } : null;
          }),
          grammar: text(item.grammar),
        }
      : null;
  });
  return sentences.length > 0 ? sentences : null;
}

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { MemoryRouter } from "react-router-dom";
import type { ComponentType } from "react";
import "../i18n";
import { AppProvider } from "../store/AppContext";
import { useAppStore } from "../store/useAppStore";
import DictionaryPairSelector from "../components/DictionaryPairSelector";
import Layout from "../components/Layout";
import Conjugation from "../views/Conjugation";
import Conversation from "../views/Conversation";
import Corrector from "../views/Corrector";
import Dictionary from "../views/Dictionary";
import Grammar from "../views/Grammar";
import Settings from "../views/Settings";
import Synonyms from "../views/Synonyms";

// The views, the store and the bridge as they are: only the backend is replaced.

type Args = Record<string, unknown>;
type Backend = Record<string, (args: Args) => unknown>;

// The views keep what they loaded per language pair: a new pair for each test.
let pairId = 100;

const pairOf = (id: number) => ({
  id,
  source_lang: "en",
  target_lang: "de",
  source_name: "English",
  target_name: "German",
  source_flag: "EN",
  target_flag: "DE",
  is_active: true,
});

function backend(commands: Backend) {
  const all: Backend = {
    get_settings: () => ({ active_language_pair_id: pairId, dark_mode: "light", ai_provider: "claude-code", ai_model: "" }),
    get_language_pairs: () => [pairOf(pairId)],
    get_ai_settings_cmd: () => ({ provider: "claude-code", api_key: "", model: "" }),
    get_conversation_scenarios: () => [],
    get_conversation_sessions: () => [],
    get_dictionary_entries: () => [],
    get_grammar_topics: () => [],
    fetch_model_catalog: () => ({}),
    ...commands,
  };
  const answer = async (command: string, args: Args = {}) => (command in all ? all[command](args) : null);
  vi.mocked(invoke).mockImplementation(answer as unknown as typeof invoke);
}

const calls = (command: string): Args[] =>
  vi.mocked(invoke).mock.calls.filter((call) => call[0] === command).map((call) => (call[1] ?? {}) as Args);

function open(View: ComponentType, commands: Backend = {}) {
  backend(commands);
  return render(
    <AppProvider>
      <MemoryRouter>
        <View />
      </MemoryRouter>
    </AppProvider>,
  );
}

function type(placeholder: string, text: string) {
  const field = screen.getByPlaceholderText<HTMLInputElement>(placeholder);
  fireEvent.change(field, { target: { value: text } });
  return field;
}

function say(text: string) {
  fireEvent.keyDown(type("Type your message...", text), { key: "Enter" });
}

/** What the backend holds of the conversation after the last write. */
function savedMessages(): { role: string; content: string }[] {
  const writes = [...calls("save_conversation_session"), ...calls("update_conversation_session_messages")];
  return writes.length === 0 ? [] : JSON.parse(String(writes[writes.length - 1].messages));
}

beforeEach(() => {
  pairId += 1;
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(invoke).mockReset();
  Element.prototype.scrollIntoView = vi.fn();
  useAppStore.setState({
    settings: null,
    languagePairs: [pairOf(pairId)],
    loading: false,
    activePairId: pairId,
    aiProvider: "claude-code",
    aiApiKey: "",
    aiModel: "",
    aiCustomUrl: "",
    dictionaryCache: null,
    grammarCache: null,
    conjugationCache: null,
    conversationCache: null,
    toolInputCache: {},
    toolResultCache: {},
  });
});

describe("conversation", () => {
  const restaurant = {
    id: 3,
    language_pair_id: 1,
    scenario_id: null,
    mode: "free",
    title: "At the restaurant",
    messages: JSON.stringify([{ role: "user", content: "Hallo" }]),
    created_at: "2026-01-31 23:05:00",
  };

  it("is saved after each answer, without leaving it", async () => {
    open(Conversation, { save_conversation_session: () => 7, ask_ai_conversation: () => "Hallo! Wie geht es?" });
    fireEvent.click(screen.getByText("Free conversation"));
    say("Hallo");
    await screen.findByText("Hallo! Wie geht es?");
    await waitFor(() =>
      expect(savedMessages()).toEqual([
        { role: "user", content: "Hallo" },
        { role: "assistant", content: "Hallo! Wie geht es?" },
      ]),
    );
    expect(calls("save_conversation_session")).toHaveLength(1);
  });

  it("keeps the answer that arrives after leaving it", async () => {
    let answer = (_text: string) => {};
    open(Conversation, {
      save_conversation_session: () => 7,
      ask_ai: () => "A greeting",
      ask_ai_conversation: () => new Promise<string>((resolve) => { answer = resolve; }),
    });
    fireEvent.click(screen.getByText("Free conversation"));
    say("Hallo");
    await waitFor(() => expect(calls("ask_ai_conversation")).toHaveLength(1));
    fireEvent.click(screen.getAllByRole("button")[0]); // the arrow back to the list
    answer("Guten Tag!");
    await waitFor(() => expect(savedMessages()).toHaveLength(2));
    expect(savedMessages()[1].content).toBe("Guten Tag!");
    expect(screen.getByText("Free conversation")).toBeTruthy();
  });

  it("neither saves nor sends to the AI an error shown in the chat", async () => {
    let offline = true;
    open(Conversation, {
      save_conversation_session: () => 7,
      ask_ai_conversation: () => {
        if (offline) throw new Error("offline");
        return "Da bin ich wieder.";
      },
    });
    fireEvent.click(screen.getByText("Free conversation"));
    say("Hallo");
    await screen.findByText(/Error communicating with AI/);
    offline = false;
    say("Bist du da?");
    await screen.findByText("Da bin ich wieder.");
    const sent = calls("ask_ai_conversation")[1].messages as { content: string }[];
    expect(sent.slice(1).map((m) => m.content)).toEqual(["Hallo", "Bist du da?"]);
    await waitFor(() => expect(savedMessages().map((m) => m.content)).toEqual(["Hallo", "Bist du da?", "Da bin ich wieder."]));
  });

  it("goes on after Stop, with the whole answer", async () => {
    const long = "Guten Tag und willkommen. ".repeat(80).trim();
    open(Conversation, { save_conversation_session: () => 7, ask_ai_conversation: () => long });
    fireEvent.click(screen.getByText("Free conversation"));
    say("Hallo");
    fireEvent.click(await screen.findByText("Stop"));
    await screen.findByText(long);
    expect(screen.getByPlaceholderText<HTMLTextAreaElement>("Type your message...").disabled).toBe(false);
  });

  it("does not send a word still being composed", () => {
    open(Conversation);
    fireEvent.click(screen.getByText("Free conversation"));
    fireEvent.keyDown(type("Type your message...", "にほん"), { key: "Enter", isComposing: true, keyCode: 229 });
    expect(calls("ask_ai_conversation")).toHaveLength(0);
  });

  it("can be found again however old it is", async () => {
    const saved = Array.from({ length: 201 }, (_, i) => ({ ...restaurant, id: 500 - i, title: `Talk ${201 - i}` }));
    open(Conversation, { get_conversation_sessions: ({ limit }) => saved.slice(0, Number(limit)) });
    await screen.findByText("Talk 2");
    expect(screen.queryByText("Talk 1")).toBeNull();
    fireEvent.click(screen.getByText("Show older conversations"));
    await screen.findByText("Talk 1");
    expect(screen.queryByText("Show older conversations")).toBeNull();
  });

  it("is deleted only after a confirmation", async () => {
    open(Conversation, { get_conversation_sessions: () => [restaurant] });
    fireEvent.click(await screen.findByTitle("Delete"));
    expect(calls("delete_conversation_session")).toHaveLength(0);
    fireEvent.click(screen.getByText("Delete"));
    await waitFor(() => expect(calls("delete_conversation_session")).toEqual([{ sessionId: 3 }]));
  });

  it("is written by the backend when exported, a page cannot download", async () => {
    open(Conversation, { get_conversation_sessions: () => [restaurant], save_export: () => "/downloads/one.md" });
    fireEvent.click(await screen.findByText("At the restaurant"));
    fireEvent.click(screen.getByTitle("Export"));
    await screen.findByText("Saved to /downloads/one.md");
    expect(calls("save_export")[0].fileName).toMatch(/^conversation-2026-0[12]-\d\d\.md$/);
    expect(calls("save_export")[0].content).toContain("Hallo");
  });

  it("does not start without a language pair, it could not be saved", async () => {
    useAppStore.setState({ languagePairs: [], activePairId: null });
    open(Conversation, { get_language_pairs: () => [], ask_ai: () => "Guten Abend." });
    fireEvent.click(screen.getByText("At the Restaurant"));
    fireEvent.click(screen.getByText("Free conversation"));
    fireEvent.click(screen.getByText("Add"));
    expect(screen.getByText("Choose a scenario")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls("ask_ai")).toHaveLength(0);
  });

  it("says that its end could not be saved, on the evaluation too", async () => {
    let full = false;
    const { container } = open(Conversation, {
      save_conversation_session: () => 7,
      update_conversation_session_messages: () => {
        if (full) throw new Error("the disk is full");
        return null;
      },
      ask_ai: ({ prompt }) =>
        String(prompt).includes("Evaluate the STUDENT")
          ? '{"fluency": 3, "grammar": 3, "vocabulary": 3, "corrections": [], "summary": ""}'
          : "Guten Abend.",
    });
    fireEvent.click(screen.getByText("At the Restaurant"));
    await screen.findByText("Guten Abend.");
    say("Einen Tisch, bitte.");
    await waitFor(() => expect(screen.getAllByText("Guten Abend.")).toHaveLength(2));
    await waitFor(() => expect(savedMessages()).toHaveLength(3));
    full = true;
    fireEvent.click(await screen.findByText("End & evaluate"));
    await screen.findByText("Fluency");
    await waitFor(() => expect(container.textContent).toContain("the disk is full"));
  });

  describe("being evaluated", () => {
    let evaluated = () => {};

    async function evaluateOne() {
      const page = open(Conversation, {
        save_conversation_session: () => 7,
        ask_ai: ({ prompt }) =>
          String(prompt).includes("Evaluate the STUDENT")
            ? new Promise<string>((resolve) => { evaluated = () => resolve('{"fluency": 3, "grammar": 3, "vocabulary": 3, "corrections": [], "summary": "Well done"}'); })
            : "Guten Abend.",
      });
      fireEvent.click(screen.getByText("At the Restaurant"));
      await screen.findByText("Guten Abend.");
      say("Einen Tisch, bitte.");
      await waitFor(() => expect(screen.getAllByText("Guten Abend.")).toHaveLength(2));
      fireEvent.click(await screen.findByText("End & evaluate"));
      await waitFor(() => expect(calls("ask_ai").filter(({ prompt }) => String(prompt).includes("Evaluate the STUDENT"))).toHaveLength(1));
      return page;
    }

    const again = () => render(<AppProvider><MemoryRouter><Conversation /></MemoryRouter></AppProvider>);

    it("shows the evaluation that arrived on another page", async () => {
      (await evaluateOne()).unmount();
      evaluated();
      await waitFor(() => expect(useAppStore.getState().conversationCache?.saved?.waiting).toBe(false));
      again();
      await screen.findByText("Well done");
    });

    it("shows the evaluation that arrives after coming back", async () => {
      (await evaluateOne()).unmount();
      again();
      await screen.findAllByText("Guten Abend.");
      evaluated();
      await screen.findByText("Well done");
    });

    it("is left only after a confirmation", async () => {
      await evaluateOne();
      fireEvent.click(screen.getByLabelText("Back"));
      fireEvent.click(screen.getByText("Cancel"));
      expect(screen.queryByRole("alert")).toBeNull();
      fireEvent.click(screen.getByLabelText("Back"));
      fireEvent.click(screen.getByText("Leave"));
      await screen.findByText("Choose a scenario");
    });
  });

  it("is not exported without the answer that is being written", async () => {
    const long = "Guten Tag und willkommen. ".repeat(80).trim();
    open(Conversation, { save_conversation_session: () => 7, ask_ai_conversation: () => long, save_export: () => "/downloads/one.md" });
    fireEvent.click(screen.getByText("Free conversation"));
    say("Hallo");
    await screen.findByText("Stop");
    fireEvent.click(screen.getByTitle("Export"));
    expect(calls("save_export")).toHaveLength(0);
    fireEvent.click(screen.getByText("Stop"));
    await screen.findByText(long);
    fireEvent.click(screen.getByTitle("Export"));
    await waitFor(() => expect(calls("save_export")).toHaveLength(1));
    expect(calls("save_export")[0].content).toContain(long);
  });

  it("is not given marks that the AI did not give", async () => {
    open(Conversation, {
      save_conversation_session: () => 7,
      ask_ai: ({ prompt }) => (String(prompt).includes("Evaluate the STUDENT") ? "Well done, keep going!" : "Guten Abend."),
    });
    fireEvent.click(screen.getByText("At the Restaurant"));
    await screen.findByText("Guten Abend.");
    say("Einen Tisch, bitte.");
    await waitFor(() => expect(screen.getAllByText("Guten Abend.")).toHaveLength(2));
    fireEvent.click(await screen.findByText("End & evaluate"));
    await screen.findByText("The evaluation could not be read. Try again.");
    expect(screen.queryByText("Fluency")).toBeNull();
  });
});

describe("settings", () => {
  it("does not erase a saved key that could not be read", async () => {
    open(Settings, {
      get_ai_settings_cmd: () => {
        throw new Error("the keychain is locked");
      },
    });
    fireEvent.click(await screen.findByText("Save"));
    expect(calls("set_ai_provider")).toHaveLength(0);
    await screen.findAllByText(/the keychain is locked/);
  });

  it("does not offer the key of one provider to another", async () => {
    const { container } = open(Settings, {
      get_ai_settings_cmd: () => ({ provider: "openai", api_key: "first-key", model: "gpt-4o" }),
    });
    await screen.findByText("Save");
    const provider = container.querySelector("select")!;
    const key = () => container.querySelector<HTMLInputElement>('input[type="password"]')!.value;
    expect(key()).toBe("first-key");
    fireEvent.change(provider, { target: { value: "mistral" } });
    expect(key()).toBe("");
    fireEvent.change(provider, { target: { value: "openai" } });
    expect(key()).toBe("first-key");
  });

  it("does not offer it either by way of a provider without a key", async () => {
    const { container } = open(Settings, {
      get_ai_settings_cmd: () => ({ provider: "openai", api_key: "first-key", model: "gpt-4o" }),
    });
    await screen.findByText("Save");
    const provider = container.querySelector("select")!;
    const key = () => container.querySelector<HTMLInputElement>('input[type="password"]')!.value;
    fireEvent.change(provider, { target: { value: "codex" } });
    fireEvent.change(provider, { target: { value: "anthropic" } });
    expect(key()).toBe("");
    fireEvent.change(provider, { target: { value: "codex" } });
    fireEvent.change(provider, { target: { value: "openai" } });
    expect(key()).toBe("first-key");
  });

  it("does not choose a model for Codex", async () => {
    const { container } = open(Settings);
    await screen.findByText("Save");
    fireEvent.change(container.querySelector("select")!, { target: { value: "codex" } });
    expect(screen.getByPlaceholderText<HTMLInputElement>("Leave empty for the model set in Codex").value).toBe("");
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(calls("set_ai_provider")).toMatchObject([{ provider: "codex", model: "" }]));
  });

  describe("delete everything", () => {
    async function deleteAll(left: string[]) {
      let deleted = false;
      const { container } = open(Settings, {
        get_ai_settings_cmd: () =>
          deleted
            ? { provider: "claude-code", api_key: "", model: "" }
            : { provider: "openai", api_key: "a-key", model: "gpt-4o" },
        delete_all_data: () => {
          deleted = true;
          return left;
        },
      });
      sessionStorage.setItem("omnilingo-ai-cache-dictionary-1-Haus", "an answer");
      useAppStore.setState({ aiCustomUrl: "https://ai.example" });
      fireEvent.click(await screen.findByText("Delete everything"));
      fireEvent.click(screen.getByText("Delete everything"));
      await waitFor(() => expect(container.querySelector("select#ai-provider")).toHaveProperty("value", "claude-code"));
    }

    it("forgets the settings and the answers kept by the page too", async () => {
      await deleteAll([]);
      await screen.findByText("All data deleted");
      expect(sessionStorage).toHaveLength(0);
      expect(useAppStore.getState().aiCustomUrl).toBe("");
      expect(useAppStore.getState().aiApiKey).toBe("");
    });

    it("says which files are left", async () => {
      await deleteAll(["/data/memory/progress.md"]);
      await screen.findByText(/could not be.*progress\.md/);
      expect(screen.queryByText("All data deleted")).toBeNull();
    });
  });

  it("deletes a language pair only after a confirmation", async () => {
    backend({});
    render(<DictionaryPairSelector pairs={[pairOf(pairId)]} onChange={async () => {}} />);
    fireEvent.click(screen.getByTitle("Delete this language pair"));
    expect(calls("delete_language_pair")).toHaveLength(0);
    fireEvent.click(screen.getByText("Delete"));
    await waitFor(() => expect(calls("delete_language_pair")).toEqual([{ pairId }]));
  });
});

describe("dictionary", () => {
  const entry = { id: 1, language_pair_id: 1, query: "Morgen", content: "the morning", created_at: "2026-01-31 23:05:00" };

  it("says when the AI did not answer", async () => {
    open(Dictionary, {
      ask_ai: () => {
        throw new Error("no connection");
      },
    });
    await screen.findByPlaceholderText("Type a word…");
    fireEvent.keyDown(type("Type a word…", "Haus"), { key: "Enter" });
    await screen.findByText(/no connection/);
  });

  it("looks up morgen when only Morgen is saved", async () => {
    open(Dictionary, { get_dictionary_entries: () => [entry], ask_ai: () => "tomorrow" });
    await screen.findByText("Morgen");
    fireEvent.keyDown(type("Type a word…", "morgen"), { key: "Enter" });
    await waitFor(() =>
      expect(calls("ask_ai").some(({ prompt }) => String(prompt).includes('looked up: "morgen"'))).toBe(true),
    );
  });
});

describe("dictionary entries that could not be read", () => {
  const entry = { id: 1, language_pair_id: 1, query: "Haus", content: "the first answer", created_at: "2026-01-31 23:05:00" };

  it("are read again before a word is said to be new", async () => {
    let locked = true;
    open(Dictionary, {
      get_dictionary_entries: () => {
        if (locked) throw new Error("database is locked");
        return [entry];
      },
      ask_ai: () => "another answer",
    });
    await screen.findByText(/database is locked/);
    locked = false;
    fireEvent.keyDown(type("Type a word…", "Haus"), { key: "Enter" });
    await screen.findByText("the first answer");
    expect(calls("ask_ai").some(({ prompt }) => String(prompt).includes('looked up: "Haus"'))).toBe(false);
  });

  it("are replaced only when asked", async () => {
    open(Dictionary, {
      get_dictionary_entries: () => {
        throw new Error("database is locked");
      },
      ask_ai: () => "another answer",
      save_dictionary_entry: ({ replace }) => (replace ? 1 : null),
    });
    await screen.findByText(/database is locked/);
    fireEvent.keyDown(type("Type a word…", "Haus"), { key: "Enter" });
    fireEvent.click(await screen.findByText("Save"));
    fireEvent.click(await screen.findByText("Replace it with this one"));
    await waitFor(() => expect(calls("save_dictionary_entry").map((call) => call.replace)).toEqual([false, true]));
  });
});

describe("conjugation", () => {
  const saved = { id: 4, language_pair_id: 1, infinitive: "gehen", translation: "to go", level: null, verb_type: null, auxiliary: null, is_separable: false, conjugations: { present: { ich: "gehe (saved)" } }, examples: null };
  const generated = '{"infinitive": "gehen", "translation": "to go", "conjugations": {"present": {"ich": "gehe"}}}';

  async function saveAgain() {
    open(Conjugation, { get_verbs: () => [saved], ask_ai: () => generated, save_verb: () => 4 });
    fireEvent.keyDown(type("Type a verb...", "gehen"), { key: "Enter" });
    fireEvent.click(await screen.findByText("Save"));
    await screen.findByText("This verb is already saved, with its own conjugations.");
    expect(calls("save_verb")).toHaveLength(0);
  }

  it("already saved is replaced only when asked", async () => {
    await saveAgain();
    fireEvent.click(screen.getByText("Replace it with this one"));
    await screen.findByText("Added");
    expect(calls("save_verb")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("already saved can be opened instead", async () => {
    await saveAgain();
    fireEvent.click(screen.getByText("Open the saved one"));
    await screen.findByText("gehe (saved)");
    expect(calls("save_verb")).toHaveLength(0);
  });

  it("not saved yet is saved at once", async () => {
    open(Conjugation, { get_verbs: () => [], ask_ai: () => generated, save_verb: () => 4 });
    fireEvent.keyDown(type("Type a verb...", "gehen"), { key: "Enter" });
    fireEvent.click(await screen.findByText("Save"));
    await screen.findByText("Added");
    expect(calls("save_verb")).toHaveLength(1);
  });
});

describe("corrector", () => {
  it("does not call faultless a text whose corrections are missing", async () => {
    open(Corrector, { ask_ai: () => '{"corrected": "I am here."}' });
    type("Write a sentence to correct...", "I is here");
    fireEvent.click(screen.getByText("Correct"));
    await screen.findByText("I am here.");
    await screen.findByText(/did not explain all its corrections/);
    expect(screen.queryByText(/No errors found/)).toBeNull();
  });
});

describe("writing tools", () => {
  it("do not show the answer to the previous question under a new one", async () => {
    const commands: Backend = {
      ask_ai: ({ prompt }) =>
        String(prompt).includes('antonyms for "traurig"')
          ? new Promise<string>(() => {})
          : JSON.stringify({ synonyms: [{ word: "froh" }], antonyms: [] }),
    };
    const first = open(Synonyms, commands);
    const ask = (word: string) =>
      fireEvent.keyDown(type("Type a word...", word), { key: "Enter" });
    ask("gl\u00fccklich");
    await screen.findByText("froh");
    ask("traurig");
    await waitFor(() => expect(calls("ask_ai").some(({ prompt }) => String(prompt).includes('for "traurig"'))).toBe(true));
    // Another page while the AI answers, then back.
    first.unmount();
    open(Synonyms, commands);
    expect(screen.getByDisplayValue("traurig")).toBeTruthy();
    expect(screen.queryByText("froh")).toBeNull();
  });
});

describe("grammar", () => {
  const lesson = (title: string) =>
    JSON.stringify({ title, explanation: `About ${title}`, level: "A2", key_points: [], examples: [], exercises: [] });

  async function generate(topic: string) {
    await screen.findByPlaceholderText("e.g. Past tense, Articles...");
    type("e.g. Past tense, Articles...", topic);
    fireEvent.click(screen.getByText("Generate"));
  }

  it("saves a second lesson too", async () => {
    open(Grammar, {
      ask_ai: ({ prompt }) => lesson(String(prompt).includes('about "Dativ"') ? "Dativ" : "Perfekt"),
      save_grammar_topic: () => "12",
    });
    for (const [index, title] of ["Perfekt", "Dativ"].entries()) {
      await generate(title);
      fireEvent.click(await screen.findByText("Save"));
      await waitFor(() => expect(calls("save_grammar_topic")).toHaveLength(index + 1));
      fireEvent.click(await screen.findByText("Back"));
    }
  });

  it("is still there after a visit to another page", async () => {
    const commands = { ask_ai: () => lesson("Perfekt") };
    const first = open(Grammar, commands);
    await generate("Perfekt");
    await screen.findByText("About Perfekt");
    first.unmount();
    open(Grammar, commands);
    await screen.findByText("About Perfekt");
    expect(screen.getByText("Save")).toBeTruthy();
  });

  it("opens again the saved lesson that was read", async () => {
    const saved = { ...JSON.parse(lesson("Dativ")), id: "12", language_pair_id: pairId, display_order: 1, title_source: null };
    const first = open(Grammar, { get_grammar_topics: () => [saved] });
    fireEvent.click(await screen.findByText("Dativ"));
    await screen.findByText("About Dativ");
    first.unmount();
    open(Grammar, { get_grammar_topics: () => [saved] });
    await screen.findByText("About Dativ");
  });

  it("starts the exercises of a new lesson, even when it opens over another one", async () => {
    const exercises = (question: string) => [{ type: "qcm", question, options: ["der", "dem"], correctIndex: 1 }];
    const saved = {
      ...JSON.parse(lesson("Dativ")),
      exercises: exercises("Mit ... Mann?"),
      id: "12",
      language_pair_id: pairId,
      display_order: 1,
      title_source: null,
    };
    let answer = (_text: string) => {};
    open(Grammar, {
      get_grammar_topics: () => [saved],
      ask_ai: ({ prompt }) =>
        String(prompt).includes('about "Perfekt"') ? new Promise<string>((resolve) => { answer = resolve; }) : "",
    });
    await generate("Perfekt");
    fireEvent.click(screen.getByText("Dativ"));
    fireEvent.click(await screen.findByText("dem"));
    answer(JSON.stringify({ ...JSON.parse(lesson("Perfekt")), exercises: exercises("Ich ... gelernt?") }));
    await screen.findByText("Ich ... gelernt?");
    expect(screen.getByText("dem").closest("button")!.disabled).toBe(false);
  });

  it("does not go on with the questions asked about another lesson", async () => {
    const saved = { ...JSON.parse(lesson("Dativ")), id: "12", language_pair_id: pairId, display_order: 1, title_source: null };
    let answer = (_text: string) => {};
    open(Grammar, {
      get_grammar_topics: () => [saved],
      ask_ai: ({ prompt }) =>
        String(prompt).includes('about "Perfekt"') ? new Promise<string>((resolve) => { answer = resolve; }) : "",
      ask_ai_conversation: () => "After mit.",
    });
    await generate("Perfekt");
    fireEvent.click(screen.getByText("Dativ"));
    fireEvent.click(await screen.findByText("Ask a question"));
    const field = screen.getByLabelText<HTMLInputElement>("Ask a question about this lesson...");
    fireEvent.change(field, { target: { value: "When?" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await screen.findByText("After mit.");
    answer(lesson("Perfekt"));
    await screen.findByText("About Perfekt");
    expect(screen.queryByText("After mit.")).toBeNull();
  });

  it("says when the AI answered something that is not a lesson", async () => {
    open(Grammar, { ask_ai: () => "I cannot help with that." });
    await generate("Perfekt");
    await screen.findByText("The AI's answer could not be read. Try again.");
  });
});

describe("start", () => {
  it("says that the saved data could not be read, and tries again", async () => {
    let locked = true;
    open(Layout, {
      get_settings: () => {
        if (locked) throw new Error("database is locked");
        return { active_language_pair_id: pairId, dark_mode: "light", ai_provider: "claude-code", ai_model: "" };
      },
    });
    await screen.findByText(/database is locked/);
    locked = false;
    fireEvent.click(screen.getByText("Try again"));
    await waitFor(() => expect(screen.queryByText(/database is locked/)).toBeNull());
  });

  it("says where the data removed by an update is kept, until it is closed", async () => {
    const path = "/data/omnilingo-before-update-2026-01-31-v7.db";
    const first = open(Layout, { get_update_copies: () => [path] });
    await screen.findByText(path);
    fireEvent.click(screen.getByText("Close"));
    expect(screen.queryByText(path)).toBeNull();
    first.unmount();
    open(Layout, { get_update_copies: () => [path] });
    await waitFor(() => expect(calls("get_update_copies")).toHaveLength(2));
    expect(screen.queryByText(path)).toBeNull();
  });

  it("tells the backend which language pair is shown when it does not know it", async () => {
    open(Layout, {
      get_settings: () => ({ active_language_pair_id: null, dark_mode: "light", ai_provider: "claude-code", ai_model: "" }),
    });
    await waitFor(() => expect(calls("set_active_language_pair")).toEqual([{ pairId }]));
  });
});

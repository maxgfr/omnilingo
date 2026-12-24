import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  MessageSquare,
  Send,
  Loader2,
  RotateCcw,
  Star,
  ArrowLeft,
  Plus,
  Trash2,
  Clock,
  PenLine,
  BookOpen,
  MessagesSquare,
  Dumbbell,
  Languages,
  X,
  Eye,
  AlertTriangle,
  FileDown,
} from "lucide-react";
import ErrorNote from "../components/ui/ErrorNote";
import PageHeader from "../components/ui/PageHeader";
import { useFeaturePair } from "../lib/useFeaturePair";
import { useAppStore, selectIsAiConfigured, type SavedConversation } from "../store/useAppStore";
import * as bridge from "../lib/bridge";
import { readEvaluation, type Evaluation } from "../lib/aiContent";
import { localDay, parseDbDate } from "../lib/dates";
import { isSubmitEnter } from "../lib/keyboard";
import { formatMessage } from "../lib/markdown";
import { useDialog } from "../lib/useDialog";
import { useStreamingResponse } from "../lib/useStreamingResponse";
import type { ConversationScenario, ConversationSession } from "../types";

// Module-level cache to avoid reloading on tab switch
let _convCache: {
  pairId: number;
  scenarios: ConversationScenario[];
  sessions: ConversationSession[];
  hasOlder: boolean;
} | null = null;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Message {
  role: "user" | "assistant";
  content: string;
  /** An error shown in the chat: never saved, exported or sent to the AI. */
  failed?: boolean;
}

interface Notice {
  failed: boolean;
  title: string;
  detail?: string;
}

/** How many saved conversations are read at first, and each time older ones are asked for. */
const HISTORY_LENGTH = 200;

function newConversationRecord(): SavedConversation {
  return { id: null, saving: Promise.resolve(), waiting: false };
}

/** What was really said, without the errors. */
function said(messages: Message[]): Message[] {
  return messages.filter((m) => !m.failed);
}

type PresetMode = "correct" | "grammar" | "free" | "exercises" | "translate";

// ---------------------------------------------------------------------------
// Preset mode definitions
// ---------------------------------------------------------------------------

interface PresetDef {
  mode: PresetMode;
  icon: typeof PenLine;
  labelKey: string;
  buildSystemPrompt: (sourceName: string, targetName: string) => string;
}

// Bilingual output convention:
//   src = the student's NATIVE language (their mother tongue) — used for translations and ALL explanations.
//   tgt = the language being LEARNED — used for the main content.
// Every reply MUST start with the ${tgt} content, then a new line with the ${src} translation in italics.
// All meta-commentary (corrections, grammar notes, explanations) MUST be in ${src} so the student understands.
const DUAL_LANG_INSTRUCTION = (src: string, tgt: string) => `

FORMAT — follow this strictly for every reply:
1. Your main reply in ${tgt} (2-4 sentences max).
2. On the next line: the ${src} translation of your reply, written in *italics*.
3. ALL explanations, corrections, grammar notes and meta-commentary MUST be in ${src} (the student's native language). NEVER explain anything in ${tgt} — the student does not understand ${tgt} well enough yet.`;

const PRESET_DEFS: PresetDef[] = [
  {
    mode: "correct",
    icon: PenLine,
    labelKey: "chat.correctSentence",
    buildSystemPrompt: (src, tgt) =>
      `You are a strict ${tgt} writing coach for a ${src} speaker. The student writes text in ${tgt}. For each message:
1. Show the corrected ${tgt} text first.
2. Then a ${src} translation in italics.
3. Then list each mistake on its own line as: "- *${src} explanation of the mistake*". Explanations MUST be in ${src}.
4. If the text is already perfect, say so in ${src}.${DUAL_LANG_INSTRUCTION(src, tgt)}`,
  },
  {
    mode: "grammar",
    icon: BookOpen,
    labelKey: "chat.explainGrammar",
    buildSystemPrompt: (src, tgt) =>
      `You are a ${tgt} grammar tutor for a ${src} speaker. Explain ${tgt} grammar rules in ${src} (the student's native language). Always include 1-2 short ${tgt} examples per rule, each followed by its ${src} translation.${DUAL_LANG_INSTRUCTION(src, tgt)}`,
  },
  {
    mode: "free",
    icon: MessagesSquare,
    labelKey: "chat.freeConversation",
    buildSystemPrompt: (src, tgt) =>
      `You are a friendly ${tgt} conversation partner for a ${src} speaker. Reply naturally in ${tgt} first (2-3 sentences), then add the ${src} translation in italics on the next line. If the student made a mistake, add a final line: "*correction (in ${src}): explanation*".${DUAL_LANG_INSTRUCTION(src, tgt)}`,
  },
  {
    mode: "exercises",
    icon: Dumbbell,
    labelKey: "chat.exercises",
    buildSystemPrompt: (src, tgt) =>
      `You are a ${tgt} exercise generator for a ${src} speaker. Give one short exercise at a time (fill-in-the-blank, translation, or multiple choice). Write the exercise in ${tgt}, but write the instructions and any hints in ${src}. After the student answers, reveal the correct answer with a brief explanation in ${src}.${DUAL_LANG_INSTRUCTION(src, tgt)}`,
  },
  {
    mode: "translate",
    icon: Languages,
    labelKey: "chat.translate",
    buildSystemPrompt: (src, tgt) =>
      `You are a precise translator between ${src} and ${tgt}. Translate the student's text in both directions. If a word has nuances or false friends, briefly explain in ${src} (NEVER in ${tgt}).${DUAL_LANG_INSTRUCTION(src, tgt)}`,
  },
];

// ---------------------------------------------------------------------------
// Built-in scenario templates
// ---------------------------------------------------------------------------

function useBuiltinScenarios() {
  const { t } = useTranslation();
  return useMemo(
    () => [
      {
        id: "restaurant",
        icon: "\uD83C\uDF7D\uFE0F",
        title: t("conversation.restaurant"),
        description: t("conversation.restaurantDesc"),
        role: "waiter",
      },
      {
        id: "office",
        icon: "\uD83D\uDCBC",
        title: t("conversation.office"),
        description: t("conversation.officeDesc"),
        role: "colleague",
      },
      {
        id: "doctor",
        icon: "\uD83C\uDFE5",
        title: t("conversation.doctor"),
        description: t("conversation.doctorDesc"),
        role: "doctor",
      },
      {
        id: "shopping",
        icon: "\uD83D\uDED2",
        title: t("conversation.shopping"),
        description: t("conversation.shoppingDesc"),
        role: "vendor",
      },
      {
        id: "travel",
        icon: "\u2708\uFE0F",
        title: t("conversation.travel"),
        description: t("conversation.travelDesc"),
        role: "tourist information agent",
      },
    ],
    [t],
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function Conversation() {
  const { t } = useTranslation();
  const { activePair } = useFeaturePair("conversation");
  const isAiConfigured = useAppStore(selectIsAiConfigured);

  const builtinScenarios = useBuiltinScenarios();

  // Restore cached state
  const cachedConv = useAppStore.getState().conversationCache;

  // ---- Screen state ----
  const [screen, setScreen] = useState<"home" | "chat" | "evaluation">((cachedConv?.screen as "home" | "chat" | "evaluation") ?? "home");

  // ---- Home data ----
  const [customScenarios, setCustomScenarios] = useState<ConversationScenario[]>([]);
  const [sessions, setSessions] = useState<ConversationSession[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const historyLength = useRef(HISTORY_LENGTH);
  const [showNewScenarioForm, setShowNewScenarioForm] = useState(false);
  const [newScenario, setNewScenario] = useState({ name: "", icon: "\uD83D\uDCAC", description: "", systemPrompt: "" });

  // ---- Chat state ----
  const [chatMode, setChatMode] = useState<PresetMode | "scenario" | null>((cachedConv?.chatMode as PresetMode | "scenario" | null) ?? null);
  const [messages, setMessages] = useState<Message[]>((cachedConv?.messages as Message[]) ?? []);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(cachedConv?.saved?.waiting ?? false);
  const [sessionTitle, setSessionTitle] = useState(cachedConv?.sessionTitle ?? "");
  const [notice, setNotice] = useState<Notice | null>(null);
  // The conversation on screen. Replaced, never changed, when another one starts: an
  // answer that arrives late still goes to the conversation it belongs to.
  const conversation = useRef<SavedConversation>(cachedConv?.saved ?? newConversationRecord());

  // ---- Scenario-specific state ----
  const [selectedBuiltinId, setSelectedBuiltinId] = useState<string | null>(cachedConv?.builtinId ?? null);
  const [selectedCustomScenario, setSelectedCustomScenario] = useState<ConversationScenario | null>(cachedConv?.customScenario ?? null);
  const [userExchanges, setUserExchanges] = useState(cachedConv?.userExchanges ?? 0);

  // ---- Evaluation state ----
  const [evaluation, setEvaluation] = useState<Evaluation | null>(cachedConv?.evaluation ?? null);

  // ---- View-only replay ----
  const [viewingSession, setViewingSession] = useState<ConversationSession | null>(cachedConv?.viewingSession ?? null);

  // ---- "scenario-3" or "session-3" while its deletion waits for a confirmation ----
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // ---- Leaving while the evaluation is on its way waits for a confirmation ----
  const [confirmLeave, setConfirmLeave] = useState(false);

  // ---- Configurable exchange limit ----
  const [exchangeLimit] = useState(8);

  // ---- Scenario editing ----
  const [editingScenario, setEditingScenario] = useState<ConversationScenario | null>(null);

  // ---- Inline correction toggle ----
  const [inlineCorrection, setInlineCorrection] = useState(true);

  // ---- Streaming ----
  const { displayedText, isStreaming, isLoading: streamLoading, streamResponse, stop: stopStream } = useStreamingResponse();

  // ---- Refs ----
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const closeScenarioForm = useCallback(() => {
    setFormError(null);
    setShowNewScenarioForm(false);
    setEditingScenario(null);
    setNewScenario({ name: "", icon: "\uD83D\uDCAC", description: "", systemPrompt: "" });
  }, []);
  useDialog(formRef, showNewScenarioForm, closeScenarioForm);

  const pairId = activePair?.id ?? 0;
  const sourceName = activePair?.source_name || "the native language";
  const targetName = activePair?.target_name || "the target language";
  const level = "A2";

  // Loading state for the home screen so the user sees feedback during fetch
  const [homeLoading, setHomeLoading] = useState(false);

  // ---- Load home data ----
  const loadHomeData = useCallback(async (forceRefresh = false, older = 0) => {
    if (!pairId) return;
    if (!forceRefresh) historyLength.current = HISTORY_LENGTH;

    // Use module-level cache if pair hasn't changed (unless forced)
    if (!forceRefresh && _convCache && _convCache.pairId === pairId) {
      setCustomScenarios(_convCache.scenarios);
      setSessions(_convCache.sessions);
      setHasOlder(_convCache.hasOlder);
      historyLength.current = Math.max(HISTORY_LENGTH, _convCache.sessions.length);
      setHomeLoading(false);
      return;
    }

    setHomeLoading(true);
    try {
      const length = historyLength.current + older;
      const [scenarios, found] = await Promise.all([
        bridge.getConversationScenarios(pairId),
        // One more than shown, to know whether there are older ones.
        bridge.getConversationSessions(pairId, length + 1),
      ]);
      historyLength.current = length;
      const shown = found.slice(0, length);
      _convCache = { pairId, scenarios, sessions: shown, hasOlder: found.length > length };
      setCustomScenarios(scenarios);
      setSessions(shown);
      setHasOlder(found.length > length);
    } catch (err) {
      setNotice({ failed: true, title: t("common.loadFailed"), detail: String(err) });
    } finally {
      setHomeLoading(false);
    }
  }, [pairId, t]);

  // Depend on pairId only — recreating loadHomeData on every render would
  // cause repeated re-fetches.
  useEffect(() => {
    loadHomeData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairId]);

  // Sync view state to Zustand cache
  useEffect(() => {
    useAppStore.getState().setConversationCache({
      screen,
      chatMode,
      messages,
      saved: conversation.current,
      sessionTitle,
      builtinId: selectedBuiltinId,
      customScenario: selectedCustomScenario,
      userExchanges,
      evaluation,
      viewingSession,
    });
  }, [screen, chatMode, messages, sessionTitle, selectedBuiltinId, selectedCustomScenario, userExchanges, evaluation, viewingSession]);

  // An answer can arrive after the user left this page and came back to it.
  useEffect(
    () =>
      useAppStore.subscribe(({ conversationCache }) => {
        if (conversationCache?.saved !== conversation.current) return;
        setMessages(conversationCache.messages as Message[]);
        setLoading(conversation.current.waiting);
        if (conversationCache.evaluation) {
          setEvaluation(conversationCache.evaluation);
          setScreen("evaluation");
        }
      }),
    [],
  );

  useEffect(() => {
    if (!loading) setConfirmLeave(false);
  }, [loading]);

  // ---- Auto-scroll ----
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, displayedText]);

  // ---- Focus input ----
  useEffect(() => {
    if (screen === "chat" && !viewingSession) {
      inputRef.current?.focus();
    }
  }, [screen, viewingSession]);

  // ---- Scenario helpers ----
  const getActiveScenarioRole = useCallback((): string => {
    if (selectedBuiltinId) {
      return builtinScenarios.find((s) => s.id === selectedBuiltinId)?.role ?? "partner";
    }
    // Custom scenario: parse role from system prompt or default
    return "partner";
  }, [selectedBuiltinId, builtinScenarios]);

  const getActiveScenarioTitle = useCallback((): string => {
    if (selectedBuiltinId) {
      return builtinScenarios.find((s) => s.id === selectedBuiltinId)?.title ?? "";
    }
    return selectedCustomScenario?.name ?? "";
  }, [selectedBuiltinId, builtinScenarios, selectedCustomScenario]);

  const getActiveScenarioIcon = useCallback((): string => {
    if (selectedBuiltinId) {
      return builtinScenarios.find((s) => s.id === selectedBuiltinId)?.icon ?? "\uD83D\uDCAC";
    }
    return selectedCustomScenario?.icon ?? "\uD83D\uDCAC";
  }, [selectedBuiltinId, builtinScenarios, selectedCustomScenario]);

  // ---- Build scenario prompts (role-play) ----
  const buildScenarioSystemPrompt = useCallback(
    (role: string, conversationHistory: Message[], customScenario: ConversationScenario | null) => {
      const history = said(conversationHistory)
        .map((m) => `${m.role === "user" ? "Student" : role}: ${m.content}`)
        .join("\n");

      const base = customScenario
        ? customScenario.system_prompt
        : `You are role-playing as a ${role} in a ${targetName} conversation practice.`;

      return `${base}

The student is a NATIVE ${sourceName} speaker who is LEARNING ${targetName} at ${level} level. They do not understand ${targetName} well — ALL meta-commentary, corrections and explanations MUST be written in ${sourceName} so they can follow.

- Stay in character. Speak naturally in ${targetName}.
- Reply in 2-3 short sentences max.

FORMAT every reply EXACTLY like this (in this order):
Line 1: Your in-character reply, written in ${targetName}.
Line 2: *${sourceName} translation of line 1, in italics*
Line 3 (only if the student made a mistake): 📝 *${sourceName} correction: explain the mistake in ${sourceName}, then give the corrected ${targetName} form*

Example structure (for a French native learning German):
Hallo! Wie kann ich Ihnen helfen?
*Bonjour ! Comment puis-je vous aider ?*
📝 *Correction : "Ich bin Max" — en allemand, "ich" prend toujours une majuscule en début de phrase.*

NEVER write corrections or grammar explanations in ${targetName}. The student does not understand ${targetName} yet.

${history ? `\nConversation so far:\n${history}` : ""}`;
    },
    [sourceName, targetName, level],
  );

  const buildEvaluationPrompt = useCallback(
    (role: string, conversationHistory: Message[]) => {
      const history = said(conversationHistory)
        .map((m) => `${m.role === "user" ? "Student" : role}: ${m.content}`)
        .join("\n");

      return `You just role-played as a ${role} with a ${sourceName} speaker learning ${targetName} (${level}).

Conversation:
${history}

Evaluate the STUDENT (not your own messages) and respond with ONLY this JSON, no extra text:
{"fluency": <1-5>, "grammar": <1-5>, "vocabulary": <1-5>, "corrections": ["specific correction in ${sourceName}", ...], "summary": "2-3 sentence summary in ${sourceName}"}

Scoring: 1=struggled, 3=adequate, 5=excellent. Include 2-5 corrections for the student's most important mistakes.`;
    },
    [sourceName, targetName, level],
  );

  // ---- Generate AI title for conversation (empty when there is none) ----
  const generateTitle = useCallback(async (msgs: Message[]): Promise<string> => {
    try {
      const summary = msgs.slice(0, 4).map((m) => `${m.role}: ${m.content.slice(0, 80)}`).join("\n");
      const title = await bridge.askAi(
        `Give a short title (3-6 words, no quotes, no punctuation) in ${sourceName} for this ${targetName} learning conversation. Reply with ONLY the title, nothing else.\n\n${summary}`
      );
      return title.replace(/^["']|["']$/g, "").trim().slice(0, 60);
    } catch {
      return "";
    }
  }, [sourceName, targetName]);

  // ---- Show messages ----
  const show = useCallback((conv: SavedConversation, msgs: Message[]) => {
    if (conversation.current === conv) setMessages(msgs);
    const cache = useAppStore.getState().conversationCache;
    if (cache?.saved === conv) useAppStore.getState().setConversationCache({ ...cache, messages: msgs });
  }, []);

  // ---- Wait for the AI, one answer at a time, even after leaving the page ----
  const setWaiting = useCallback((conv: SavedConversation, waiting: boolean) => {
    conv.waiting = waiting;
    if (!waiting) conv.evaluating = false;
    if (conversation.current === conv) setLoading(waiting);
    const cache = useAppStore.getState().conversationCache;
    if (cache?.saved === conv) useAppStore.getState().setConversationCache({ ...cache });
  }, []);

  // ---- Save as the conversation goes ----
  // After each exchange, so that closing the app loses nothing of it.
  const save = useCallback(
    (conv: SavedConversation, mode: string, title: string, msgs: Message[], scenarioId: number | null = null) => {
      const content = said(msgs);
      if (!pairId || !content.some((m) => m.role === "user")) return conv.saving;
      const json = JSON.stringify(content);
      conv.saving = conv.saving.then(async () => {
        try {
          if (conv.id === null) {
            conv.id = await bridge.saveConversationSession(pairId, scenarioId, mode, title, json);
          } else {
            await bridge.updateConversationSessionMessages(conv.id, json);
          }
          _convCache = null;
          // Already left: the list on screen was read before this answer.
          if (conversation.current !== conv) await loadHomeData(true);
        } catch (err) {
          setNotice({ failed: true, title: t("common.saveFailed"), detail: String(err) });
        }
      });
      return conv.saving;
    },
    [pairId, loadHomeData, t],
  );

  // ---- Leave a conversation: show it in the history, then give it a title ----
  // The provisional title stays when the AI finds none.
  const finish = useCallback(
    async (conv: SavedConversation, msgs: Message[], keepTitle: boolean) => {
      await conv.saving;
      await loadHomeData(true);
      const content = said(msgs);
      if (conv.id === null || keepTitle || content.length < 2) return;
      const title = await generateTitle(content);
      if (!title) return;
      try {
        await bridge.updateConversationSessionTitle(conv.id, title);
        await loadHomeData(true);
      } catch (err) {
        console.warn("Failed to update session title:", err);
      }
    },
    [generateTitle, loadHomeData],
  );

  // ===================== ACTIONS =====================

  // ---- Start preset mode ----
  // Every start needs a pair: a conversation is saved with one, and lost without.
  const startConversation = useCallback(
    (title: string) => {
      stopStream();
      conversation.current = newConversationRecord();
      setMessages([]);
      setInput("");
      setLoading(false);
      setNotice(null);
      setSessionTitle(title);
      setScreen("chat");
      return conversation.current;
    },
    [stopStream],
  );

  const startPresetMode = useCallback(
    (mode: PresetMode) => {
      if (!pairId) return;
      setChatMode(mode);
      const preset = PRESET_DEFS.find((p) => p.mode === mode);
      startConversation(preset ? t(preset.labelKey) : mode);
    },
    [pairId, startConversation, t],
  );

  // ---- Start scenario conversation ----
  const startBuiltinScenario = useCallback(
    async (scenarioId: string) => {
      const scenario = builtinScenarios.find((s) => s.id === scenarioId);
      if (!scenario || !pairId) return;

      setSelectedBuiltinId(scenarioId);
      setSelectedCustomScenario(null);
      setChatMode("scenario");
      setUserExchanges(0);
      setEvaluation(null);
      const conv = startConversation(scenario.title);
      setWaiting(conv, true);

      try {
        const prompt =
          buildScenarioSystemPrompt(scenario.role, [], null) +
          `\n\nStart the conversation in character as the ${scenario.role}. Say your opening line in ${targetName}, following the FORMAT rules above.`;
        const response = await bridge.askAi(prompt);
        show(conv, [{ role: "assistant", content: response }]);
      } catch (err) {
        show(conv, [{ role: "assistant", content: `${t("chat.errorAi")}: ${err}`, failed: true }]);
      } finally {
        setWaiting(conv, false);
      }
    },
    [pairId, builtinScenarios, buildScenarioSystemPrompt, targetName, startConversation, show, setWaiting, t],
  );

  const startCustomScenario = useCallback(
    async (scenario: ConversationScenario) => {
      setSelectedBuiltinId(null);
      setSelectedCustomScenario(scenario);
      setChatMode("scenario");
      setUserExchanges(0);
      setEvaluation(null);
      const conv = startConversation(scenario.name);
      setWaiting(conv, true);

      try {
        // Route through buildScenarioSystemPrompt so custom scenarios get the
        // same FORMAT rules (target line, italic source translation, optional
        // correction) as built-in ones — the user's `system_prompt` is the
        // character description; the rest is the language scaffolding.
        const prompt =
          buildScenarioSystemPrompt("partner", [], scenario) +
          `\n\nStart the conversation. Say your opening line in ${targetName}, following the FORMAT rules above.`;
        const response = await bridge.askAi(prompt);
        show(conv, [{ role: "assistant", content: response }]);
      } catch (err) {
        show(conv, [{ role: "assistant", content: `${t("chat.errorAi")}: ${err}`, failed: true }]);
      } finally {
        setWaiting(conv, false);
      }
    },
    [buildScenarioSystemPrompt, targetName, startConversation, show, setWaiting, t],
  );

  // ---- Send message (preset mode) ----
  const sendPresetMessage = useCallback(async () => {
    if (!input.trim() || loading || !activePair) return;
    const presetDef = PRESET_DEFS.find((p) => p.mode === chatMode);
    if (!presetDef) return;

    const userMsg = input.trim();
    const conv = conversation.current;
    const keep = (msgs: Message[]) => save(conv, chatMode ?? "free", sessionTitle || t(presetDef.labelKey), msgs);
    setInput("");
    setNotice(null);

    const newMessages: Message[] = [...messages, { role: "user", content: userMsg }];
    show(conv, newMessages);
    setWaiting(conv, true);
    keep(newMessages);

    try {
      let systemPrompt = presetDef.buildSystemPrompt(sourceName, targetName);
      if (inlineCorrection) {
        systemPrompt += "\nAfter each response, add a \"\uD83D\uDCDD Corrections:\" section where you point out any grammar or vocabulary mistakes in the user's message, with the correct form.";
      }
      const apiMessages = [
        { role: "system", content: systemPrompt },
        ...said(newMessages).slice(-20).map((m) => ({ role: m.role, content: m.content })),
      ];

      const response = await streamResponse(() => bridge.askAiConversation(apiMessages));
      const answered: Message[] = [...newMessages, { role: "assistant", content: response }];
      show(conv, answered);
      keep(answered);
    } catch (err) {
      show(conv, [...newMessages, { role: "assistant", content: `${t("chat.errorAi")}: ${err}`, failed: true }]);
    } finally {
      setWaiting(conv, false);
      inputRef.current?.focus();
    }
  }, [input, loading, activePair, chatMode, messages, sessionTitle, sourceName, targetName, inlineCorrection, streamResponse, show, save, setWaiting, t]);

  // ---- Evaluate a finished scenario ----
  const evaluate = useCallback(
    async (conv: SavedConversation, role: string, msgs: Message[]) => {
      try {
        const result = readEvaluation(await bridge.askAi(buildEvaluationPrompt(role, msgs)));
        if (conversation.current !== conv) return;
        if (result) {
          setEvaluation(result);
          setScreen("evaluation");
          // Shown when the user comes back, if they went to another page.
          const cache = useAppStore.getState().conversationCache;
          if (cache?.saved === conv) {
            useAppStore.getState().setConversationCache({ ...cache, evaluation: result, screen: "evaluation" });
          }
        } else {
          setNotice({ failed: true, title: t("conversation.evaluationFailed") });
        }
      } catch (err) {
        if (conversation.current === conv) {
          setNotice({ failed: true, title: t("common.aiFailed"), detail: String(err) });
        }
      }
    },
    [buildEvaluationPrompt, t],
  );

  // ---- Send message (scenario mode) ----
  const sendScenarioMessage = useCallback(async () => {
    if (!input.trim() || loading) return;
    const role = getActiveScenarioRole();
    const userMsg = input.trim();
    const conv = conversation.current;
    const keep = (msgs: Message[]) =>
      save(conv, "scenario", getActiveScenarioTitle(), msgs, selectedCustomScenario?.id ?? null);
    setInput("");
    setNotice(null);

    const newMessages: Message[] = [...messages, { role: "user", content: userMsg }];
    show(conv, newMessages);
    keep(newMessages);
    const newExchangeCount = userExchanges + 1;
    setUserExchanges(newExchangeCount);
    setWaiting(conv, true);

    try {
      const correctionSuffix = inlineCorrection
        ? "\nAfter each response, add a \"\uD83D\uDCDD Corrections:\" section where you point out any grammar or vocabulary mistakes in the user's message, with the correct form."
        : "";

      if (newExchangeCount >= exchangeLimit) {
        // Final response then evaluate
        conv.evaluating = true;
        const responsePrompt =
          buildScenarioSystemPrompt(role, newMessages, selectedCustomScenario) +
          correctionSuffix +
          "\n\nGive your final response in character, then say goodbye.";
        const response = await bridge.askAi(responsePrompt);
        const finalMessages: Message[] = [...newMessages, { role: "assistant", content: response }];
        show(conv, finalMessages);
        keep(finalMessages);
        await evaluate(conv, role, finalMessages);
      } else {
        const prompt =
          buildScenarioSystemPrompt(role, newMessages, selectedCustomScenario) +
          correctionSuffix +
          "\n\nContinue the conversation in character.";
        const response = await bridge.askAi(prompt);
        const answered: Message[] = [...newMessages, { role: "assistant", content: response }];
        show(conv, answered);
        keep(answered);
      }
    } catch (err) {
      show(conv, [...newMessages, { role: "assistant", content: `${t("chat.errorAi")}: ${err}`, failed: true }]);
      // The exchange did not take place.
      if (conversation.current === conv) setUserExchanges(userExchanges);
    } finally {
      setWaiting(conv, false);
      inputRef.current?.focus();
    }
  }, [
    input,
    loading,
    messages,
    userExchanges,
    exchangeLimit,
    inlineCorrection,
    getActiveScenarioRole,
    getActiveScenarioTitle,
    buildScenarioSystemPrompt,
    evaluate,
    show,
    save,
    setWaiting,
    selectedCustomScenario,
    t,
  ]);

  // ---- End scenario early & evaluate ----
  const endAndEvaluate = useCallback(async () => {
    if (!said(messages).some((m) => m.role === "user")) return;
    const conv = conversation.current;
    setNotice(null);
    conv.evaluating = true;
    setWaiting(conv, true);
    save(conv, "scenario", getActiveScenarioTitle(), messages, selectedCustomScenario?.id ?? null);
    await evaluate(conv, getActiveScenarioRole(), messages);
    setWaiting(conv, false);
  }, [getActiveScenarioRole, getActiveScenarioTitle, messages, evaluate, save, setWaiting, selectedCustomScenario]);

  // ---- Unified send handler ----
  const sendMessage = useCallback(() => {
    if (chatMode === "scenario") {
      sendScenarioMessage();
    } else {
      sendPresetMessage();
    }
  }, [chatMode, sendScenarioMessage, sendPresetMessage]);

  // ---- Leave the chat on screen ----
  const leaveConversation = useCallback(() => {
    const left = conversation.current;
    // Resolves the answer being displayed, which is then saved with the conversation.
    stopStream();
    conversation.current = newConversationRecord();
    setMessages([]);
    setInput("");
    setLoading(false);
    setNotice(null);
    if (viewingSession) loadHomeData(true);
    else finish(left, messages, selectedCustomScenario !== null);
  }, [messages, viewingSession, selectedCustomScenario, stopStream, finish, loadHomeData]);

  // ---- Go back to home, from the chat or from the evaluation ----
  const goHome = useCallback(() => {
    leaveConversation();
    setScreen("home");
    setChatMode(null);
    setSelectedBuiltinId(null);
    setSelectedCustomScenario(null);
    setUserExchanges(0);
    setEvaluation(null);
    setViewingSession(null);
  }, [leaveConversation]);

  // ---- View past session ----
  const viewSession = useCallback((session: ConversationSession) => {
    try {
      const msgs = JSON.parse(session.messages) as Message[];
      conversation.current = newConversationRecord();
      setNotice(null);
      setViewingSession(session);
      setSessionTitle(session.title);
      setMessages(msgs);
      setScreen("chat");
      setChatMode(null);
    } catch (err) {
      setNotice({ failed: true, title: t("common.loadFailed"), detail: String(err) });
    }
  }, [t]);

  // ---- Delete session ----
  const deleteSession = useCallback(
    async (sessionId: number) => {
      setConfirmDelete(null);
      try {
        await bridge.deleteConversationSession(sessionId);
        _convCache = null;
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      } catch (err) {
        setNotice({ failed: true, title: t("common.deleteFailed"), detail: String(err) });
      }
    },
    [t],
  );

  // ---- Create custom scenario ----
  const createCustomScenario = useCallback(async () => {
    if (!pairId || !newScenario.name.trim() || !newScenario.systemPrompt.trim()) return;
    try {
      await bridge.saveConversationScenario(
        pairId,
        newScenario.name.trim(),
        newScenario.icon.trim() || "\uD83D\uDCAC",
        newScenario.description.trim(),
        newScenario.systemPrompt.trim(),
      );
      closeScenarioForm();
      loadHomeData(true);
    } catch (err) {
      setFormError(String(err));
    }
  }, [pairId, newScenario, loadHomeData, closeScenarioForm]);

  // ---- Delete custom scenario ----
  const deleteCustomScenario = useCallback(
    async (scenarioId: number) => {
      setConfirmDelete(null);
      try {
        await bridge.deleteConversationScenario(scenarioId);
        _convCache = null;
        setCustomScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
      } catch (err) {
        setNotice({ failed: true, title: t("common.deleteFailed"), detail: String(err) });
      }
    },
    [t],
  );

  // ---- Update custom scenario ----
  const updateCustomScenario = useCallback(async () => {
    if (!editingScenario || !newScenario.name.trim() || !newScenario.systemPrompt.trim()) return;
    try {
      await bridge.updateConversationScenario(
        editingScenario.id,
        newScenario.name.trim(),
        newScenario.icon.trim() || "\uD83D\uDCAC",
        newScenario.description.trim(),
        newScenario.systemPrompt.trim(),
      );
      closeScenarioForm();
      loadHomeData(true);
    } catch (err) {
      setFormError(String(err));
    }
  }, [editingScenario, newScenario, loadHomeData, closeScenarioForm]);

  // ---- Export conversation as markdown ----
  const handleExportConversation = useCallback(async () => {
    const day = viewingSession ? parseDbDate(viewingSession.created_at) : new Date();
    const lines = [
      `# ${sessionTitle || "Conversation"}`,
      `*${day.toLocaleDateString()}*`,
      "",
    ];
    said(messages).forEach((msg) => {
      lines.push(`**${msg.role === "user" ? "You" : "Assistant"}:**`);
      lines.push(msg.content);
      lines.push("");
    });
    try {
      const path = await bridge.saveExport(`conversation-${localDay(day)}.md`, lines.join("\n"));
      setNotice({ failed: false, title: t("conversation.exported", { path }) });
    } catch (err) {
      setNotice({ failed: true, title: t("conversation.exportFailed"), detail: String(err) });
    }
  }, [messages, sessionTitle, viewingSession, t]);

  // ---- Key handler ----
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isSubmitEnter(e) && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // ---- Stars helper ----
  function renderStars(score: number) {
    return (
      <div className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            size={18}
            className={
              i <= score
                ? "text-amber-400 fill-amber-400"
                : "text-gray-300 dark:text-gray-600"
            }
          />
        ))}
      </div>
    );
  }

  // ---- Format date helper ----
  function formatDate(dateStr: string) {
    return parseDbDate(dateStr).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  // ---- Mode label helper ----
  function modeLabel(mode: string): string {
    const preset = PRESET_DEFS.find((p) => p.mode === mode);
    if (preset) return t(preset.labelKey);
    if (mode === "scenario") return t("conversation.title");
    return mode;
  }

  const noticeBox =
    notice &&
    (notice.failed ? (
      <ErrorNote title={notice.title} detail={notice.detail} />
    ) : (
      <p role="status" className="text-sm break-words text-emerald-700 dark:text-emerald-400">{notice.title}</p>
    ));

  // ---- Confirm / cancel, in place of the delete button ----
  function renderConfirmDelete(question: string, onConfirm: () => void) {
    return (
      <div role="group" aria-label={question} className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onConfirm}
          className="px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors"
        >
          {t("common.delete")}
        </button>
        <button
          autoFocus
          onClick={() => setConfirmDelete(null)}
          className="px-3 py-1.5 rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 text-xs font-medium transition-colors"
        >
          {t("common.cancel")}
        </button>
      </div>
    );
  }

  // ===================================================================
  // RENDER: HOME SCREEN
  // ===================================================================
  if (screen === "home") {
    return (
      <div className="space-y-6">

      <PageHeader title={t("conversation.title")} subtitle={t("conversation.subtitle")} />

        {noticeBox}

        {!isAiConfigured && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/10 p-4 flex items-center gap-3">
            <AlertTriangle size={16} className="text-amber-500 flex-shrink-0" />
            <p className="text-sm text-amber-700 dark:text-amber-400">{t("settings.configureAi")}</p>
          </div>
        )}

        {/* Preset modes */}
        <section className="mb-8">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
            {t("chat.title")}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {PRESET_DEFS.map((preset) => {
              const Icon = preset.icon;
              return (
                <button
                  key={preset.mode}
                  onClick={() => startPresetMode(preset.mode)}
                  disabled={!pairId}
                  className="flex flex-col items-center gap-2 p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-amber-400 dark:hover:border-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-all text-center disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                    <Icon size={20} className="text-amber-600 dark:text-amber-400" />
                  </div>
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-300 leading-tight">
                    {t(preset.labelKey)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Scenarios */}
        <section className="mb-8">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
            {t("conversation.chooseScenario")}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {builtinScenarios.map((scenario) => (
              <button
                key={scenario.id}
                onClick={() => startBuiltinScenario(scenario.id)}
                disabled={!pairId}
                className="flex items-start gap-3 p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-amber-400 dark:hover:border-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-all text-left disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="text-2xl flex-shrink-0 mt-0.5">{scenario.icon}</span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">
                    {scenario.title}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {scenario.description}
                  </p>
                </div>
              </button>
            ))}

            {/* Custom scenarios */}
            {customScenarios.map((scenario) => (
              <div
                key={scenario.id}
                className="flex items-start gap-2 pr-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-amber-400 dark:hover:border-amber-600 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-all"
              >
                <button
                  onClick={() => startCustomScenario(scenario)}
                  className="flex items-start gap-3 p-4 min-w-0 flex-1 text-left"
                >
                  <span className="text-2xl flex-shrink-0 mt-0.5">{scenario.icon}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-900 dark:text-white break-words">
                      {scenario.name}
                    </span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5 break-words">
                      {scenario.description}
                    </span>
                  </span>
                </button>
                {confirmDelete === `scenario-${scenario.id}` ? (
                  <div className="py-3">
                    {renderConfirmDelete(t("conversation.deleteScenarioConfirm"), () => deleteCustomScenario(scenario.id))}
                  </div>
                ) : (
                  <div className="flex items-center gap-1 py-2">
                    <button
                      onClick={() => {
                        setEditingScenario(scenario);
                        setNewScenario({
                          name: scenario.name,
                          icon: scenario.icon,
                          description: scenario.description,
                          systemPrompt: scenario.system_prompt,
                        });
                        setShowNewScenarioForm(true);
                      }}
                      className="p-2 rounded-md text-gray-400 hover:text-amber-500 transition-colors"
                      title={t("common.edit")}
                      aria-label={`${t("common.edit")}: ${scenario.name}`}
                    >
                      <PenLine size={14} />
                    </button>
                    <button
                      onClick={() => setConfirmDelete(`scenario-${scenario.id}`)}
                      className="p-2 rounded-md text-gray-400 hover:text-red-500 transition-colors"
                      title={t("common.delete")}
                      aria-label={`${t("common.delete")}: ${scenario.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )}
              </div>
            ))}

            {/* Add custom scenario button */}
            <button
              onClick={() => setShowNewScenarioForm(true)}
              disabled={!pairId}
              className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:border-amber-400 dark:hover:border-amber-600 hover:text-amber-600 dark:hover:text-amber-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus size={18} />
              <span className="text-sm font-medium">{t("common.add")}</span>
            </button>
          </div>
        </section>

        {/* New scenario form modal */}
        {showNewScenarioForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div
              ref={formRef}
              role="dialog"
              aria-modal="true"
              aria-label={editingScenario ? t("common.edit") : t("common.add")}
              className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 w-full max-w-md mx-4 p-6 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                  {editingScenario ? t("common.edit") : t("common.add")}
                </h3>
                <button
                  onClick={closeScenarioForm}
                  aria-label={t("common.close")}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newScenario.icon}
                    onChange={(e) => setNewScenario((s) => ({ ...s, icon: e.target.value }))}
                    className="w-14 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-2 py-2 text-center text-xl focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                    maxLength={16}
                    aria-label={t("conversation.scenarioIcon")}
                  />
                  <input
                    type="text"
                    value={newScenario.name}
                    onChange={(e) => setNewScenario((s) => ({ ...s, name: e.target.value }))}
                    data-autofocus
                    aria-label={t("conversation.scenarioNamePlaceholder")}
                    placeholder={t("conversation.scenarioNamePlaceholder")}
                    className="flex-1 min-w-0 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                  />
                </div>
                <input
                  type="text"
                  value={newScenario.description}
                  onChange={(e) => setNewScenario((s) => ({ ...s, description: e.target.value }))}
                  aria-label={t("conversation.scenarioDescPlaceholder")}
                  placeholder={t("conversation.scenarioDescPlaceholder")}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500"
                />
                <textarea
                  value={newScenario.systemPrompt}
                  onChange={(e) => setNewScenario((s) => ({ ...s, systemPrompt: e.target.value }))}
                  aria-label={t("conversation.scenarioPromptPlaceholder")}
                  placeholder={t("conversation.scenarioPromptPlaceholder")}
                  rows={4}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 resize-none"
                />
                {formError && <ErrorNote title={t("common.saveFailed")} detail={formError} />}
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={closeScenarioForm}
                    className="flex-1 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    onClick={editingScenario ? updateCustomScenario : createCustomScenario}
                    disabled={!newScenario.name.trim() || !newScenario.systemPrompt.trim()}
                    className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {t("common.save")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Conversation history */}
        {(homeLoading || sessions.length > 0) && (
          <section>
            <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3 flex items-center gap-2">
              <Clock size={16} />
              <span>{t("conversation.history")}</span>
              {homeLoading && <Loader2 size={14} className="animate-spin text-gray-400" />}
            </h2>
            {homeLoading && sessions.length === 0 ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-14 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    className="flex items-center gap-2 pr-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-amber-400 dark:hover:border-amber-600 transition-all"
                  >
                    <button
                      onClick={() => viewSession(session)}
                      className="flex items-center gap-3 p-3 min-w-0 flex-1 text-left"
                    >
                      <span className="w-9 h-9 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center flex-shrink-0">
                        <Eye size={16} className="text-gray-500 dark:text-gray-400" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900 dark:text-white truncate">
                          {session.title}
                        </span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                          {modeLabel(session.mode)} &middot; {formatDate(session.created_at)}
                        </span>
                      </span>
                    </button>
                    {confirmDelete === `session-${session.id}` ? (
                      renderConfirmDelete(t("conversation.deleteSessionConfirm"), () => deleteSession(session.id))
                    ) : (
                      <button
                        onClick={() => setConfirmDelete(`session-${session.id}`)}
                        className="p-2 rounded-md text-gray-400 hover:text-red-500 transition-colors"
                        title={t("common.delete")}
                        aria-label={`${t("common.delete")}: ${session.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {hasOlder && (
                  <button
                    onClick={() => loadHomeData(true, HISTORY_LENGTH)}
                    disabled={homeLoading}
                    className="w-full p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-medium text-gray-700 dark:text-gray-300 hover:border-amber-400 dark:hover:border-amber-600 transition-all disabled:opacity-50"
                  >
                    {t("conversation.showOlder")}
                  </button>
                )}
              </div>
            )}
          </section>
        )}

          {/* Empty state removed — direct access to presets/scenarios */}
      </div>
    );
  }

  // ===================================================================
  // RENDER: EVALUATION SCREEN
  // ===================================================================
  if (screen === "evaluation" && evaluation) {
    const scores = [
      { label: t("conversation.fluency"), score: evaluation.fluency },
      { label: t("conversation.grammarScore"), score: evaluation.grammar },
      { label: t("conversation.vocabularyScore"), score: evaluation.vocabulary },
    ];

    return (
      <div className="max-w-lg mx-auto py-8">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-amber-100 dark:bg-amber-900/30 mb-4">
            <Star size={40} className="text-amber-500 fill-amber-500" />
          </div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("conversation.evaluation")}
          </h2>
        </div>

        {noticeBox && <div className="mb-6">{noticeBox}</div>}

        {/* Scores */}
        <div className="space-y-4 mb-8">
          {scores.map((item) => (
            <div
              key={item.label}
              className="flex items-center justify-between rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-5 py-4"
            >
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                {item.label}
              </span>
              {renderStars(item.score)}
            </div>
          ))}
        </div>

        {/* Corrections */}
        {evaluation.corrections.length > 0 && (
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
              {t("conversation.corrections")}
            </h3>
            <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-4">
              <ul className="space-y-2">
                {evaluation.corrections.map((correction, i) => (
                  <li
                    key={i}
                    className="text-sm text-amber-800 dark:text-amber-300 flex gap-2"
                  >
                    <span className="text-amber-500 flex-shrink-0">-</span>
                    {correction}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Summary */}
        {evaluation.summary && (
          <div className="mb-8">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
              {t("conversation.summary")}
            </h3>
            <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                {evaluation.summary}
              </p>
            </div>
          </div>
        )}

        {/* Try again */}
        <button
          onClick={goHome}
          className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-semibold transition-colors"
        >
          <RotateCcw size={18} />
          {t("conversation.tryAgain")}
        </button>
      </div>
    );
  }

  // ===================================================================
  // RENDER: CHAT SCREEN (preset, scenario, or view-only replay)
  // ===================================================================
  const isViewOnly = viewingSession !== null;
  const isScenario = chatMode === "scenario";
  const isProcessing = loading || isStreaming || streamLoading;

  // Header info
  const chatTitle = isViewOnly
    ? viewingSession.title
    : isScenario
      ? getActiveScenarioTitle()
      : (PRESET_DEFS.find((p) => p.mode === chatMode)
          ? t(PRESET_DEFS.find((p) => p.mode === chatMode)!.labelKey)
          : t("chat.title"));
  const chatIcon = isScenario ? getActiveScenarioIcon() : null;
  const ChatHeaderIcon = !isScenario
    ? (PRESET_DEFS.find((p) => p.mode === chatMode)?.icon ?? MessageSquare)
    : null;

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] lg:h-[calc(100vh-3rem)] -m-6">
      <div className="px-6 pt-4">
      </div>
      {/* Header */}
      <div className="flex-shrink-0 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => (conversation.current.evaluating ? setConfirmLeave(true) : goHome())}
              aria-label={t("common.back")}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="flex items-center gap-2">
              {chatIcon ? (
                <span className="text-xl">{chatIcon}</span>
              ) : ChatHeaderIcon ? (
                <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                  <ChatHeaderIcon size={18} className="text-amber-600 dark:text-amber-400" />
                </div>
              ) : null}
              <div>
                <h1 className="text-sm font-bold text-gray-900 dark:text-white">
                  {chatTitle}
                </h1>
                {/* Counter removed */}
                {isViewOnly && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {modeLabel(viewingSession.mode)} &middot; {formatDate(viewingSession.created_at)}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Export conversation as markdown */}
            {said(messages).length > 0 && (
              <button
                onClick={handleExportConversation}
                aria-label={t("conversation.export")}
                // The answer being written is not one of the messages yet.
                disabled={isStreaming}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors disabled:opacity-50"
                title={t("conversation.export")}
              >
                <FileDown size={14} />
              </button>
            )}

            {/* Scenario: end & evaluate button */}
            {isScenario && !isViewOnly && said(messages).some((m) => m.role === "user") && (
              <button
                onClick={endAndEvaluate}
                aria-label={t("conversation.endConversation")}
                disabled={isProcessing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg transition-colors disabled:opacity-50"
              >
                <Star size={14} />
                <span className="hidden sm:inline">{t("conversation.endConversation")}</span>
              </button>
            )}

            {/* Preset: new conversation button */}
            {!isScenario && !isViewOnly && messages.length > 0 && (
              <button
                onClick={leaveConversation}
                aria-label={t("chat.clear")}
                disabled={isProcessing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg transition-colors disabled:opacity-50"
              >
                <RotateCcw size={14} />
                <span className="hidden sm:inline">{t("chat.clear")}</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline correction toggle */}
        {!isViewOnly && (
          <div className="mt-3 flex items-center gap-4 flex-wrap">
            <button
              type="button"
              role="switch"
              aria-checked={inlineCorrection}
              onClick={() => setInlineCorrection((v) => !v)}
              className="flex items-center gap-2 py-1 text-xs text-gray-500 dark:text-gray-400"
            >
              <span className={`relative w-8 h-4.5 rounded-full transition-colors ${inlineCorrection ? "bg-amber-500" : "bg-gray-300 dark:bg-gray-600"}`}>
                <span
                  className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${inlineCorrection ? "translate-x-3.5" : ""}`}
                />
              </span>
              <span>{t("conversation.inlineCorrection")}</span>
            </button>
          </div>
        )}

        {noticeBox && <div className="mt-3">{noticeBox}</div>}

        {confirmLeave && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/10 text-sm text-amber-800 dark:text-amber-300">
            <p className="flex-1 min-w-48">{t("conversation.leaveEvaluation")}</p>
            <button onClick={goHome} className="font-medium underline">
              {t("conversation.leave")}
            </button>
            <button onClick={() => setConfirmLeave(false)} className="font-medium underline">
              {t("common.cancel")}
            </button>
          </div>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4 bg-gray-50 dark:bg-gray-950">
        {/* Empty state for preset modes */}
        {messages.length === 0 && !isViewOnly && !isScenario && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mb-4">
              <MessageSquare size={32} className="text-amber-500 dark:text-amber-400" />
            </div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
              {t("chat.hello")}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md">
              {t("chat.askQuestions")}
            </p>
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[80%] sm:max-w-[70%] break-words rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                msg.role === "user"
                  ? "bg-amber-500 text-white rounded-br-md"
                  : "bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700 rounded-bl-md"
              }`}
            >
              <div
                dangerouslySetInnerHTML={{ __html: formatMessage(msg.content) }}
              />
            </div>
          </div>
        ))}

        {/* Streaming response (preset mode only) */}
        {(isStreaming || streamLoading) && !isScenario && (
          <div className="flex justify-start">
            <div className="max-w-[80%] sm:max-w-[70%] bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl rounded-bl-md px-4 py-3 shadow-sm">
              {streamLoading ? (
                <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <Loader2 size={16} className="animate-spin" />
                  <span>{t("chat.thinking")}</span>
                </div>
              ) : (
                <div>
                  <pre className="text-sm leading-relaxed text-gray-900 dark:text-gray-100 whitespace-pre-wrap break-words font-sans">
                    {displayedText}
                  </pre>
                  <button
                    onClick={stopStream}
                    className="mt-1 flex items-center gap-1 text-[10px] text-gray-400 hover:text-gray-600"
                  >
                    <X size={8} /> {t("chat.stop")}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Loading indicator (scenario mode or fallback) */}
        {loading && !isStreaming && !streamLoading && (
          <div className="flex justify-start">
            <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl rounded-bl-md px-4 py-3 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                <Loader2 size={16} className="animate-spin" />
                <span>{t("chat.thinking")}</span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input (hidden when viewing past session) */}
      {!isViewOnly && (
        <div className="flex-shrink-0 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-4">
          <div className="flex items-end gap-3">
            <div className="flex-1 relative">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t("chat.typePlaceholder")}
                aria-label={t("chat.typePlaceholder")}
                disabled={isProcessing}
                rows={1}
                className="w-full resize-none rounded-xl border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800 px-4 py-3 pr-4 text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-500/40 focus:border-amber-500 disabled:opacity-50 transition-colors"
                style={{ maxHeight: "120px" }}
                onInput={(e) => {
                  const target = e.target as HTMLTextAreaElement;
                  target.style.height = "auto";
                  target.style.height = Math.min(target.scrollHeight, 120) + "px";
                }}
              />
            </div>
            <button
              onClick={sendMessage}
              aria-label={t("common.send")}
              disabled={!input.trim() || isProcessing}
              className="flex-shrink-0 flex items-center justify-center w-11 h-11 rounded-xl bg-amber-500 hover:bg-amber-600 text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-amber-500 shadow-sm"
            >
              {isProcessing ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Send size={18} />
              )}
            </button>
          </div>
          <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-2 text-center">
            {t("chat.shiftEnter")}
          </p>
        </div>
      )}

      {/* View-only footer */}
      {isViewOnly && (
        <div className="flex-shrink-0 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-4">
          <button
            onClick={goHome}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-gray-300 dark:border-gray-600 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            <ArrowLeft size={16} />
            {t("common.back")}
          </button>
        </div>
      )}
    </div>
  );
}

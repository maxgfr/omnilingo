import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import * as bridge from "../lib/bridge";
import type { Evaluation } from "../lib/aiContent";
import type { Settings, LanguagePair, AiSettings, ConversationScenario, ConversationSession } from "../types";

// ─── View cache types (session-scoped, NOT persisted) ────────────────
interface DictionaryCache {
  searchQuery: string;
  selectedId: number | null;
  aiQuery: string | null;
  aiContent: string | null;
}

interface GrammarCache {
  searchQuery: string;
  selectedTopicId: string | null;
  aiTopic: string;
  aiLesson: string | null; // JSON-serialized GrammarTopic
}

interface ConjugationCache {
  aiVerbInput: string;
  // JSON-serialized Verb (the last AI-generated verb in the current session)
  aiVerb: string | null;
  // "table" | "practice"
  view: string;
}

/** A conversation being saved as it goes. One object per conversation, shared by reference. */
export interface SavedConversation {
  /** Row in the history, null until the first exchange is written. */
  id: number | null;
  /** The last write, so that two of them never cross. */
  saving: Promise<void>;
  /** An answer of the AI is on its way. */
  waiting: boolean;
  /** Its evaluation is on its way: it comes once, and is not saved. */
  evaluating?: boolean;
}

interface ConversationCache {
  screen: string;
  chatMode: string | null;
  messages: Array<{ role: string; content: string; failed?: boolean }>;
  saved?: SavedConversation;
  sessionTitle?: string;
  builtinId?: string | null;
  customScenario?: ConversationScenario | null;
  userExchanges?: number;
  evaluation?: Evaluation | null;
  viewingSession?: ConversationSession | null;
}

// ─── State shape ─────────────────────────────────────────────────────
export interface AppState {
  // Core
  settings: Settings | null;
  languagePairs: LanguagePair[];
  loading: boolean;
  /** Why the saved data could not be read, null when it was. */
  loadError: string | null;

  // Active language pair (single, global)
  activePairId: number | null;

  // AI settings (persisted in store + backend)
  aiProvider: string;
  aiApiKey: string;
  aiModel: string;
  aiCustomUrl: string;

  // View caches (session-scoped, NOT persisted to localStorage)
  dictionaryCache: DictionaryCache | null;
  grammarCache: GrammarCache | null;
  conjugationCache: ConjugationCache | null;
  conversationCache: ConversationCache | null;
  toolInputCache: Record<string, string>;
  toolResultCache: Record<string, string>;

  // Actions – core
  reloadSettings: () => Promise<void>;
  updateSetting: (key: string, value: string) => Promise<void>;
  switchPair: (pairId: number) => void;

  // Actions – AI
  setAiConfig: (provider: string, apiKey: string, model: string, customUrl?: string) => Promise<void>;
  loadAiSettings: () => Promise<void>;

  // Actions – view caches
  setDictionaryCache: (cache: DictionaryCache | null) => void;
  setGrammarCache: (cache: GrammarCache | null) => void;
  setConjugationCache: (cache: ConjugationCache | null) => void;
  setConversationCache: (cache: ConversationCache | null) => void;
  setToolInput: (tool: string, value: string) => void;
  setToolResult: (tool: string, value: string | null) => void;

  // Actions – global reset
  resetAllState: () => void;
}

const NO_PAGE_STATE = {
  dictionaryCache: null,
  grammarCache: null,
  conjugationCache: null,
  conversationCache: null,
  toolInputCache: {},
  toolResultCache: {},
};

const STORE_NAME = "omnilingo-app-store";

// The backend is authoritative and migrates its old SQLite credential before returning it.
// Do not overwrite the legacy UI store until that has succeeded, including a rare older
// profile where the UI was the only copy.
function legacyUiCredential(): { apiKey: string; provider: string; model: string } | null {
  try {
    const state = JSON.parse(localStorage.getItem(STORE_NAME) || "null")?.state;
    if (typeof state?.aiApiKey !== "string" || !state.aiApiKey) return null;
    return { apiKey: state.aiApiKey, provider: state.aiProvider || "claude-code", model: state.aiModel || "" };
  } catch { return null; }
}
let credentialMigrationComplete = false;
async function loadSecureAiSettings(): Promise<AiSettings> {
  let ai = await bridge.getAiSettings();
  const legacy = legacyUiCredential();
  if (!ai.api_key && legacy) {
    await bridge.setAiProvider(legacy.provider, legacy.apiKey, legacy.model);
    ai = await bridge.getAiSettings();
    if (ai.api_key !== legacy.apiKey) throw new Error("Credential migration not committed");
  }
  credentialMigrationComplete = true;
  return ai;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      // ── Initial state ────────────────────────────────────────────
      settings: null,
      languagePairs: [],
      loading: true,
      loadError: null,
      activePairId: null,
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

      // ── Core actions ─────────────────────────────────────────────
      reloadSettings: async () => {
        try {
          const [s, pairs] = await Promise.all([
            bridge.getSettings(),
            bridge.getLanguagePairs(),
          ]);
          let ai: AiSettings | null = null;
          try {
            ai = await loadSecureAiSettings();
          } catch { /* ignore */ }

          set((state) => {
            const known = (id: number | null) => (pairs.some((p) => p.id === id) ? id : null);
            const activePairId =
              known(state.activePairId) ?? known(s.active_language_pair_id) ?? pairs[0]?.id ?? null;

            return {
              settings: s,
              languagePairs: pairs,
              loading: false,
              loadError: null,
              activePairId,
              // The pair shown was deleted: what its pages held must not be saved with another.
              ...(state.activePairId !== null && activePairId !== state.activePairId ? NO_PAGE_STATE : {}),
              ...(ai ? {
                aiProvider: ai.provider,
                aiModel: ai.model,
                aiApiKey: ai.api_key,
              } : {}),
            };
          });
          // The backend names this pair in every request to the AI: after the first pair
          // is created, or the active one deleted, it does not know which one is shown.
          const shown = get().activePairId;
          if (shown !== null && shown !== s.active_language_pair_id) {
            bridge.setActiveLanguagePair(shown).catch(console.error);
          }
        } catch (err) {
          console.error("Failed to load settings:", err);
          set({ loading: false, loadError: err instanceof Error ? err.message : String(err) });
        }
      },

      updateSetting: async (key: string, value: string) => {
        await bridge.updateSetting(key, value);
        await get().reloadSettings();
      },

      switchPair: (pairId: number) => {
        set({
          activePairId: pairId,
          // Invalidate all view caches on pair switch
          ...NO_PAGE_STATE,
        });
        bridge.setActiveLanguagePair(pairId).catch(console.error);
      },

      // ── AI actions ───────────────────────────────────────────────
      setAiConfig: async (provider, apiKey, model, customUrl) => {
        await bridge.setAiProvider(provider, apiKey, model);
        credentialMigrationComplete = true;
        set({
          aiProvider: provider,
          aiApiKey: apiKey,
          aiModel: model,
          ...(customUrl !== undefined ? { aiCustomUrl: customUrl } : {}),
        });
      },

      loadAiSettings: async () => {
        try {
          const ai = await loadSecureAiSettings();
          set(() => ({
            aiProvider: ai.provider,
            aiModel: ai.model,
            aiApiKey: ai.api_key,
          }));
        } catch { /* ignore */ }
      },

      // ── Global reset ───────────────────────────────────────────────
      resetAllState: () => set(NO_PAGE_STATE),

      // ── View cache actions ─────────────────────────────────────────
      setDictionaryCache: (cache) => set({ dictionaryCache: cache }),
      setGrammarCache: (cache) => set({ grammarCache: cache }),
      setConjugationCache: (cache) => set({ conjugationCache: cache }),
      setConversationCache: (cache) => set({ conversationCache: cache }),
      setToolInput: (tool, value) =>
        set((state) => ({
          toolInputCache: { ...state.toolInputCache, [tool]: value },
        })),
      setToolResult: (tool, value) =>
        set((state) => {
          const next = { ...state.toolResultCache };
          if (value === null) delete next[tool];
          else next[tool] = value;
          return { toolResultCache: next };
        }),
    }),
    {
      name: STORE_NAME,
      storage: createJSONStorage(() => ({
        getItem: (key) => localStorage.getItem(key),
        setItem: (key, value) => {
          if (!credentialMigrationComplete && legacyUiCredential()) return;
          localStorage.setItem(key, value);
        },
        removeItem: (key) => localStorage.removeItem(key),
      })),
      merge: (persisted, state) => {
        const old = (persisted || {}) as Partial<AppState>;
        return {
          ...state,
          ...(typeof old.activePairId === "number" ? { activePairId: old.activePairId } : {}),
          ...(typeof old.aiProvider === "string" ? { aiProvider: old.aiProvider } : {}),
          ...(typeof old.aiModel === "string" ? { aiModel: old.aiModel } : {}),
          ...(typeof old.aiCustomUrl === "string" ? { aiCustomUrl: old.aiCustomUrl } : {}),
        };
      },
      partialize: (state) => ({
        activePairId: state.activePairId,
        aiProvider: state.aiProvider,
        aiModel: state.aiModel,
        aiCustomUrl: state.aiCustomUrl,
      }),
    },
  ),
);

/** As on the first day, once the backend has deleted everything. */
export function startOver() {
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (key.startsWith("omnilingo-")) storage.removeItem(key);
    }
  }
  useAppStore.setState({
    ...NO_PAGE_STATE,
    settings: null,
    languagePairs: [],
    activePairId: null,
    aiProvider: "claude-code",
    aiApiKey: "",
    aiModel: "",
    aiCustomUrl: "",
  });
}

// ─── Derived selectors (pure functions, safe to use in components) ───

export function selectActivePair(state: AppState): LanguagePair | null {
  const { activePairId, languagePairs } = state;
  if (activePairId != null) {
    const found = languagePairs.find((p) => p.id === activePairId);
    if (found) return found;
  }
  return languagePairs[0] ?? null;
}

export function selectIsAiConfigured(state: AppState): boolean {
  const { aiProvider } = state;
  if (!aiProvider) return false;
  const localProviders = ["claude-code", "ollama", "lmstudio", "codex"];
  if (localProviders.includes(aiProvider)) return true;
  // A server of one's own may not ask for a key.
  if (aiProvider === "custom" && state.aiCustomUrl) return true;
  return Boolean(state.aiApiKey);
}

import { useState, useCallback, useEffect, useRef } from "react";

/**
 * Progressive display hook for AI responses.
 * Shows text character by character for a streaming-like UX effect.
 * Uses the existing askAi() under the hood (no backend changes needed).
 */
export function useStreamingResponse() {
  const [displayedText, setDisplayedText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const intervalRef = useRef<number | null>(null);
  // Hands the whole answer to the caller of the current run.
  const finishRef = useRef<(() => void) | null>(null);
  const runRef = useRef(0);

  /** Forget the display of the current run. Its caller still gets the whole answer. */
  const abandon = useCallback(() => {
    runRef.current += 1;
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    finishRef.current?.();
    finishRef.current = null;
  }, []);

  useEffect(() => abandon, [abandon]);

  const stop = useCallback(() => {
    abandon();
    setDisplayedText("");
    setIsStreaming(false);
    setIsLoading(false);
  }, [abandon]);

  const streamResponse = useCallback(
    async (fetchFn: () => Promise<string>): Promise<string> => {
      abandon();
      const run = runRef.current;
      setDisplayedText("");
      setIsLoading(true);
      setIsStreaming(false);

      try {
        const response = await fetchFn();
        if (runRef.current !== run) return response;
        setIsLoading(false);
        setIsStreaming(true);

        // Progressive reveal: much faster for longer texts
        const chars = [...response];
        const charsPerTick = Math.max(3, Math.ceil(chars.length / 40)); // ~0.7 seconds total
        let idx = 0;

        return await new Promise<string>((resolve) => {
          finishRef.current = () => resolve(response);
          intervalRef.current = window.setInterval(() => {
            idx += charsPerTick;
            if (idx >= chars.length) stop();
            else setDisplayedText(chars.slice(0, idx).join(""));
          }, 16); // ~60fps
        });
      } catch (err) {
        if (runRef.current === run) {
          setIsLoading(false);
          setIsStreaming(false);
        }
        throw err;
      }
    },
    [abandon, stop],
  );

  return { displayedText, isStreaming, isLoading, streamResponse, stop };
}

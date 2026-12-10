import { voiceSupport } from "./runtime";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { SpeechSession, type SpeechOptions } from "./session";
export function useDictation(disabled = false) {
  const [support] = useState(voiceSupport);
  const [state, setState] = useState<"starting" | "listening" | "idle">("idle"),
    [transcript, setTranscript] = useState(""),
    [error, setError] = useState("");
  const session = useRef<SpeechSession | null>(null),
    alive = useRef(true),
    focused = useRef(true),
    attempt = useRef(0);
  const cancel = useCallback(() => {
    attempt.current++;
    session.current?.cancel();
    session.current = null;
  }, []);
  useEffect(() => {
    alive.current = true;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") cancel();
    });
    return () => {
      alive.current = false;
      cancel();
      subscription.remove();
    };
  }, [cancel]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        cancel();
      };
    }, [cancel]),
  );
  useEffect(() => {
    if (disabled) cancel();
  }, [disabled, cancel]);
  const start = useCallback(
    (options: {
      language?: string;
      onFinal: (text: string) => void;
      onPartial?: (text: string) => void;
      onError?: (message: string) => void;
    }) => {
      if (
        disabled ||
        !alive.current ||
        !focused.current ||
        AppState.currentState !== "active"
      )
        return;
      cancel();
      const run = ++attempt.current;
      setTranscript("");
      setError("");
      const current = () =>
        alive.current && focused.current && attempt.current === run;
      const handlers: SpeechOptions = {
        language: options.language || "en-IN",
        onState: (next) => {
          if (alive.current) setState(next);
        },
        onPartial: (text) => {
          if (current()) {
            setTranscript(text);
            options.onPartial?.(text);
          }
        },
        onFinal: (text) => {
          if (current()) {
            setTranscript(text);
            options.onFinal(text);
          }
        },
        onError: (message) => {
          if (current()) {
            setError(message);
            options.onError?.(message);
          }
        },
      };
      const next = new SpeechSession(handlers);
      session.current = next;
      void next.start();
    },
    [cancel, disabled],
  );
  const resetFeedback = useCallback(() => {
    setError("");
    setTranscript("");
  }, []);
  return {
    support,
    state,
    transcript,
    error,
    start,
    cancel,
    resetFeedback,
    active: state !== "idle",
  };
}

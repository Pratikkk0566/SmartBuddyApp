import { getSessionGeneration, subscribeSession } from "../../core/client";
export type Recognizer =
  typeof import("expo-speech-recognition").ExpoSpeechRecognitionModule;
export type SpeechOptions = {
  language: string;
  onPartial?: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onState: (state: "starting" | "listening" | "idle") => void;
};
let owner: SpeechSession | null = null;
let microphoneEpoch = 0;
export const getMicrophoneEpoch = () => microphoneEpoch;
export class SpeechSession {
  private cancelled = false;
  private recognizer: Recognizer | null = null;
  private listeners: { remove: () => void }[] = [];
  private timeout: ReturnType<typeof setTimeout> | undefined;
  private endTimer: ReturnType<typeof setTimeout> | undefined;
  private unsubscribe: (() => void) | undefined;
  private generation = getSessionGeneration();
  private finished = false;
  constructor(
    private options: SpeechOptions,
    private provider: () => Promise<Recognizer> = async () =>
      (await import("./runtime")).loadRecognizer(),
  ) {}
  private current() {
    return (
      !this.cancelled &&
      !this.finished &&
      owner === this &&
      getSessionGeneration() === this.generation
    );
  }
  cancel() {
    const own = owner === this;
    this.cancelled = true;
    clearTimeout(this.timeout);
    clearTimeout(this.endTimer);
    this.listeners.forEach((listener) => listener.remove());
    this.listeners = [];
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (own) {
      owner = null;
      try {
        this.recognizer?.abort();
      } catch {}
      this.options.onState("idle");
    }
  }
  private fail(message: string) {
    if (!this.current()) return;
    this.cancel();
    if (getSessionGeneration() === this.generation)
      this.options.onError(message);
  }
  private complete(text: string) {
    if (!this.current()) return;
    const value = text.trim();
    this.cancel();
    this.finished = true;
    if (value && getSessionGeneration() === this.generation)
      this.options.onFinal(value);
    else this.options.onError("No speech was recognized. Please try again.");
  }
  async start() {
    if (this.cancelled || this.finished || owner === this) return;
    microphoneEpoch++;
    owner?.cancel();
    owner = this;
    this.options.onState("starting");
    this.unsubscribe = subscribeSession(() => {
      if (getSessionGeneration() !== this.generation) this.cancel();
    });
    try {
      const speech = await this.provider();
      if (!this.current()) return;
      this.recognizer = speech;
      if (!speech.isRecognitionAvailable())
        throw new Error(
          "Speech recognition is unavailable. You can type the value instead.",
        );
      const permission = await speech.requestPermissionsAsync();
      if (!this.current()) return;
      if (!permission.granted)
        throw new Error(
          "Microphone/speech permission was not granted. Enable it in device settings or type the value.",
        );
      this.listeners = [
        speech.addListener("result", (event) => {
          if (!this.current()) return;
          const text = event.results[0]?.transcript?.trim() || "";
          if (event.isFinal) this.complete(text);
          else if (text) this.options.onPartial?.(text);
        }),
        speech.addListener("error", (event) =>
          this.fail(
            event.message || "Speech could not be recognized. Please retry.",
          ),
        ),
        speech.addListener("end", () => {
          if (this.current()) {
            clearTimeout(this.endTimer);
            this.endTimer = setTimeout(
              () =>
                this.fail(
                  "The microphone stopped without a final reading. Please retry or type the value.",
                ),
              2200,
            );
          }
        }),
      ];
      this.options.onState("listening");
      this.timeout = setTimeout(
        () =>
          this.fail("Voice entry timed out. Please retry or type the value."),
        25000,
      );
      speech.start({
        lang: this.options.language,
        interimResults: true,
        continuous: false,
        iosTaskHint: "dictation",
        recordingOptions: { persist: false },
      });
    } catch (error) {
      this.fail(
        error instanceof Error &&
          /native module|ExpoSpeechRecognition/.test(error.message)
          ? "Install the updated development app to enable voice entry."
          : error instanceof Error
            ? error.message
            : "Could not start the microphone.",
      );
    }
  }
}

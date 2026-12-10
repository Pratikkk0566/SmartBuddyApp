import { bestAssistantTarget, planAssistantCommand } from "./assistant-intent";
import React, {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Text, View, AppState } from "react-native";
import {
  Button,
  FilterChip,
  Card,
  Field,
  Label,
  Muted,
  ErrorNotice,
} from "../../components/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TaskSheet, TaskSelect } from "../../components/form-controls";
import { useDictation } from "../voice/use-dictation";
import {
  getSessionGeneration,
  assertSessionGeneration,
} from "../../core/client";
import {
  ipdSections,
  parseAssistantFields,
  type AssistantField,
} from "./assistant-model";
export type AssistantTarget = {
  id: string;
  title: string;
  fields: AssistantField[];
  values?: Record<string, string>;
  apply: (values: Record<string, string>) => void;
  submit?: () => void | Promise<void>;
  disabled?: boolean;
};
type TargetInfo = Omit<AssistantTarget, "apply" | "submit"> & {
  canSubmit: boolean;
};
type Slot = { info: TargetInfo; get: () => AssistantTarget };
const Context = createContext<{ register: (slot: Slot) => () => void } | null>(
  null,
);
export function useAssistantTarget(target: AssistantTarget) {
  const context = useContext(Context),
    ref = useRef(target);
  useLayoutEffect(() => {
    ref.current = target;
  }, [target]);
  const register = context?.register,
    signature = JSON.stringify({
      id: target.id,
      title: target.title,
      fields: target.fields,
      values: target.values,
      disabled: target.disabled,
      canSubmit: !!target.submit,
    });
  useLayoutEffect(
    () =>
      register?.({
        info: JSON.parse(signature) as TargetInfo,
        get: () => ref.current,
      }),
    [register, signature],
  );
}
export function IpdAssistantProvider({
  children,
  onNavigate,
  patientLabel,
  enabled = false,
}: {
  children: React.ReactNode;
  onNavigate: (section: string) => void | boolean;
  patientLabel: string;
  /** Kept available for a future rollout; hidden by default at product request. */
  enabled?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [slots, setSlots] = useState<Map<string, Slot>>(() => new Map());
  const [open, setOpen] = useState(false),
    [advanced, setAdvanced] = useState(false),
    [command, setCommand] = useState(""),
    [targetId, setTargetId] = useState(""),
    [fieldKey, setFieldKey] = useState(""),
    [language, setLanguage] = useState("en-IN"),
    [values, setValues] = useState<Record<string, string>>({}),
    [issues, setIssues] = useState<string[]>([]),
    [saveRequest, setSaveRequest] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [proposal, setProposal] = useState<Slot | null>(null),
    [clarify, setClarify] = useState<string[] | null>(null),
    [chooseField, setChooseField] = useState(false);
  const pending = useRef<{ section: string; command: string } | null>(null),
    pendingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    generation = useRef(getSessionGeneration()),
    saving = useRef(false);
  const speech = useDictation(busy),
    cancelSpeech = speech.cancel;
  const register = useCallback(
    (slot: Slot) => {
      const id = slot.info.id;
      setSlots((current) => new Map(current).set(id, slot));
      return () => {
        cancelSpeech();
        setSlots((current) => {
          if (current.get(id) !== slot) return current;
          const next = new Map(current);
          next.delete(id);
          return next;
        });
      };
    },
    [cancelSpeech],
  );
  const targets = [...slots.values()].map((s) => s.info),
    selected =
      slots.get(targetId) ||
      [...slots.values()].find((s) => !s.info.id.includes("-")) ||
      (slots.values().next().value as Slot | undefined),
    target = selected?.info,
    currentProposal =
      proposal && slots.get(proposal.info.id) === proposal ? proposal : null,
    proposedValues = currentProposal ? values : {};
  function clear() {
    setValues({});
    setIssues([]);
    setSaveRequest(false);
    setProposal(null);
    setClarify(null);
    setChooseField(false);
  }
  function cancelPending() {
    pending.current = null;
    clearTimeout(pendingTimer.current);
  }
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        pending.current = null;
        clearTimeout(pendingTimer.current);
        setValues({});
        setSaveRequest(false);
        setProposal(null);
      }
    });
    return () => {
      sub.remove();
      clearTimeout(pendingTimer.current);
    };
  }, []);
  function propose(slot: Slot, text: string, key?: string) {
    const form = slot.get();
    if (form.disabled) {
      setMessage(
        "This form is still loading or needs attention. Return to the form to retry, then ask me again.",
      );
      return;
    }
    const result = parseAssistantFields(text, form.fields, key);
    setProposal(slot);
    setValues(result.values);
    setIssues(result.issues);
    const count = Object.keys(result.values).length;
    setMessage(
      count
        ? "I prepared " +
            count +
            (count === 1 ? " field" : " fields") +
            ". Check the values below."
        : "I couldn't identify a clear value. Tell me the field and value, or choose a field below.",
    );
    if (!count) setChooseField(true);
  }
  function process(text: string, slot = selected, key = fieldKey) {
    speech.cancel();
    cancelPending();
    clear();
    speech.resetFeedback();
    setMessage("");
    setCommand(text);
    try {
      assertSessionGeneration(generation.current);
    } catch {
      setMessage("Your session changed. Sign in again before continuing.");
      return;
    }
    if (!key) {
      const best = bestAssistantTarget(
        text,
        [...slots.values()].filter((s) => !s.info.disabled).map((s) => s.info),
        slot?.info.id,
      );
      if (best) slot = slots.get(best.id);
    }
    const plan = planAssistantCommand(text, slot?.info, key || undefined);
    if (plan.kind === "cancel" || plan.kind === "help") {
      setMessage(plan.reply);
      return;
    }
    if (plan.kind === "clarify") {
      setMessage(plan.reply);
      setClarify(plan.sections || null);
      setChooseField(!plan.sections && !!slot);
      return;
    }
    if (plan.kind === "save") {
      if (!slot || slot.get().disabled || !slot.get().submit) {
        setMessage(
          "Open an editable form first. I can then help you review it before saving.",
        );
        return;
      }
      setProposal(slot);
      setSaveRequest(true);
      setMessage(plan.reply);
      return;
    }
    const current = slots.get(plan.section);
    if (plan.kind === "fill" && current) {
      setTargetId(plan.section);
      propose(current, plan.command, plan.targetKey);
      return;
    }
    if (current && plan.command) {
      setTargetId(plan.section);
      propose(current, plan.command);
      return;
    }
    if (onNavigate(plan.section) === false) {
      setMessage("Choose a patient first, then ask me to open that section.");
      return;
    }
    setTargetId("");
    setFieldKey("");
    if (plan.command) {
      pending.current = { section: plan.section, command: plan.command };
      setMessage(
        "Opening " +
          (ipdSections.find((s) => s.key === plan.section)?.label ||
            plan.section) +
          " and loading its fields...",
      );
      pendingTimer.current = setTimeout(() => {
        if (pending.current) {
          pending.current = null;
          setMessage(
            "The fields did not finish loading. Return to the form, retry its connection and ask me again.",
          );
        }
      }, 12000);
    } else
      setMessage(
        "Opened " +
          (ipdSections.find((s) => s.key === plan.section)?.label ||
            plan.section) +
          ". Tell me what to fill.",
      );
  }
  useEffect(() => {
    const next = pending.current;
    if (!next) return;
    const slot = slots.get(next.section);
    if (slot && slot.info.fields.length && !slot.info.disabled) {
      pending.current = null;
      clearTimeout(pendingTimer.current);
      setTargetId(next.section);
      const result = parseAssistantFields(next.command, slot.info.fields);
      setProposal(slot);
      setValues(result.values);
      setIssues(result.issues);
      const count = Object.keys(result.values).length;
      setMessage(
        count
          ? "I prepared " +
              count +
              (count === 1 ? " field" : " fields") +
              ". Check the values below."
          : "I couldn't identify a clear value. Choose a field or tell me its name.",
      );
      setChooseField(!count);
    }
  }, [slots]);
  function checkedProposal() {
    assertSessionGeneration(generation.current);
    if (
      !proposal ||
      slots.get(proposal.info.id) !== proposal ||
      proposal.get().disabled
    )
      throw new Error("The form changed. Please tell me the values again.");
    return proposal.get();
  }
  function apply() {
    try {
      const count = Object.keys(values).length;
      checkedProposal().apply(values);
      cancelPending();
      clear();
      setFieldKey("");
      setCommand("");
      setMessage(
        "Filled " +
          count +
          (count === 1 ? " field" : " fields") +
          ". Review the form and tap Save when ready.",
      );
      setOpen(false);
    } catch (e) {
      setIssues([(e as Error).message]);
    }
  }
  async function save() {
    if (saving.current) return;
    saving.current = true;
    try {
      const form = checkedProposal();
      setBusy(true);
      speech.cancel();
      await form.submit?.();
      clear();
      setCommand("");
      setOpen(false);
      setMessage("Saved. Check the updated form and history.");
    } catch (e) {
      setIssues([(e as Error).message]);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function close() {
    if (saving.current) return;
    speech.cancel();
    cancelPending();
    clear();
    setOpen(false);
  }
  const suggestions =
    target?.id === "intake"
      ? [
          { title: "Help with intake", command: "help" },
          { title: "Open vitals", command: "open vitals" },
        ]
      : [
          { title: "Open vitals", command: "open vitals" },
          { title: "Open nursing care", command: "nursing care kholo" },
          { title: "What can you do?", command: "help" },
        ];
  if (!enabled)
    return (
      <Context.Provider value={{ register }}>{children}</Context.Provider>
    );
  return (
    <Context.Provider value={{ register }}>
      <View style={{ flex: 1 }}>
        {children}
        <View
          style={{
            position: "absolute",
            right: 16,
            bottom: Math.max(16, insets.bottom),
            zIndex: 50,
            maxWidth: 250,
          }}
        >
          <Button
            title="Open IPD assistant"
            icon="sparkles-outline"
            onPress={() => setOpen(true)}
          />
        </View>
        <TaskSheet title="IPD assistant" visible={open} onClose={close}>
          <Label>SmartBuddy assistant</Label>
          <Muted>{patientLabel}</Muted>
          <Muted>
            {target
              ? "Working on: " + target.title
              : "Tell me which IPD section you need."}
          </Muted>
          <View style={{ flexDirection: "row", gap: 8, marginVertical: 8 }}>
            <FilterChip
              title="English"
              selected={language === "en-IN"}
              onPress={() => {
                speech.cancel();
                setLanguage("en-IN");
              }}
            />
            <FilterChip
              title="Hindi"
              selected={language === "hi-IN"}
              onPress={() => {
                speech.cancel();
                setLanguage("hi-IN");
              }}
            />
          </View>
          {!speech.support.available ? (
            <Card>
              <Muted>{speech.support.message}</Muted>
            </Card>
          ) : null}
          <Button
            title={
              speech.active
                ? "Stop assistant microphone"
                : "Speak to IPD assistant"
            }
            icon={speech.active ? "stop-circle-outline" : "mic-outline"}
            disabled={busy || !speech.support.available}
            onPress={() => {
              if (speech.active) {
                speech.cancel();
                setMessage(
                  "Stopped listening. You can try again or type your request.",
                );
              } else {
                cancelPending();
                clear();
                setCommand("");
                setMessage("");
                speech.start({ language, onFinal: (text) => process(text) });
              }
            }}
          />
          {speech.active ? (
            <Muted>
              {speech.transcript || "Listening... tell me what you need."}
            </Muted>
          ) : null}
          <Field
            label="Your command"
            multiline
            value={command}
            editable={!busy && !speech.active}
            onChangeText={(value) => {
              cancelPending();
              clear();
              speech.resetFeedback();
              setCommand(value);
            }}
            placeholder="Patient ka BP 120/80 aur pulse 72 bhar do"
          />
          <Button
            title="Review command"
            secondary
            disabled={busy || speech.active || !command.trim()}
            onPress={() => process(command)}
          />
          {message ? (
            <Card>
              <Muted>{message}</Muted>
            </Card>
          ) : null}
          <ErrorNotice
            message={
              speech.error ||
              issues.join("\n") ||
              (proposal && !currentProposal
                ? "The form changed. Please tell me the values again."
                : "")
            }
          />
          {clarify?.map((id) => (
            <Button
              key={id}
              title={
                "Open " + (ipdSections.find((s) => s.key === id)?.label || id)
              }
              secondary
              onPress={() =>
                process(
                  "open " +
                    (ipdSections.find((s) => s.key === id)?.aliases[0] || id),
                  selected,
                  "",
                )
              }
            />
          ))}
          {chooseField && target ? (
            <View>
              <Muted>Which field did you mean?</Muted>
              {target.fields.slice(0, 12).map((f) => (
                <Button
                  key={f.key}
                  title={"Fill " + f.label}
                  secondary
                  disabled={busy || target.disabled}
                  onPress={() => {
                    setFieldKey(f.key);
                    process(command, selected, f.key);
                  }}
                />
              ))}
            </View>
          ) : null}
          {Object.keys(proposedValues).length ? (
            <Card>
              <Label>Review proposed values</Label>
              {Object.entries(proposedValues).map(([key, value]) => {
                const f = currentProposal?.info.fields.find(
                  (f) => f.key === key,
                );
                return (
                  <Text key={key}>
                    {f?.label || key}:{" "}
                    {f?.options?.find((o) => o.value === value)?.label || value}
                  </Text>
                );
              })}
              <Button
                title="Apply assistant values"
                disabled={busy || speech.active}
                onPress={apply}
              />
              <Muted>
                This fills the form. Nothing is saved until you confirm.
              </Muted>
            </Card>
          ) : null}
          {saveRequest && currentProposal ? (
            <Card>
              <Label>Save {proposal?.info.title}?</Label>
              {proposal?.info.fields.map((f) => {
                const v = proposal.info.values?.[f.key];
                return v ? (
                  <Text key={f.key}>
                    {f.label}:{" "}
                    {f.options?.find((o) => o.value === v)?.label || v}
                  </Text>
                ) : null;
              })}
              <Button
                title="Confirm form save"
                busy={busy}
                onPress={() => void save()}
              />
            </Card>
          ) : null}
          {!message && !command ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              {suggestions.map((s) => (
                <Button
                  key={s.title}
                  title={s.title}
                  secondary
                  onPress={() => process(s.command, selected, "")}
                />
              ))}
            </View>
          ) : null}
          <Button
            title={advanced ? "Hide field options" : "Choose a specific field"}
            secondary
            onPress={() => setAdvanced(!advanced)}
          />
          {advanced ? (
            <View>
              {targets.length > 1 ? (
                <TaskSelect
                  label="Current form"
                  value={target?.id || ""}
                  options={targets.map((t) => ({
                    value: t.id,
                    label: t.title,
                  }))}
                  onChange={(value) => {
                    speech.cancel();
                    cancelPending();
                    clear();
                    setFieldKey("");
                    setTargetId(value);
                  }}
                />
              ) : null}
              <TaskSelect
                label="Dictation target"
                value={fieldKey}
                options={[
                  { value: "", label: "Automatically understand my request" },
                  ...(target?.fields || []).map((f) => ({
                    value: f.key,
                    label: f.label,
                  })),
                ]}
                onChange={(value) => {
                  speech.cancel();
                  cancelPending();
                  clear();
                  setFieldKey(value);
                }}
              />
            </View>
          ) : null}
          <Button
            title="Return to form"
            secondary
            disabled={busy}
            onPress={close}
          />
        </TaskSheet>
      </View>
    </Context.Provider>
  );
}

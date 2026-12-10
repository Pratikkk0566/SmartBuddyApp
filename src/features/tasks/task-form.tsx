import React, { useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  Card,
  ErrorNotice,
  Field,
  Loading,
  Screen,
  swal,
} from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import { fetchTaskLookups, findTask, saveTask } from "../../services/tasks";
import {
  getSessionGeneration,
  assertSessionGeneration,
} from "../../core/client";
import { taskDraft, repeatOptions, type Task, type TaskDraft } from "./model";
import { TaskDateTime, TaskSelect } from "./controls";
import { CategoryManager } from "./category-manager";
import { useDictation } from "../voice/use-dictation";
import { colors as c, elevation, fonts, radius } from "../../theme";

export function EditTaskRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => findTask(Number(id)), [id]);
  const resource = useResource(load);

  if (resource.loading) return <Loading />;
  if (!resource.data)
    return (
      <Screen>
        <ErrorNotice message={resource.error} />
        <Pressable
          onPress={resource.reload}
          style={s.retryBtn}
          accessibilityRole="button"
        >
          <Text style={s.retryBtnText}>Retry Task</Text>
        </Pressable>
      </Screen>
    );

  return <TaskForm key={resource.data.id} existing={resource.data} />;
}

function getPriorityStyle(priority: string) {
  const p = (priority || "").toUpperCase();
  if (p === "HIGH") {
    return {
      bg: "#FEE2E2",
      text: "#DC2626",
      border: "#FECACA",
      icon: "alert-circle" as const,
    };
  }
  if (p === "LOW") {
    return {
      bg: "#CCFBF1",
      text: "#0F766E",
      border: "#99F6E4",
      icon: "arrow-down-circle" as const,
    };
  }
  return {
    bg: "#FEF3C7",
    text: "#D97706",
    border: "#FDE68A",
    icon: "remove-circle" as const,
  };
}

export function TaskForm({ existing }: { existing?: Task }) {
  const [draft, setDraft] = useState(() => taskDraft(existing));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pending = useRef(false);
  const generation = useRef(getSessionGeneration());
  const active = useRef(true);

  const speech = useDictation(busy);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      return () => {
        active.current = false;
      };
    }, []),
  );

  const lookups = useResource(fetchTaskLookups);

  const update = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  async function submit() {
    if (pending.current) return;
    if (!draft.title.trim()) {
      setError("Please enter a task title.");
      swal.warning("Task Title Required", "Please enter a title for this task.");
      return;
    }
    if (!draft.categoryId) {
      setError("Please select a task category.");
      swal.warning("Category Required", "Please select a category for this task.");
      return;
    }
    if (!draft.dueDate.trim()) {
      setError("Please specify a due date.");
      swal.warning("Due Date Required", "Please specify a due date.");
      return;
    }

    swal.confirm({
      title: existing ? "Update Task?" : "Create Task?",
      text: existing
        ? `Save changes to "${draft.title.trim()}"?`
        : `Create new task "${draft.title.trim()}"?`,
      confirmButtonText: existing ? "Yes, Update" : "Yes, Create",
      cancelButtonText: "Cancel",
      onConfirm: async () => {
        pending.current = true;
        setBusy(true);
        setError("");
        try {
          assertSessionGeneration(generation.current);
          await saveTask(draft, existing);
          assertSessionGeneration(generation.current);
          if (!active.current) return;
          swal.success(
            "Success",
            existing ? "Task updated successfully." : "Task created successfully.",
            () => {
              if (existing) router.back();
              else router.replace("/(tabs)/tasks");
            },
          );
        } catch (e) {
          const msg = e instanceof Error ? e.message : "Could not save task.";
          if (active.current) {
            setError(msg);
            swal.error("Task Save Failed", msg);
          }
        } finally {
          pending.current = false;
          if (active.current) setBusy(false);
        }
      },
    });
  }

  const categories = (lookups.data?.categories || []).filter(
    (item) => item.active || item.id === existing?.categoryId,
  );
  const categoryOptions = categories.map((item) => ({
    value: String(item.id),
    label: item.name,
  }));
  if (
    existing?.categoryId &&
    !categoryOptions.some((item) => item.value === String(existing.categoryId))
  ) {
    categoryOptions.push({
      value: String(existing.categoryId),
      label: existing.categoryName + " (current)",
    });
  }

  const subOptions = (lookups.data?.subCategories || [])
    .filter((sub) => sub.categoryId === draft.categoryId)
    .map((sub) => ({ value: String(sub.id), label: sub.name }));
  if (
    existing?.subCategoryId &&
    draft.categoryId === existing.categoryId &&
    !subOptions.some((item) => item.value === String(existing.subCategoryId))
  ) {
    subOptions.push({
      value: String(existing.subCategoryId),
      label: (existing.subCategoryName || "Subcategory") + " (current)",
    });
  }

  const users = lookups.data?.users || [];
  const assignees: { value: string; label: string; detail?: string }[] = [
    { value: "", label: "Unassigned" },
    ...users.map((u) => ({ value: u.name, label: u.name, detail: u.userId })),
  ];
  if (draft.assignedTo && !assignees.some((u) => u.value === draft.assignedTo)) {
    assignees.push({ value: draft.assignedTo, label: draft.assignedTo });
  }

  const selectedUserObj = assignees.find((a) => a.value === draft.assignedTo && a.value !== "");

  return (
    <Screen topInset contentStyle={{ maxWidth: 680, paddingBottom: 40 }}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Top Header Row with Back Button */}
      <View style={s.topHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(tabs)/tasks")
          }
          style={s.backBtn}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={22} color={c.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>
            {existing ? "Edit Task" : "Create New Task"}
          </Text>
        </View>
      </View>

      {/* Lookup Error / Loading notice */}
      <ErrorNotice
        message={lookups.error || lookups.data?.errors.join("\n") || ""}
      />
      {lookups.loading ? <Loading /> : null}

      {/* Section 1: Task Details */}
      <Card>
        <View style={s.sectionHeader}>
          <View style={[s.sectionIconBox, { backgroundColor: c.soft }]}>
            <Ionicons name="document-text-outline" size={18} color={c.primary} />
          </View>
          <View>
            <Text style={s.sectionTitle}>Task Details</Text>
            <Text style={s.sectionSubtitle}>Title, description and categorization</Text>
          </View>
        </View>

        <Field
          label="Task title"
          required
          placeholder="What needs to get done?"
          value={draft.title}
          editable={!busy}
          onChangeText={(value) => update("title", value)}
        />

        {/* Description Label with Voice Dictation Pill */}
        <View style={{ marginBottom: 14 }}>
          <View style={s.labelWithActionRow}>
            <Text style={s.fieldLabel}>Task description</Text>
            {/* <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                speech.active ? "Stop dictation" : "Dictate description"
              }
              onPress={() =>
                speech.active
                  ? speech.cancel()
                  : speech.start({
                      onFinal: (val) =>
                        update(
                          "description",
                          draft.description ? draft.description + " " + val : val,
                        ),
                    })
              }
              style={[s.dictatePill, speech.active && s.dictatePillActive]}
            >
              <Ionicons
                name={speech.active ? "stop-circle" : "mic"}
                size={13}
                color={speech.active ? "#DC2626" : c.primary}
              />
              <Text
                style={[
                  s.dictatePillText,
                  speech.active && { color: "#DC2626" },
                ]}
              >
                {speech.active ? "Listening..." : "Dictate"}
              </Text>
            </Pressable> */}
          </View>
          <Field
            multiline
            placeholder="Add detailed instructions or context..."
            value={draft.description}
            editable={!busy}
            onChangeText={(value) => update("description", value)}
          />
          <ErrorNotice message={speech.error} />
        </View>

        {/* Category Header with Manage Link */}
        <View style={s.labelWithActionRow}>
          <Text style={s.fieldLabel}>
            Task category <Text style={{ color: c.error }}>*</Text>
          </Text>
          <CategoryManager
            categories={lookups.data?.categories || []}
            subCategories={lookups.data?.subCategories || []}
            onSaved={lookups.reload}
            renderTrigger={(open) => (
              <Pressable
                onPress={open}
                style={s.manageCatLink}
                accessibilityRole="button"
                accessibilityLabel="Manage task categories"
              >
                <Ionicons name="albums-outline" size={13} color={c.accent} />
                <Text style={s.manageCatLinkText}>Manage Categories</Text>
              </Pressable>
            )}
          />
        </View>

        <TaskSelect
          label=""
          value={String(draft.categoryId)}
          options={categoryOptions}
          disabled={busy}
          onChange={(value) =>
            setDraft((current) => ({
              ...current,
              categoryId: Number(value),
              subCategoryId: 0,
            }))
          }
        />

        <TaskSelect
          label="Task subcategory"
          value={String(draft.subCategoryId)}
          options={[{ value: "0", label: "No subcategory" }, ...subOptions]}
          disabled={busy || !draft.categoryId}
          onChange={(value) => update("subCategoryId", Number(value))}
        />
      </Card>

      {/* Section 2: Schedule & Priority */}
      <Card>
        <View style={s.sectionHeader}>
          <View style={[s.sectionIconBox, { backgroundColor: "#FEF3C7" }]}>
            <Ionicons name="time-outline" size={18} color="#D97706" />
          </View>
          <View>
            <Text style={s.sectionTitle}>Schedule & Priority</Text>
            <Text style={s.sectionSubtitle}>Due date, alerts and recurrence</Text>
          </View>
        </View>

        {/* Interactive Priority Selector (High / Medium / Low) */}
        <View style={{ marginBottom: 14 }}>
          <Text style={s.fieldLabel}>
            Priority <Text style={{ color: c.error }}>*</Text>
          </Text>
          <View style={s.priorityRow}>
            {(["HIGH", "MEDIUM", "LOW"] as const).map((p) => {
              const isSelected = draft.priority === p;
              const pStyle = getPriorityStyle(p);
              return (
                <Pressable
                  key={p}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${p} priority`}
                  onPress={() => !busy && update("priority", p)}
                  style={[
                    s.priorityPill,
                    {
                      backgroundColor: isSelected ? pStyle.bg : c.white,
                      borderColor: isSelected ? pStyle.border : c.line,
                    },
                  ]}
                >
                  <Ionicons
                    name={pStyle.icon}
                    size={14}
                    color={isSelected ? pStyle.text : c.muted}
                  />
                  <Text
                    style={[
                      s.priorityPillText,
                      { color: isSelected ? pStyle.text : c.muted },
                      isSelected && { fontFamily: fonts.bold },
                    ]}
                  >
                    {p[0] + p.slice(1).toLowerCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <TaskDateTime
          label="Due Date & Time"
          value={draft.dueDate}
          disabled={busy}
          onChange={(value) => update("dueDate", value)}
        />
        <Text style={s.helperNote}>Dates and times follow local device time.</Text>

        <TaskDateTime
          label="Reminder Alert Date & Time (Optional)"
          value={draft.reminderDatetime}
          disabled={busy}
          optional
          onChange={(value) => update("reminderDatetime", value)}
        />

        <TaskSelect
          label="Repeat Frequency"
          value={draft.repeatType}
          options={repeatOptions.map((value) => ({
            value,
            label:
              value === "NEVER"
                ? "Never"
                : value
                  .toLowerCase()
                  .replace(/_/g, " ")
                  .replace(/^./, (char) => char.toUpperCase()),
          }))}
          disabled={busy}
          onChange={(value) =>
            update("repeatType", value as TaskDraft["repeatType"])
          }
        />

        {draft.repeatType === "CUSTOM" ? (
          <Field
            label="Repeat every (days)"
            value={draft.repeatInterval}
            editable={!busy}
            keyboardType="number-pad"
            onChangeText={(value) => update("repeatInterval", value)}
          />
        ) : null}

        {draft.repeatType !== "NEVER" || !!draft.repeatEndDate ? (
          <TaskDateTime
            label="Repeat End Date & Time (Optional)"
            value={draft.repeatEndDate}
            disabled={busy}
            optional
            onChange={(value) => update("repeatEndDate", value)}
          />
        ) : null}
      </Card>

      {/* Section 3: Assignment */}
      <Card>
        <View style={s.sectionHeader}>
          <View style={[s.sectionIconBox, { backgroundColor: c.tealSoft }]}>
            <Ionicons name="people-outline" size={18} color={c.accent} />
          </View>
          <View>
            <Text style={s.sectionTitle}>Task Assignment</Text>
            <Text style={s.sectionSubtitle}>Assign to team member or self</Text>
          </View>
        </View>

        <TaskSelect
          label="Assign to"
          value={draft.assignedTo}
          options={assignees}
          disabled={busy}
          onChange={(value) => update("assignedTo", value)}
        />

        {selectedUserObj ? (
          <View style={s.assignedUserPreview}>
            <View style={s.avatarCircle}>
              <Text style={s.avatarInitial}>
                {(selectedUserObj.label || "?")[0].toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.assignedUserName}>{selectedUserObj.label}</Text>
              {selectedUserObj.detail ? (
                <Text style={s.assignedUserDetail}>ID: {selectedUserObj.detail}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {draft.assignedBy ? (
          <Text style={s.helperNote}>Assigned by: {draft.assignedBy}</Text>
        ) : null}
      </Card>

      {/* Error message notice */}
      <ErrorNotice message={error} />

      {/* SINGLE PRIMARY SUBMIT BUTTON ONLY */}
      <View style={s.bottomBtnWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={existing ? "Save changes" : "Create task"}
          disabled={busy}
          onPress={() => void submit()}
          style={[s.primarySubmitBtn, busy && { opacity: 0.75 }]}
        >
          {busy ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="sync" size={18} color="white" />
              <Text style={s.primarySubmitBtnText}>Saving Task...</Text>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="checkmark-circle" size={19} color="white" />
              <Text style={s.primarySubmitBtnText}>
                {existing ? "Save Changes" : "Create Task"}
              </Text>
            </View>
          )}
        </Pressable>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  topHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 20,
    marginTop: 4,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    ...elevation,
  },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: c.accent,
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: c.ink,
    lineHeight: 28,
  },
  headerSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.muted,
    marginTop: 2,
    lineHeight: 18,
  },

  // Section Headers inside cards
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  sectionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: c.ink,
  },
  sectionSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },

  fieldLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
  },
  labelWithActionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  dictatePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.soft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  dictatePillActive: {
    backgroundColor: "#FEE2E2",
  },
  dictatePillText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.primary,
  },
  manageCatLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: c.tealSoft,
    borderRadius: 8,
  },
  manageCatLinkText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.accent,
  },

  // Priority Segment
  priorityRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  priorityPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  priorityPillText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },

  helperNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
    marginTop: -6,
    marginBottom: 12,
  },

  // Assigned user preview
  assignedUserPreview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F8FAFC",
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginTop: -4,
    marginBottom: 12,
  },
  avatarCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: "white",
  },
  assignedUserName: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  assignedUserDetail: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
  },

  // Bottom Single Button
  bottomBtnWrap: {
    marginTop: 14,
  },
  primarySubmitBtn: {
    backgroundColor: c.primary,
    paddingVertical: 14,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
    ...elevation,
  },
  primarySubmitBtnText: {
    fontFamily: fonts.semibold,
    color: "white",
    fontSize: 15,
  },

  retryBtn: {
    backgroundColor: c.soft,
    padding: 12,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 10,
  },
  retryBtnText: {
    fontFamily: fonts.medium,
    color: c.primary,
  },
});

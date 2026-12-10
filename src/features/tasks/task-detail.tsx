import React, { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import {
  Card,
  Empty,
  ErrorNotice,
  Loading,
  Screen,
  swal,
} from "../../components/ui";
import { useResource } from "../../hooks/useResource";
import {
  addTaskComment,
  fetchTaskHistory,
  findTask,
  setTaskCompleted,
  type CommentLocation,
} from "../../services/tasks";
import { localDate, record, text } from "../../core/contracts";
import {
  getSessionGeneration,
  assertSessionGeneration,
} from "../../core/client";
import { commentAllowed } from "./model";
import { CalendarGrid, TaskSheet } from "./controls";
import { currentTaskLocation } from "./media";
import { useDictation } from "../voice/use-dictation";
import { colors as c, elevation, fonts, radius } from "../../theme";

function pretty(value: string | undefined | null) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function formatDisplayDate(isoDate: string): string {
  try {
    const parts = isoDate.split("-");
    if (parts.length === 3) {
      const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return dt.toLocaleDateString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    }
  } catch {}
  return isoDate;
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

function getStatusStyle(status: string) {
  const s = (status || "").toUpperCase();
  if (s === "COMPLETED") {
    return { bg: "#DCFCE7", text: "#166534", border: "#BBF7D0" };
  }
  if (s === "TODAY") {
    return { bg: "#EDF0FF", text: c.primary, border: "#C7D2FE" };
  }
  return { bg: "#F1F5F9", text: "#475569", border: "#E2E8F0" };
}

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const taskId = Number(id);

  const loader = useCallback(() => findTask(taskId), [taskId]);
  const resource = useResource(loader);
  const { reload } = resource;

  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void reload();
    }, [reload]),
  );

  const [comment, setComment] = useState("");
  const [locationName, setLocationName] = useState("");
  const [location, setLocation] = useState<CommentLocation | undefined>();
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const pending = useRef(false);
  const generation = useRef(getSessionGeneration());

  const [date, setDate] = useState(localDate());
  const [appliedDate, setAppliedDate] = useState(localDate());
  const [calendar, setCalendar] = useState(false);

  const speech = useDictation(busy || locating);

  const historyLoader = useCallback(
    () => fetchTaskHistory(taskId, appliedDate),
    [taskId, appliedDate],
  );
  const history = useResource(historyLoader);

  async function complete() {
    if (pending.current || !resource.data) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      assertSessionGeneration(generation.current);
      await setTaskCompleted(
        resource.data,
        resource.data.status !== "COMPLETED",
      );
      const successMsg =
        resource.data.status === "COMPLETED"
          ? "Task reopened."
          : "Task completed successfully.";
      setMessage(successMsg);
      swal.success("Task Updated", successMsg);
      await Promise.all([resource.reload(), history.reload()]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not update task.";
      setError(msg);
      swal.error("Update Failed", msg);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function handleToggleStatus() {
    if (!resource.data) return;
    const isCompleted = resource.data.status === "COMPLETED";
    swal.confirm({
      title: isCompleted ? "Reopen Task?" : "Complete Task?",
      text: isCompleted
        ? `Are you sure you want to mark task "${resource.data.title || "Task"}" as active/reopened?`
        : `Are you sure you want to mark task "${resource.data.title || "Task"}" as completed?`,
      confirmButtonText: isCompleted ? "Yes, Reopen" : "Yes, Complete",
      cancelButtonText: "Cancel",
      onConfirm: () => void complete(),
    });
  }

  async function post() {
    if (pending.current || locating || !resource.data) return;
    if (!comment.trim()) {
      setError("Please write a comment before posting.");
      swal.warning("Empty Comment", "Please write a comment before posting.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      assertSessionGeneration(generation.current);
      await addTaskComment(
        resource.data,
        comment,
        locationName.trim() ? { ...location, locationName } : location,
      );
      setComment("");
      setLocationName("");
      setLocation(undefined);
      setMessage("Comment posted.");
      swal.success("Comment Posted", "Your comment has been added to the task.");
      await Promise.all([resource.reload(), history.reload()]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not add comment.";
      setError(msg);
      swal.error("Failed to Post Comment", msg);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function locate() {
    if (pending.current || locating) return;
    setLocating(true);
    setError("");
    try {
      const result = await currentTaskLocation();
      assertSessionGeneration(generation.current);
      setLocation(result);
      setLocationName(result.locationName);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not get GPS location.");
    } finally {
      setLocating(false);
    }
  }

  if (resource.loading && !resource.data) return <Loading />;
  const task = resource.data;
  if (!task)
    return (
      <Screen>
        <ErrorNotice message={resource.error} />
        <Pressable
          accessibilityRole="button"
          onPress={resource.reload}
          style={s.retryBtn}
        >
          <Text style={s.retryBtnText}>Retry Task</Text>
        </Pressable>
      </Screen>
    );

  const priorityStyle = getPriorityStyle(task.priority);
  const statusStyle = getStatusStyle(task.status);

  return (
    <Screen topInset contentStyle={{ maxWidth: 680, paddingBottom: 40 }}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* Top Header Row with Back Button */}
      <View style={s.topHeader}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to tasks"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(tabs)/tasks")
          }
          style={s.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={c.ink} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>TASK DETAILS</Text>
          <Text style={s.headerTitle}>{task.title}</Text>
          <View style={s.categoryChip}>
            <Ionicons name="pricetag-outline" size={13} color={c.accent} />
            <Text style={s.categoryChipText}>
              {task.categoryName}
              {task.subCategoryName ? ` • ${task.subCategoryName}` : ""}
            </Text>
          </View>
        </View>
      </View>

      {/* Notifications / Alerts */}
      <ErrorNotice message={resource.error || error} />
      {message ? (
        <View style={s.successCard}>
          <Ionicons name="checkmark-circle" size={18} color="#15803D" />
          <Text style={s.successCardText}>{message}</Text>
        </View>
      ) : null}

      {/* Card 1: Task Overview & Metadata */}
      <Card>
        {/* Badges Header */}
        <View style={s.badgeHeaderRow}>
          <View style={s.badgeWrap}>
            {/* Status */}
            <View
              style={[
                s.badgePill,
                {
                  backgroundColor: statusStyle.bg,
                  borderColor: statusStyle.border,
                },
              ]}
            >
              <Text style={[s.badgePillText, { color: statusStyle.text }]}>
                {task.status}
              </Text>
            </View>

            {/* Priority */}
            <View
              style={[
                s.badgePill,
                {
                  backgroundColor: priorityStyle.bg,
                  borderColor: priorityStyle.border,
                },
              ]}
            >
              <Ionicons
                name={priorityStyle.icon}
                size={12}
                color={priorityStyle.text}
              />
              <Text
                style={[
                  s.badgePillText,
                  { color: priorityStyle.text, textTransform: "capitalize" },
                ]}
              >
                {task.priority.toLowerCase()}
              </Text>
            </View>

            {/* Repeat */}
            {task.repeatType && task.repeatType !== "NEVER" ? (
              <View
                style={[
                  s.badgePill,
                  { backgroundColor: "#F1F5F9", borderColor: "#E2E8F0" },
                ]}
              >
                <Ionicons name="repeat" size={12} color={c.muted} />
                <Text style={[s.badgePillText, { color: c.muted }]}>
                  {task.repeatType.replace(/_/g, " ")}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Task Description */}
        <View style={s.descriptionBox}>
          <Text style={s.descriptionLabel}>DESCRIPTION</Text>
          <Text style={s.descriptionText}>
            {task.description || "No description provided for this task."}
          </Text>
        </View>

        {/* Metadata Details Grid */}
        <View style={s.detailsGrid}>
          {/* Due Date */}
          <View style={s.detailRow}>
            <View style={[s.detailIconBox, { backgroundColor: c.soft }]}>
              <Ionicons name="calendar-outline" size={16} color={c.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.detailLabel}>Due Date & Time</Text>
              <Text style={s.detailValue}>{pretty(task.dueDate)}</Text>
            </View>
          </View>

          {/* Reminder */}
          {task.reminderDatetime ? (
            <View style={s.detailRow}>
              <View style={[s.detailIconBox, { backgroundColor: "#FEF3C7" }]}>
                <Ionicons name="notifications-outline" size={16} color="#D97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.detailLabel}>Reminder Alert</Text>
                <Text style={s.detailValue}>{pretty(task.reminderDatetime)}</Text>
              </View>
            </View>
          ) : null}

          {/* Repeat */}
          {task.repeatType !== "NEVER" ? (
            <View style={s.detailRow}>
              <View style={[s.detailIconBox, { backgroundColor: "#F1F5F9" }]}>
                <Ionicons name="repeat-outline" size={16} color={c.muted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.detailLabel}>Recurrence</Text>
                <Text style={s.detailValue}>
                  {task.repeatType === "CUSTOM"
                    ? `Every ${task.repeatInterval} days`
                    : task.repeatType.replace(/_/g, " ")}
                  {task.repeatEndDate ? ` (until ${pretty(task.repeatEndDate)})` : ""}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Assignee */}
          <View style={s.detailRow}>
            <View style={[s.detailIconBox, { backgroundColor: c.tealSoft }]}>
              <Ionicons name="person-outline" size={16} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.detailLabel}>Assigned To</Text>
              <Text style={s.detailValue}>
                {task.assignedTo || "Unassigned"}
                {task.roleGroupName ? ` (${task.roleGroupName})` : ""}
              </Text>
            </View>
          </View>

          {/* Assigned By */}
          {task.assignedBy ? (
            <View style={s.detailRow}>
              <View style={[s.detailIconBox, { backgroundColor: "#F8FAFC" }]}>
                <Ionicons name="person-circle-outline" size={16} color={c.muted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.detailLabel}>Assigned By</Text>
                <Text style={s.detailValue}>{task.assignedBy}</Text>
              </View>
            </View>
          ) : null}
        </View>

        {/* Action Buttons Row */}
        <View style={s.mainActionRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit task"
            disabled={busy || locating}
            onPress={() =>
              router.push({
                pathname: "/task/edit",
                params: { id: String(task.id) },
              })
            }
            style={s.editTaskBtn}
          >
            <Ionicons name="create-outline" size={17} color={c.primary} />
            <Text style={s.editTaskBtnText}>Edit Task</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              task.status === "COMPLETED" ? "Reopen task" : "Mark completed"
            }
            disabled={busy || locating}
            onPress={handleToggleStatus}
            style={[
              s.toggleStatusBtn,
              task.status === "COMPLETED" ? s.reopenStatusBtn : s.completeStatusBtn,
              busy && { opacity: 0.75 },
            ]}
          >
            {busy ? (
              <ActivityIndicator
                size="small"
                color={task.status === "COMPLETED" ? c.primary : "white"}
              />
            ) : (
              <Ionicons
                name={
                  task.status === "COMPLETED"
                    ? "refresh-outline"
                    : "checkmark-circle"
                }
                size={17}
                color={task.status === "COMPLETED" ? c.primary : "white"}
              />
            )}
            <Text
              style={[
                s.toggleStatusBtnText,
                {
                  color: task.status === "COMPLETED" ? c.primary : "white",
                },
              ]}
            >
              {task.status === "COMPLETED" ? "Reopen Task" : "Mark Done"}
            </Text>
          </Pressable>
        </View>
      </Card>

      {/* Card 2: Comments & Team Notes */}
      <Card>
        <View style={s.sectionHeader}>
          <View style={[s.sectionIconBox, { backgroundColor: c.soft }]}>
            <Ionicons name="chatbubbles-outline" size={18} color={c.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>Comments & Updates</Text>
            <Text style={s.sectionSubtitle}>
              {task.comments.length} {task.comments.length === 1 ? "comment" : "comments"} recorded
            </Text>
          </View>
        </View>

        {/* Existing Comments List */}
        {task.comments.length ? (
          <View style={s.commentsContainer}>
            {task.comments.map((row, i) => {
              const author =
                text(row, "createdBy", "userName", "username", "name") || "Team Member";
              const commentDate = text(row, "createdAt", "createdDate", "date");
              const commentLoc = text(row, "locationName", "location");

              return (
                <View
                  key={text(row, "id") || String(i)}
                  style={s.commentBubble}
                >
                  <View style={s.commentHeaderRow}>
                    <View style={s.commentAvatar}>
                      <Text style={s.commentAvatarText}>
                        {author[0].toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.commentAuthor}>{author}</Text>
                      {commentDate ? (
                        <Text style={s.commentTime}>{pretty(commentDate)}</Text>
                      ) : null}
                    </View>
                  </View>

                  <Text style={s.commentText}>{text(row, "text", "comment")}</Text>

                  {commentLoc ? (
                    <View style={s.commentLocChip}>
                      <Ionicons name="location-outline" size={12} color={c.accent} />
                      <Text style={s.commentLocText}>{commentLoc}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={s.emptyCommentsNote}>No comments or notes posted yet.</Text>
        )}

        {/* Comment Composer */}
        {commentAllowed(task) ? (
          <View style={s.composerBox}>
            <Text style={s.composerTitle}>Add an Update</Text>

            <TextInput
              multiline
              placeholder="Type comment or task progress update..."
              placeholderTextColor={c.muted}
              value={comment}
              editable={!busy && !locating}
              onChangeText={setComment}
              style={s.composerInput}
            />

            {/* Attached Location indicator if any */}
            {location || locationName ? (
              <View style={s.attachedLocBar}>
                <Ionicons name="location" size={14} color={c.accent} />
                <Text numberOfLines={1} style={s.attachedLocText}>
                  {locationName || location?.locationName || "GPS Location"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Remove location"
                  onPress={() => {
                    setLocation(undefined);
                    setLocationName("");
                  }}
                  hitSlop={6}
                >
                  <Ionicons name="close-circle" size={16} color={c.muted} />
                </Pressable>
              </View>
            ) : null}

            {/* Composer Toolbar */}
            <View style={s.composerToolbar}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {/* Voice Dictate Button */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={speech.active ? "Stop dictation" : "Voice dictate"}
                  onPress={() =>
                    speech.active
                      ? speech.cancel()
                      : speech.start({
                          onFinal: (val) =>
                            setComment((prev) => (prev ? prev + " " + val : val)),
                        })
                  }
                  style={[s.toolbarPill, speech.active && s.toolbarPillActive]}
                >
                  <Ionicons
                    name={speech.active ? "stop-circle" : "mic"}
                    size={14}
                    color={speech.active ? "#DC2626" : c.primary}
                  />
                  <Text
                    style={[
                      s.toolbarPillText,
                      speech.active && { color: "#DC2626" },
                    ]}
                  >
                    {speech.active ? "Listening..." : "Dictate"}
                  </Text>
                </Pressable>

                {/* Attach GPS Location Button */}
                {!location && !locationName ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Attach current GPS location"
                    disabled={locating || busy}
                    onPress={() => void locate()}
                    style={s.toolbarPill}
                  >
                    {locating ? (
                      <ActivityIndicator size="small" color={c.accent} />
                    ) : (
                      <Ionicons name="location-outline" size={14} color={c.accent} />
                    )}
                    <Text style={[s.toolbarPillText, { color: c.accent }]}>
                      {locating ? "Locating..." : "Location"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              {/* Post Comment Button */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Post comment"
                disabled={busy || locating || !comment.trim()}
                onPress={() => void post()}
                style={[
                  s.postCommentBtn,
                  (!comment.trim() || busy) && { opacity: 0.5 },
                ]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color="white" />
                ) : (
                  <>
                    <Ionicons name="send" size={13} color="white" />
                    <Text style={s.postCommentBtnText}>Post</Text>
                  </>
                )}
              </Pressable>
            </View>
            <ErrorNotice message={speech.error} />
          </View>
        ) : (
          <View style={s.commentBlockedNote}>
            <Ionicons name="information-circle-outline" size={16} color={c.muted} />
            <Text style={s.commentBlockedText}>
              {task.status === "COMPLETED"
                ? "This task is completed. Reopen to post updates."
                : "Comments can be posted on the active scheduled task."}
            </Text>
          </View>
        )}
      </Card>

      {/* Card 3: Task History & Occurrences */}
      <Card>
        <View style={s.sectionHeader}>
          <View style={[s.sectionIconBox, { backgroundColor: c.tealSoft }]}>
            <Ionicons name="time-outline" size={18} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>Task History & Occurrences</Text>
            <Text style={s.sectionSubtitle}>
              Check recorded logs for recurring occurrences
            </Text>
          </View>
        </View>

        {/* History Date Filter Bar */}
        <View style={s.historyFilterBar}>
          <View style={{ flex: 1 }}>
            <Text style={s.historyDatePre}>SELECTED DATE</Text>
            <Text style={s.historyDateMain}>{formatDisplayDate(date)}</Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pick history date"
              onPress={() => setCalendar(true)}
              style={s.pickDateBtn}
            >
              <Ionicons name="calendar-outline" size={15} color={c.primary} />
              <Text style={s.pickDateBtnText}>Change</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Reload history"
              onPress={() => {
                if (date === appliedDate) void history.reload();
                else setAppliedDate(date);
              }}
              style={s.reloadHistoryBtn}
            >
              <Ionicons name="refresh-outline" size={16} color={c.primary} />
            </Pressable>
          </View>
        </View>

        <ErrorNotice message={history.error} />

        {/* History Rows */}
        {history.loading ? (
          <Loading />
        ) : history.data?.length ? (
          <View style={s.historyList}>
            {history.data.map((row, i) => (
              <View key={i} style={s.historyItemCard}>
                <View style={s.historyItemHeader}>
                  <View style={s.historyDot} />
                  <Text style={s.historyItemTitle}>
                    {text(row, "taskName", "title") || task.title}
                  </Text>
                  <View style={s.historyStatusPill}>
                    <Text style={s.historyStatusPillText}>
                      {text(row, "status") || "History"}
                    </Text>
                  </View>
                </View>

                <Text style={s.historyItemDate}>
                  Occurrence: {text(row, "dueDate", "createdDate", "date") || date}
                </Text>

                {text(row, "comment", "discription", "description") ? (
                  <Text style={s.historyItemDesc}>
                    {text(row, "comment", "discription", "description")}
                  </Text>
                ) : null}

                {Array.isArray(row.comments) && row.comments.length ? (
                  <View style={s.historySubComments}>
                    {row.comments.map((item, j) => (
                      <Text key={j} style={s.historySubCommentText}>
                        • {text(record(item), "comment", "text")}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ) : !history.error ? (
          <Empty
            title="No history for this date"
            description="Select another date to view recorded occurrences."
            icon="calendar-outline"
          />
        ) : null}
      </Card>

      {/* Date Sheet Modal */}
      <TaskSheet
        title="Select History Date"
        visible={calendar}
        onClose={() => setCalendar(false)}
      >
        <CalendarGrid
          value={date}
          onChange={(next) => {
            setDate(next);
            setAppliedDate(next);
            setCalendar(false);
          }}
        />
      </TaskSheet>
    </Screen>
  );
}

const s = StyleSheet.create({
  // Top Header
  topHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 18,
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
    marginBottom: 6,
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: c.white,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: c.line,
  },
  categoryChipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.muted,
  },

  // Alerts
  successCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#DCFCE7",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    marginBottom: 14,
  },
  successCardText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: "#15803D",
  },

  // Badges
  badgeHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  badgeWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    flex: 1,
  },
  badgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  badgePillText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },

  // Description Box
  descriptionBox: {
    backgroundColor: "#F8FAFC",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 16,
  },
  descriptionLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: c.muted,
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  descriptionText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: c.ink,
    lineHeight: 20,
  },

  // Details Grid
  detailsGrid: {
    gap: 12,
    paddingVertical: 4,
    borderTopWidth: 1,
    borderTopColor: c.line,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  detailIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  detailLabel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
  },
  detailValue: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
    marginTop: 1,
  },

  // Main Actions
  mainActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  editTaskBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.control,
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.soft,
  },
  editTaskBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.primary,
  },
  toggleStatusBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.control,
  },
  completeStatusBtn: {
    backgroundColor: "#10B981",
  },
  reopenStatusBtn: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  toggleStatusBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
  },

  // Section Headers
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
    paddingBottom: 10,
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

  // Comments
  commentsContainer: {
    gap: 10,
    marginBottom: 16,
  },
  commentBubble: {
    backgroundColor: "#F8FAFC",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  commentHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  commentAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  commentAvatarText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: "white",
  },
  commentAuthor: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.ink,
  },
  commentTime: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: c.muted,
  },
  commentText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: "#334155",
    lineHeight: 18,
  },
  commentLocChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6,
  },
  commentLocText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.accent,
  },
  emptyCommentsNote: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.muted,
    marginBottom: 16,
    fontStyle: "italic",
  },

  // Composer
  composerBox: {
    backgroundColor: c.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.line,
    padding: 12,
    ...elevation,
  },
  composerTitle: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.ink,
    marginBottom: 8,
  },
  composerInput: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.ink,
    minHeight: 56,
    textAlignVertical: "top",
    padding: 8,
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    marginBottom: 8,
  },
  attachedLocBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.tealSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 8,
  },
  attachedLocText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.accent,
  },
  composerToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  toolbarPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: c.soft,
  },
  toolbarPillActive: {
    backgroundColor: "#FEE2E2",
  },
  toolbarPillText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.primary,
  },
  postCommentBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: c.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  postCommentBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: "white",
  },
  commentBlockedNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F8FAFC",
    padding: 10,
    borderRadius: 10,
  },
  commentBlockedText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },

  // History Occurrences
  historyFilterBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: c.soft,
    padding: 10,
    borderRadius: 12,
    marginBottom: 12,
  },
  historyDatePre: {
    fontFamily: fonts.bold,
    fontSize: 9,
    color: c.primary,
    letterSpacing: 0.5,
  },
  historyDateMain: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  pickDateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.white,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.line,
  },
  pickDateBtnText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.primary,
  },
  reloadHistoryBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: c.white,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: c.line,
  },
  historyList: {
    gap: 8,
  },
  historyItemCard: {
    backgroundColor: "#F8FAFC",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  historyItemHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  historyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: c.accent,
  },
  historyItemTitle: {
    flex: 1,
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.ink,
  },
  historyStatusPill: {
    backgroundColor: c.soft,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  historyStatusPillText: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    color: c.primary,
  },
  historyItemDate: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
    marginBottom: 4,
  },
  historyItemDesc: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: "#334155",
    lineHeight: 16,
  },
  historySubComments: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
  },
  historySubCommentText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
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

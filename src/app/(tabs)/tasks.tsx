import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import {
  Button,
  Empty,
  ErrorNotice,
  Field,
  Loading,
  styles as ui,
  swal,
} from "../../components/ui";
import { MotionView } from "../../components/motion";
import { useResource } from "../../hooks/useResource";
import {
  fetchTaskHistory,
  loadTaskWorkspace,
  loadTaskStars,
  saveTaskStars,
  setTaskCompleted,
} from "../../services/tasks";
import { type Task, urgentTask } from "../../features/tasks/model";
import {
  CalendarGrid,
  TaskSelect,
  TaskSheet,
} from "../../features/tasks/controls";
import type { CalendarDayMark } from "../../components/form-controls";
import { localDate } from "../../core/contracts";
import { colors as c, elevation, fonts, radius } from "../../theme";
import { useAppTheme } from "../../core/theme-preferences";

const viewsConfig = [
  { id: "TODAY", label: "Today", icon: "sunny-outline" },
  { id: "UPCOMING", label: "Upcoming", icon: "time-outline" },
  { id: "COMPLETED", label: "Done", icon: "checkmark-circle-outline" },
  { id: "ASSIGNED", label: "Assigned", icon: "person-outline" },
  { id: "STARRED", label: "Starred", icon: "star-outline" },
  { id: "URGENT", label: "Urgent", icon: "flame-outline" },
  { id: "CALENDAR", label: "Calendar", icon: "calendar-outline" },
] as const;

function getTaskDateKey(dueDate: string | undefined | null): string | null {
  if (!dueDate) return null;
  const str = String(dueDate).trim();
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(str);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.exec(str);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, "0")}-${dmyMatch[1].padStart(2, "0")}`;
  }
  const dt = new Date(str);
  if (!Number.isNaN(dt.getTime())) {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return null;
}

function formatSelectedDate(isoDate: string): string {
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

function formatDueDateTime(rawDate: string): string {
  try {
    const dt = new Date(rawDate);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    }
  } catch {}
  return rawDate;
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

const load = async () => {
  const [workspace, stars] = await Promise.all([
    loadTaskWorkspace(),
    loadTaskStars(),
  ]);
  return { ...workspace, stars };
};

export default function Tasks() {
  const { isDark, theme } = useAppTheme();
  const s = getTasksStyles(c, isDark, theme);

  const [view, setView] = useState<string>("TODAY");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [starOverrides, setStars] = useState<number[] | null>(null);
  const [date, setDate] = useState(localDate());
  const [historyResult, setHistoryRows] = useState<{
    source: unknown;
    items: Task[];
  }>({ source: null, items: [] });
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");

  const resource = useResource(load);
  const lock = useRef(false);
  const historySequence = useRef(0);
  const firstFocus = useRef(true);

  const { reload } = resource;
  const stars = useMemo(
    () => starOverrides ?? resource.data?.stars ?? [],
    [starOverrides, resource.data?.stars],
  );

  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void reload();
    }, [reload]),
  );

  useEffect(
    () => () => {
      historySequence.current++;
    },
    [],
  );

  function changeDate(next: string) {
    historySequence.current++;
    setDate(next);
    setHistoryRows({ source: null, items: [] });
    setHistoryError("");
    setHistoryBusy(false);
  }

  const tasks = useMemo(
    () => resource.data?.tasks || [],
    [resource.data?.tasks],
  );
  const historyRows = useMemo(
    () => (historyResult.source === resource.data ? historyResult.items : []),
    [historyResult, resource.data],
  );

  const categoryKey = (task: Task) =>
    task.categoryId ? "id:" + task.categoryId : "name:" + task.categoryName;

  const categories = useMemo(() => {
    return Array.from(
      new Map(
        tasks.map((task) => [
          categoryKey(task),
          { value: categoryKey(task), label: task.categoryName },
        ]),
      ).values(),
    );
  }, [tasks]);

  const subCategories = useMemo(() => {
    return Array.from(
      new Map(
        tasks
          .filter((task) => !category || categoryKey(task) === category)
          .filter((task) => task.subCategoryName)
          .map((task) => [
            task.subCategoryName,
            { value: task.subCategoryName, label: task.subCategoryName },
          ]),
      ).values(),
    );
  }, [tasks, category]);

  // Compute marked map for calendar indicators
  const markedMap = useMemo(() => {
    const map: Record<string, CalendarDayMark> = {};
    for (const t of tasks) {
      const key = getTaskDateKey(t.dueDate);
      if (!key) continue;
      if (!map[key]) {
        map[key] = { count: 0, hasUrgent: false, hasCompleted: false, hasPending: false };
      }
      map[key].count = (map[key].count || 0) + 1;
      if (urgentTask(t) || (t.priority || "").toUpperCase() === "HIGH") {
        map[key].hasUrgent = true;
      }
      if (t.status === "COMPLETED") {
        map[key].hasCompleted = true;
      } else {
        map[key].hasPending = true;
      }
    }
    return map;
  }, [tasks]);

  const markedDates = useMemo(() => Object.keys(markedMap), [markedMap]);

  // Stats calculation
  const todayCount = useMemo(() => tasks.filter((t) => t.status === "TODAY").length, [tasks]);
  const upcomingCount = useMemo(() => tasks.filter((t) => t.status === "UPCOMING").length, [tasks]);
  const completedCount = useMemo(() => tasks.filter((t) => t.status === "COMPLETED").length, [tasks]);
  const assignedCount = useMemo(
    () => tasks.filter((t) => resource.data?.assignedIds.includes(t.id)).length,
    [tasks, resource.data?.assignedIds],
  );
  const starredCount = useMemo(() => tasks.filter((t) => stars.includes(t.id)).length, [tasks, stars]);
  const urgentCount = useMemo(() => tasks.filter((t) => urgentTask(t)).length, [tasks]);

  function getTabCount(tabId: string): number {
    switch (tabId) {
      case "TODAY":
        return todayCount;
      case "UPCOMING":
        return upcomingCount;
      case "COMPLETED":
        return completedCount;
      case "ASSIGNED":
        return assignedCount;
      case "STARRED":
        return starredCount;
      case "URGENT":
        return urgentCount;
      case "CALENDAR":
        return tasks.length;
      default:
        return 0;
    }
  }

  // Visible tasks based on active view and filters
  const visible = useMemo(() => {
    const source =
      view === "CALENDAR"
        ? [
            ...tasks.filter((task) => getTaskDateKey(task.dueDate) === date),
            ...historyRows,
          ]
        : tasks;
    return source.filter((task) => {
      const matchesView =
        view === "CALENDAR" || view === "ASSIGNED"
          ? view === "CALENDAR" || !!resource.data?.assignedIds.includes(task.id)
          : view === "STARRED"
          ? stars.includes(task.id)
          : view === "URGENT"
          ? urgentTask(task)
          : task.status === view;
      return (
        matchesView &&
        (!category || categoryKey(task) === category) &&
        (!subCategory || task.subCategoryName === subCategory) &&
        (
          task.title +
          " " +
          task.description +
          " " +
          task.assignedTo +
          " " +
          task.categoryName
        )
          .toLowerCase()
          .includes(query.toLowerCase())
      );
    });
  }, [
    view,
    tasks,
    date,
    historyRows,
    resource.data?.assignedIds,
    stars,
    category,
    subCategory,
    query,
  ]);

  async function complete(task: Task) {
    if (lock.current) return;
    lock.current = true;
    setPending(task.id);
    setError("");
    try {
      const isCompleted = task.status === "COMPLETED";
      await setTaskCompleted(task, !isCompleted);
      swal.success("Task Updated", isCompleted ? "Task has been reopened." : "Task marked as completed.");
      await resource.reload();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not update task.";
      setError(msg);
      swal.error("Update Failed", msg);
    } finally {
      lock.current = false;
      setPending(null);
    }
  }

  function handleToggleComplete(task: Task) {
    const isCompleted = task.status === "COMPLETED";
    swal.confirm({
      title: isCompleted ? "Reopen Task?" : "Complete Task?",
      text: isCompleted
        ? `Mark task "${task.title || "Task"}" as active/reopened?`
        : `Mark task "${task.title || "Task"}" as completed?`,
      confirmButtonText: isCompleted ? "Yes, Reopen" : "Yes, Complete",
      cancelButtonText: "Cancel",
      onConfirm: () => void complete(task),
    });
  }

  async function star(task: Task) {
    if (lock.current) return;
    lock.current = true;
    setError("");
    const next = stars.includes(task.id)
      ? stars.filter((id) => id !== task.id)
      : [...stars, task.id];
    try {
      await saveTaskStars(next);
      setStars(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save starred task.");
    } finally {
      lock.current = false;
    }
  }

  async function loadHistory() {
    if (historyBusy) return;
    const attempt = ++historySequence.current;
    setHistoryBusy(true);
    setHistoryError("");
    const ids = [
      ...new Set(tasks.map((task) => task.id).filter((id) => id > 0)),
    ];
    const found: Task[] = [];
    const errors: string[] = [];
    for (let start = 0; start < ids.length; start += 4) {
      if (historySequence.current !== attempt) return;
      const batch = await Promise.allSettled(
        ids
          .slice(start, start + 4)
          .map(async (id) => ({ id, rows: await fetchTaskHistory(id, date) })),
      );
      for (const item of batch) {
        if (item.status === "rejected") {
          errors.push(
            item.reason instanceof Error
              ? item.reason.message
              : "History unavailable",
          );
        } else {
          for (const row of item.value.rows) {
            const base = tasks.find((task) => task.id === item.value.id)!;
            found.push({
              ...base,
              title: String(row.taskName || base.title),
              description: String(
                row.discription || row.description || base.description,
              ),
              status: "COMPLETED",
              dueDate: String(row.dueDate || date),
              comments: Array.isArray(row.comments)
                ? row.comments
                : base.comments,
            });
          }
        }
      }
    }
    if (historySequence.current === attempt) {
      setHistoryRows({
        source: resource.data,
        items: found
          .filter(
            (task) =>
              !tasks.some(
                (current) =>
                  current.id === task.id &&
                  getTaskDateKey(current.dueDate) === date,
              ),
          )
          .filter(
            (task, i, all) =>
              all.findIndex((other) => other.id === task.id) === i,
          ),
      });
      setHistoryError(
        errors.length
          ? errors.length + " task histories could not be loaded. " + errors[0]
          : "",
      );
      setHistoryBusy(false);
    }
  }

  const activeFiltersCount = (category ? 1 : 0) + (subCategory ? 1 : 0);

  return (
    <View style={ui.screen}>
      <FlatList
        data={visible}
        keyExtractor={(task, i) => String(task.id) + ":" + i}
        contentContainerStyle={[ui.content, { paddingBottom: 110 }]}
        refreshing={resource.loading}
        onRefresh={resource.reload}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <MotionView>
            {/* Action Bar */}
            <View style={s.topActionsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create new task"
                onPress={() => router.push("/task/create")}
                style={s.newTaskBtn}
              >
                <Ionicons name="add" size={18} color="white" />
                <Text style={s.newTaskBtnText}>New Task</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open filters"
                onPress={() => setFiltersOpen(true)}
                style={[s.filterBtn, activeFiltersCount > 0 && s.filterBtnActive]}
              >
                <Ionicons
                  name="filter"
                  size={16}
                  color={activeFiltersCount > 0 ? "white" : c.primary}
                />
                <Text
                  style={[
                    s.filterBtnText,
                    activeFiltersCount > 0 && { color: "white" },
                  ]}
                >
                  Filters{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ""}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh tasks"
                onPress={resource.reload}
                style={s.refreshBtn}
              >
                <Ionicons name="refresh-outline" size={18} color={c.primary} />
              </Pressable>
            </View>

            {/* Quick Stats Grid (Shown when not in calendar view) */}
            {view !== "CALENDAR" ? (
              <View style={s.statsGrid}>
                <Pressable
                  onPress={() => setView("TODAY")}
                  style={[s.statCard, view === "TODAY" && s.statCardActive]}
                >
                  <View style={[s.statIconWrap, { backgroundColor: c.soft }]}>
                    <Ionicons name="today" size={16} color={c.primary} />
                  </View>
                  <Text style={s.statNumber}>{todayCount}</Text>
                  <Text style={s.statLabel}>Today</Text>
                </Pressable>

                <Pressable
                  onPress={() => setView("UPCOMING")}
                  style={[s.statCard, view === "UPCOMING" && s.statCardActive]}
                >
                  <View style={[s.statIconWrap, { backgroundColor: "#FEF3C7" }]}>
                    <Ionicons name="time" size={16} color="#D97706" />
                  </View>
                  <Text style={[s.statNumber, { color: "#D97706" }]}>{upcomingCount}</Text>
                  <Text style={s.statLabel}>Upcoming</Text>
                </Pressable>

                <Pressable
                  onPress={() => setView("COMPLETED")}
                  style={[s.statCard, view === "COMPLETED" && s.statCardActive]}
                >
                  <View style={[s.statIconWrap, { backgroundColor: "#DCFCE7" }]}>
                    <Ionicons name="checkmark-done" size={16} color="#15803D" />
                  </View>
                  <Text style={[s.statNumber, { color: "#15803D" }]}>{completedCount}</Text>
                  <Text style={s.statLabel}>Done</Text>
                </Pressable>

                <Pressable
                  onPress={() => setView("CALENDAR")}
                  style={[s.statCard, view === "CALENDAR" && s.statCardActive]}
                >
                  <View style={[s.statIconWrap, { backgroundColor: c.tealSoft }]}>
                    <Ionicons name="calendar" size={16} color={c.accent} />
                  </View>
                  <Text style={[s.statNumber, { color: c.accent }]}>{tasks.length}</Text>
                  <Text style={s.statLabel}>Calendar</Text>
                </Pressable>
              </View>
            ) : null}

            {/* View Switcher Horizontal Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.tabsScrollContent}
              style={{ marginBottom: 16 }}
            >
              {viewsConfig.map((item) => {
                const isSelected = view === item.id;
                const count = getTabCount(item.id);
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label} tasks (${count})`}
                    onPress={() => setView(item.id)}
                    style={[s.tabPill, isSelected && s.tabPillActive]}
                  >
                    <Ionicons
                      name={item.icon as any}
                      size={15}
                      color={isSelected ? "white" : c.muted}
                    />
                    <Text style={[s.tabPillText, isSelected && s.tabPillTextActive]}>
                      {item.label}
                    </Text>
                    {item.id !== "CALENDAR" ? (
                      <View
                        style={[
                          s.tabBadge,
                          isSelected ? s.tabBadgeActive : s.tabBadgeInactive,
                        ]}
                      >
                        <Text
                          style={[
                            s.tabBadgeText,
                            isSelected && { color: "white" },
                          ]}
                        >
                          {count}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Search Input when not Calendar */}
            {view !== "CALENDAR" ? (
              <View style={{ marginBottom: 8 }}>
                <Field
                  label="Search tasks"
                  icon="search-outline"
                  placeholder="Search by title, description, assignee..."
                  value={query}
                  onChangeText={setQuery}
                />
              </View>
            ) : null}

            {/* Active Filters Summary Chips */}
            {activeFiltersCount > 0 ? (
              <View style={s.activeFiltersRow}>
                {category ? (
                  <Pressable
                    onPress={() => {
                      setCategory("");
                      setSubCategory("");
                    }}
                    style={s.activeFilterChip}
                  >
                    <Text style={s.activeFilterText}>
                      Category: {categories.find((c) => c.value === category)?.label || category}
                    </Text>
                    <Ionicons name="close-circle" size={15} color={c.primary} />
                  </Pressable>
                ) : null}
                {subCategory ? (
                  <Pressable
                    onPress={() => setSubCategory("")}
                    style={s.activeFilterChip}
                  >
                    <Text style={s.activeFilterText}>Sub: {subCategory}</Text>
                    <Ionicons name="close-circle" size={15} color={c.primary} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {/* Filter Sheet Modal */}
            <TaskSheet
              title="Filter Tasks"
              visible={filtersOpen}
              onClose={() => setFiltersOpen(false)}
            >
              <TaskSelect
                label="Task Category"
                value={category}
                options={[
                  { value: "", label: "All categories" },
                  ...categories,
                ]}
                onChange={(value) => {
                  setCategory(value);
                  setSubCategory("");
                }}
              />
              {subCategories.length ? (
                <TaskSelect
                  label="Task Subcategory"
                  value={subCategory}
                  options={[
                    { value: "", label: "All subcategories" },
                    ...subCategories,
                  ]}
                  onChange={setSubCategory}
                />
              ) : null}
              <View style={{ marginTop: 12, gap: 8 }}>
                <Button
                  title="Apply Filters"
                  onPress={() => setFiltersOpen(false)}
                />
                <Button
                  title="Clear All Filters"
                  secondary
                  onPress={() => {
                    setCategory("");
                    setSubCategory("");
                    setQuery("");
                    setFiltersOpen(false);
                  }}
                />
              </View>
            </TaskSheet>

            {/* Calendar View Card */}
            {view === "CALENDAR" ? (
              <View style={s.calendarCard}>
                <View style={s.calendarCardHeader}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                    <View style={s.calendarIconBox}>
                      <Ionicons name="calendar" size={18} color={c.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.calendarCardTitle}>Task Calendar</Text>
                      <Text numberOfLines={1} style={s.calendarCardSubtitle}>
                        Select a date to view scheduled tasks
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Calendar Grid with task indicators */}
                <CalendarGrid
                  value={date}
                  onChange={changeDate}
                  markedMap={markedMap}
                  marked={markedDates}
                />

                {/* Calendar Legend */}
                <View style={s.legendRow}>
                  <View style={s.legendItem}>
                    <View style={[s.legendDot, { backgroundColor: "#EF4444" }]} />
                    <Text style={s.legendText}>Urgent / High</Text>
                  </View>
                  <View style={s.legendItem}>
                    <View style={[s.legendDot, { backgroundColor: c.primary }]} />
                    <Text style={s.legendText}>Pending</Text>
                  </View>
                  <View style={s.legendItem}>
                    <View style={[s.legendDot, { backgroundColor: "#10B981" }]} />
                    <Text style={s.legendText}>Completed</Text>
                  </View>
                </View>

                {/* Selected Date Information & Action Header */}
                <View style={s.selectedDateHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.selectedDatePre}>SCHEDULED FOR</Text>
                    <Text style={s.selectedDateMain}>{formatSelectedDate(date)}</Text>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={s.dateCountBadge}>
                      <Text style={s.dateCountText}>
                        {visible.length} {visible.length === 1 ? "Task" : "Tasks"}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Add task for this date"
                      onPress={() => router.push("/task/create")}
                      style={s.addForDateBtn}
                    >
                      <Ionicons name="add" size={16} color="white" />
                      <Text style={s.addForDateBtnText}>Add</Text>
                    </Pressable>
                  </View>
                </View>

                {/* History lookup button */}
                <View style={{ marginTop: 12 }}>
                  <Button
                    title={
                      historyBusy
                        ? "Checking history..."
                        : "Check server history for this date"
                    }
                    secondary
                    busy={historyBusy}
                    onPress={() => void loadHistory()}
                  />
                  <ErrorNotice message={historyError} />
                </View>
              </View>
            ) : null}

            {/* Error notifications if any */}
            <ErrorNotice
              message={
                resource.error || resource.data?.errors.join("\n") || error
              }
            />

            {/* Section Header: Visible Tasks count */}
            <View style={s.sectionHeaderRow}>
              <Text style={s.sectionHeaderTitle}>
                {view === "CALENDAR"
                  ? `Tasks on ${formatSelectedDate(date)}`
                  : `${viewsConfig.find((v) => v.id === view)?.label || "All"} Tasks`}
              </Text>
              <View style={s.totalTasksPill}>
                <Text style={s.totalTasksPillText}>
                  {visible.length} {visible.length === 1 ? "task" : "tasks"}
                </Text>
              </View>
            </View>
          </MotionView>
        }
        ListEmptyComponent={
          resource.loading ? (
            <Loading />
          ) : resource.error ? undefined : view === "CALENDAR" ? (
            <View style={s.emptyCalendarBox}>
              <View style={s.emptyCalendarIconWrap}>
                <Ionicons name="calendar-outline" size={34} color={c.primary} />
              </View>
              <Text style={s.emptyCalendarTitle}>
                No tasks on {formatSelectedDate(date)}
              </Text>
              <Text style={s.emptyCalendarSubtitle}>
                No tasks are scheduled for this date. Create one to keep your team organized.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/task/create")}
                style={s.emptyCreateBtn}
              >
                <Ionicons name="add-circle" size={18} color="white" />
                <Text style={s.emptyCreateBtnText}>Create Task for this Date</Text>
              </Pressable>
            </View>
          ) : (
            <Empty
              title="No tasks in this view"
              description="Change your filters, select another tab, or create a new task to get started."
              icon="checkmark-done-outline"
            />
          )
        }
        renderItem={({ item: task }) => {
          const history = view === "CALENDAR" && historyRows.includes(task);
          const priorityStyle = getPriorityStyle(task.priority);
          const statusStyle = getStatusStyle(task.status);
          const isStarred = stars.includes(task.id);

          return (
            <View style={s.taskCard}>
              {/* Card Header: Badges & Star */}
              <View style={s.taskCardHeader}>
                <View style={s.badgeWrap}>
                  {/* Status Badge */}
                  <View
                    style={[
                      s.pillBadge,
                      {
                        backgroundColor: statusStyle.bg,
                        borderColor: statusStyle.border,
                      },
                    ]}
                  >
                    <Text style={[s.pillBadgeText, { color: statusStyle.text }]}>
                      {task.status}
                    </Text>
                  </View>

                  {/* Priority Badge */}
                  <View
                    style={[
                      s.pillBadge,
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
                        s.pillBadgeText,
                        { color: priorityStyle.text, textTransform: "capitalize" },
                      ]}
                    >
                      {task.priority.toLowerCase()}
                    </Text>
                  </View>

                  {/* Repeat Badge */}
                  {task.repeatType && task.repeatType !== "NEVER" ? (
                    <View
                      style={[
                        s.pillBadge,
                        { backgroundColor: "#F1F5F9", borderColor: "#E2E8F0" },
                      ]}
                    >
                      <Ionicons name="repeat" size={12} color={c.muted} />
                      <Text style={[s.pillBadgeText, { color: c.muted }]}>
                        {task.repeatType.replace(/_/g, " ")}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Star Button */}
                {task.id > 0 && !history ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      (isStarred ? "Unstar " : "Star ") + task.title
                    }
                    onPress={() => void star(task)}
                    hitSlop={8}
                    style={s.starBtn}
                  >
                    <Ionicons
                      name={isStarred ? "star" : "star-outline"}
                      size={22}
                      color={isStarred ? "#F59E0B" : "#94A3B8"}
                    />
                  </Pressable>
                ) : null}
              </View>

              {/* Title */}
              <Text style={s.taskTitle}>{task.title}</Text>

              {/* Category / Subcategory Chip */}
              <View style={s.categoryChip}>
                <Ionicons name="pricetag-outline" size={13} color={c.accent} />
                <Text style={s.categoryChipText}>
                  {task.categoryName || "General"}
                  {task.subCategoryName ? ` • ${task.subCategoryName}` : ""}
                </Text>
              </View>

              {/* Description */}
              {task.description ? (
                <Text numberOfLines={3} style={s.taskDescription}>
                  {task.description}
                </Text>
              ) : null}

              {/* Meta Details: Due date & Assignee */}
              <View style={s.metaContainer}>
                <View style={s.metaItem}>
                  <Ionicons name="calendar-outline" size={14} color={c.muted} />
                  <Text style={s.metaText}>
                    {task.dueDate ? formatDueDateTime(task.dueDate) : "No due date"}
                  </Text>
                </View>

                {task.assignedTo ? (
                  <View style={s.metaItem}>
                    <Ionicons name="person-outline" size={14} color={c.muted} />
                    <Text style={s.metaText}>{task.assignedTo}</Text>
                  </View>
                ) : task.roleGroupName ? (
                  <View style={s.metaItem}>
                    <Ionicons name="people-outline" size={14} color={c.muted} />
                    <Text style={s.metaText}>{task.roleGroupName}</Text>
                  </View>
                ) : null}
              </View>

              {/* Actions Footer */}
              {history ? (
                <View style={s.historyNotice}>
                  <Ionicons name="time-outline" size={14} color={c.muted} />
                  <Text style={s.historyNoticeText}>
                    Recorded occurrence for {date}
                  </Text>
                </View>
              ) : task.id > 0 ? (
                <View style={s.actionRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={"View task " + task.title}
                    onPress={() =>
                      router.push({
                        pathname: "/task/[id]",
                        params: { id: String(task.id) },
                      })
                    }
                    style={s.viewDetailsBtn}
                  >
                    <Ionicons name="eye-outline" size={16} color={c.primary} />
                    <Text style={s.viewDetailsBtnText}>Details</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      task.status === "COMPLETED" ? "Reopen task" : "Mark task complete"
                    }
                    disabled={pending !== null}
                    onPress={() => handleToggleComplete(task)}
                    style={[
                      s.completeBtn,
                      task.status === "COMPLETED"
                        ? s.reopenBtn
                        : s.markDoneBtn,
                      pending === task.id && { opacity: 0.7 },
                    ]}
                  >
                    <Ionicons
                      name={
                        task.status === "COMPLETED"
                          ? "refresh-outline"
                          : "checkmark-circle"
                      }
                      size={16}
                      color={task.status === "COMPLETED" ? c.primary : "white"}
                    />
                    <Text
                      style={[
                        s.completeBtnText,
                        {
                          color:
                            task.status === "COMPLETED" ? c.primary : "white",
                        },
                      ]}
                    >
                      {pending === task.id
                        ? "Saving..."
                        : task.status === "COMPLETED"
                        ? "Reopen"
                        : "Mark Done"}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <ErrorNotice message="This task has no valid server ID. Refresh or contact support to edit it." />
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const tasksStylesCache = new Map<string, ReturnType<typeof makeTasksStyles>>();

function getTasksStyles(colors: typeof c, isDark: boolean, theme: string) {
  const key = `${theme}-${isDark ? "dark" : "light"}`;
  let cached = tasksStylesCache.get(key);
  if (!cached) {
    cached = makeTasksStyles(colors, isDark);
    tasksStylesCache.set(key, cached);
  }
  return cached;
}

function makeTasksStyles(colors: typeof c, isDark: boolean) {
  return StyleSheet.create({
  // Top Actions
  topActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  newTaskBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: c.primary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.control,
    ...elevation,
  },
  newTaskBtnText: {
    fontFamily: fonts.semibold,
    color: "white",
    fontSize: 14,
  },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: radius.control,
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.soft,
  },
  filterBtnActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  filterBtnText: {
    fontFamily: fonts.medium,
    color: c.primary,
    fontSize: 13,
  },
  refreshBtn: {
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },

  // Stats Grid
  statsGrid: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: c.white,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: "center",
    justifyContent: "center",
    ...elevation,
  },
  statCardActive: {
    borderColor: c.primary,
    borderWidth: 1.5,
  },
  statIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  statNumber: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: c.primary,
    marginBottom: 2,
  },
  statLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.muted,
  },

  // Tabs
  tabsScrollContent: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 2,
  },
  tabPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  tabPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  tabPillText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: c.ink,
  },
  tabPillTextActive: {
    color: "white",
    fontFamily: fonts.semibold,
  },
  tabBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    minWidth: 18,
    alignItems: "center",
  },
  tabBadgeActive: {
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  tabBadgeInactive: {
    backgroundColor: c.soft,
  },
  tabBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: c.primary,
  },

  // Active filters summary
  activeFiltersRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  activeFilterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.soft,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  activeFilterText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.primary,
  },

  // Calendar Card
  calendarCard: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    padding: 16,
    borderWidth: 1,
    borderColor: c.line,
    marginBottom: 16,
    ...elevation,
  },
  calendarCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  calendarIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
  },
  calendarCardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: c.ink,
  },
  calendarCardSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: c.muted,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: c.line,
    marginTop: 8,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: c.muted,
  },
  selectedDateHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: c.soft,
    padding: 12,
    borderRadius: 14,
    marginTop: 8,
  },
  selectedDatePre: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: c.primary,
    letterSpacing: 0.5,
  },
  selectedDateMain: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: c.ink,
  },
  dateCountBadge: {
    backgroundColor: c.white,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.line,
  },
  dateCountText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.primary,
  },
  addForDateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  addForDateBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: "white",
  },

  // Section Header
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
    marginTop: 4,
  },
  sectionHeaderTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
  },
  totalTasksPill: {
    backgroundColor: c.soft,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
  },
  totalTasksPillText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: c.primary,
  },

  // Empty states
  emptyCalendarBox: {
    backgroundColor: c.white,
    borderRadius: radius.card,
    padding: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.line,
    marginTop: 8,
    ...elevation,
  },
  emptyCalendarIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.soft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyCalendarTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: c.ink,
    marginBottom: 6,
    textAlign: "center",
  },
  emptyCalendarSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: c.muted,
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 16,
  },
  emptyCreateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: c.primary,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  emptyCreateBtnText: {
    fontFamily: fonts.semibold,
    color: "white",
    fontSize: 13,
  },

  // Task Cards
  taskCard: {
    backgroundColor: c.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: c.line,
    marginBottom: 12,
    ...elevation,
  },
  taskCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  badgeWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
    flex: 1,
  },
  pillBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  pillBadgeText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  starBtn: {
    padding: 4,
  },
  taskTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: c.ink,
    lineHeight: 22,
    marginBottom: 6,
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    backgroundColor: isDark ? "#1E293B" : "#F8FAFC",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: isDark ? "#334155" : "#E2E8F0",
    marginBottom: 8,
  },
  categoryChipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: isDark ? "#94A3B8" : colors.muted,
  },
  taskDescription: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: isDark ? "#94A3B8" : "#475569",
    lineHeight: 19,
    marginBottom: 10,
  },
  metaContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    marginBottom: 10,
  },
  metaItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  metaText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: c.muted,
  },
  historyNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 4,
  },
  historyNoticeText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: c.muted,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  viewDetailsBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: c.soft,
    borderWidth: 1,
    borderColor: c.soft,
  },
  viewDetailsBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: c.primary,
  },
  completeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  markDoneBtn: {
    backgroundColor: "#10B981",
  },
  reopenBtn: {
    backgroundColor: c.white,
    borderWidth: 1,
    borderColor: c.line,
  },
  completeBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  });
}

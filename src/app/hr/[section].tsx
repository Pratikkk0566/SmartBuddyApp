import React, { useCallback, useState } from "react";
import { Pressable } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  Button,
  Card,
  Empty,
  ErrorNotice,
  Field,
  Heading,
  Loading,
  Screen,
} from "../../components/ui";
import { RecordCard, RecordList } from "../../components/records";
import { DateField } from "../../components/form-controls";
import { useResource } from "../../hooks/useResource";
import {
  HrFilters,
  loadHr,
  loadPayslipDetails,
  normalizeStaffProfile,
} from "../../services/data";
import { getSession } from "../../core/client";
import { colors as c } from "../../theme";
import {
  RecordData,
  localDate,
  record,
  rows,
  text,
} from "../../core/contracts";
import { printHrReport } from "../../features/hr/print";

const titles: Record<string, string> = {
  profile: "Employee profile",
  attendance: "My attendance",
  shifts: "Shift roster",
  leaves: "Leave requests",
  balance: "Leave balance",
  holidays: "Holiday calendar",
  payroll: "Payroll",
};

function safeExtractRows(value: unknown): RecordData[] {
  try {
    return rows(value);
  } catch {
    const root = record(value);
    const data = root.data !== undefined ? root.data : value;
    if (Array.isArray(data)) {
      return data.map((item, idx) => {
        if (typeof item === "object" && item !== null) {
          return record(item);
        }
        return { value: String(item), serial: idx + 1 };
      });
    }
    const rec = record(data);
    return Object.keys(rec).length ? [rec] : [];
  }
}

export default function HrSection() {
  const params = useLocalSearchParams<{ section: string }>(),
    section = String(params.section);
  const [filters, setFilters] = useState<HrFilters>({
    month: localDate().slice(0, 7),
    fromDate: section === "attendance" ? localDate() : undefined,
  });
  const [draft, setDraft] = useState<HrFilters>(filters),
    [filterError, setFilterError] = useState("");
  const [payrollDetails, setPayrollDetails] = useState<{
    scope: string;
    monthYear: string;
    items: RecordData[];
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState("");
  // The staff-service contract exposes a date for punch history and a month
  // for roster. Leave, balance, holiday and payroll lists are server-defined
  // and do not accept the legacy page/date filters.
  const dated = section === "attendance";
  const monthly = section === "shifts";

  const loader = useCallback(async () => {
    const value = await loadHr(section, filters);
    if (section === "profile") {
      const detail = normalizeStaffProfile(value);
      return { items: [], detail };
    }
    return { items: safeExtractRows(value), detail: null };
  }, [section, filters]);

  const resource = useResource(loader);
  const detailScope = `${section}:${filters.month || ""}:${filters.fromDate || ""}`;
  const selectedPayrollDetails =
    payrollDetails?.scope === detailScope ? payrollDetails : null;

  const reportItems =
    selectedPayrollDetails?.items ??
    (resource.data?.detail
      ? [resource.data.detail]
      : resource.data?.items || []);
  const reportTitle = selectedPayrollDetails
    ? `${titles[section] || "My HR"} · ${selectedPayrollDetails.monthYear}`
    : titles[section] || "My HR";

  async function showPayslipDetails(item: RecordData) {
    const monthYear = text(
      item,
      "monthYear",
      "month_year",
      "payMonth",
      "salaryMonth",
      "salaryMonthYear",
      "month",
    );
    if (!monthYear) {
      setDetailsError(
        "This payslip does not include a month/year required to load its details.",
      );
      return;
    }
    setDetailsLoading(true);
    setDetailsError("");
    try {
      const response = await loadPayslipDetails(monthYear);
      setPayrollDetails({
        scope: detailScope,
        monthYear,
        items: safeExtractRows(response),
      });
    } catch (error) {
      setDetailsError(
        error instanceof Error
          ? error.message
          : "Could not load payslip details.",
      );
    } finally {
      setDetailsLoading(false);
    }
  }

  async function printReport() {
    setPrinting(true);
    setPrintError("");
    const profile = resource.data?.detail || {};
    try {
      await printHrReport(
        reportTitle,
        [{ title: reportTitle, items: reportItems }],
        text(profile, "fullName", "employeeName", "name"),
        getSession()?.empId || text(profile, "empId", "employeeId"),
      );
    } catch (error) {
      setPrintError(
        error instanceof Error
          ? error.message
          : "Could not print this HR report.",
      );
    } finally {
      setPrinting(false);
    }
  }

  function apply() {
    if (monthly && !/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.month || "")) {
      setFilterError("Enter a month as YYYY-MM.");
      return;
    }
    if (dated) {
      const value = draft.fromDate || "";
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value
      ) {
        setFilterError("Enter a date as YYYY-MM-DD.");
        return;
      }
    }
    setFilterError("");
    setFilters({ ...draft });
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: titles[section] || "My HR",
          headerLeft: () => (
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/hr"))}
              hitSlop={10}
              style={{ marginRight: 12, padding: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={22} color={c.ink} />
            </Pressable>
          ),
        }}
      />
      <Heading
        title={titles[section] || "My HR"}
        subtitle={monthly ? filters.month : undefined}
      />
      {monthly || dated ? (
        <Card>
          {monthly ? (
            <Field
              label="Month (YYYY-MM)"
              value={draft.month}
              onChangeText={(month) =>
                setDraft((previous) => ({ ...previous, month }))
              }
              placeholder="YYYY-MM"
              autoCapitalize="none"
            />
          ) : null}
          {dated ? (
            <DateField
              label="Date"
              value={draft.fromDate || localDate()}
              onChange={(fromDate) =>
                setDraft((previous) => ({ ...previous, fromDate }))
              }
            />
          ) : null}
          <ErrorNotice message={filterError} />
          <Button
            title="Apply filters"
            secondary
            disabled={resource.loading}
            onPress={apply}
          />
        </Card>
      ) : null}
      <ErrorNotice message={resource.error} />
      <Button
        title="Refresh"
        secondary
        busy={resource.loading}
        onPress={resource.reload}
      />
      <Button
        title="Print report"
        secondary
        busy={printing}
        disabled={
          resource.loading ||
          detailsLoading ||
          printing ||
          reportItems.length === 0
        }
        onPress={() => {
          void printReport();
        }}
        icon="print-outline"
      />
      <ErrorNotice message={printError} />
      {section === "payroll" && selectedPayrollDetails ? (
        <Button
          title="Back to payslips"
          secondary
          onPress={() => setPayrollDetails(null)}
        />
      ) : null}
      <ErrorNotice message={detailsError} />
      {resource.loading ? (
        <Loading />
      ) : resource.error ? null : resource.data?.detail ? (
        <RecordCard item={resource.data.detail} />
      ) : selectedPayrollDetails ? null : resource.data?.items.length ? (
        <>
          <RecordList items={resource.data.items} />
          {section === "payroll"
            ? resource.data.items.map((item, index) => {
                const monthYear = text(
                  item,
                  "monthYear",
                  "month_year",
                  "payMonth",
                  "salaryMonth",
                  "salaryMonthYear",
                  "month",
                );
                return monthYear ? (
                  <Button
                    key={monthYear + index}
                    title={"View payslip details · " + monthYear}
                    secondary
                    busy={detailsLoading}
                    disabled={detailsLoading}
                    onPress={() => {
                      void showPayslipDetails(item);
                    }}
                  />
                ) : null;
              })
            : null}
        </>
      ) : (
        <Empty />
      )}
      {selectedPayrollDetails ? (
        detailsLoading ? (
          <Loading />
        ) : selectedPayrollDetails.items.length ? (
          <RecordList items={selectedPayrollDetails.items} />
        ) : (
          <Empty
            title="Payslip details are empty"
            description="The payroll service returned no detail rows for this month."
          />
        )
      ) : null}
    </Screen>
  );
}

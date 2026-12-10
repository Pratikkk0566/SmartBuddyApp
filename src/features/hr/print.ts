import { Platform } from "react-native";
import { HrReportSection, buildHrReportHtml } from "./report";

export async function printHrReport(
  title: string,
  sections: HrReportSection[],
  employeeName = "",
  employeeId = "",
) {
  const html = buildHrReportHtml(title, sections, employeeName, employeeId);
  if (Platform.OS === "web") {
    const page = window.open("", "_blank");
    if (!page) throw new Error("Allow the report window, then retry printing.");
    page.document.write(html);
    page.document.close();
    page.focus();
    page.print();
    return;
  }
  const Print = await import("expo-print");
  await Print.printAsync({ html });
}

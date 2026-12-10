import { Platform } from "react-native";
export async function printIpdReport(
  html: string,
  orientation: "portrait" | "landscape" = "portrait",
) {
  if (Platform.OS === "web") {
    const page = window.open("", "_blank", "noopener=false");
    if (!page) throw new Error("Allow the report window, then retry printing.");
    page.document.write(html);
    page.document.close();
    page.focus();
    page.print();
    return;
  }
  const Print = await import("expo-print");
  await Print.printAsync({ html, orientation: Print.Orientation[orientation] });
}
export async function shareIpdPdf(
  html: string,
  orientation: "portrait" | "landscape" = "portrait",
) {
  if (Platform.OS === "web") {
    await printIpdReport(html);
    return;
  }
  const [Print, Sharing] = await Promise.all([
    import("expo-print"),
    import("expo-sharing"),
  ]);
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("File sharing is unavailable on this device.");
  // Expo's file export API derives the page orientation from the report's
  // @page CSS (Treatment Record already declares landscape).
  const file = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(file.uri, {
    mimeType: "application/pdf",
    UTI: ".pdf",
    dialogTitle: "Share IPD report",
  });
}

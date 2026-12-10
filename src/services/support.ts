import { Platform } from "react-native";
import { hosts } from "../config/api";
import { getSession, request } from "../core/client";
import { apiHeaders, record, rows, text, type RecordData } from "../core/contracts";

export const SUPPORT_QUERY_TYPES = [
  "Access Request",
  "Billing Issue",
  "Data Correction Issue",
  "Feature Request",
  "General Query",
  "Network Issue",
  "Password Request",
  "Software Issue",
  "Other",
] as const;

export const SUPPORT_PRIORITY_MAP: Record<string, "HIGH" | "MEDIUM" | "LOW"> = {
  "Software Issue": "HIGH",
  "Hardware Issue": "HIGH",
  "Network Issue": "HIGH",
  "Access Request": "MEDIUM",
  "Feature Request": "LOW",
  "General Query": "LOW",
  Other: "MEDIUM",
};

/** Must match server limit (spring.servlet.multipart.max-file-size = 1 MB) */
export const MAX_SUPPORT_IMAGE_BYTES = 1 * 1024 * 1024;

export function formatSupportBytes(bytes?: number | null): string {
  if (bytes == null || Number.isNaN(bytes)) return "—";
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb : mb.toFixed(2)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

export function getSupportUploadSizeError(
  status: number,
  message?: string,
): { permitted: number | null } | null {
  const msg = String(message || "");
  const isSizeError =
    status === 413 ||
    /MaxUploadSizeExceeded|SizeLimitExceeded|maximum (upload|permitted) size/i.test(msg);
  if (!isSizeError) return null;
  const match = msg.match(/maximum permitted size of (\d+) bytes/i);
  return { permitted: match ? Number(match[1]) : null };
}

export interface SupportModuleOption {
  id: string;
  name: string;
}

export interface SupportImageAttachment {
  uri: string;
  name: string;
  size?: number;
  mimeType: string;
  webFile?: File;
}

export interface CreateSupportTicketInput {
  queryType: string;
  module: string;
  alternateMobile: string;
  description: string;
  image?: SupportImageAttachment | null;
}

const FALLBACK_MODULES: SupportModuleOption[] = [
  { id: "OPD", name: "OPD" },
  { id: "IPD", name: "IPD" },
  { id: "Billing", name: "Billing" },
  { id: "Pharmacy", name: "Pharmacy" },
  { id: "Investigation / Lab", name: "Investigation / Lab" },
  { id: "Registration", name: "Registration" },
  { id: "Inventory", name: "Inventory" },
  { id: "HR / Payroll", name: "HR / Payroll" },
  { id: "General", name: "General" },
];

/** Fetch available SmartCare modules for support tickets (GET /support/modules/list) */
export async function loadSupportModules(): Promise<SupportModuleOption[]> {
  try {
    const res = await request(`${hosts.main}/support/modules/list`, {
      method: "GET",
    });
    const rawList = Array.isArray(res)
      ? rows(res)
      : rows(record(res).data ?? record(res).modules ?? []);
    const seen = new Set<string>();
    const mapped: SupportModuleOption[] = [];
    rawList.forEach((item: RecordData, idx: number) => {
      const name = text(item, "moduleName", "name", "module", "title", "label").trim();
      if (!name || seen.has(name.toLowerCase())) return;
      seen.add(name.toLowerCase());
      const rawId = text(item, "moduleId", "id", "module_id");
      const id = rawId ? `${rawId}-${idx}` : `mod-${idx}`;
      mapped.push({ id, name });
    });

    return mapped.length > 0 ? mapped : FALLBACK_MODULES;
  } catch {
    return FALLBACK_MODULES;
  }
}

function postMultipartNative(
  url: string,
  headers: Record<string, string>,
  formData: FormData,
): Promise<{ ok: boolean; status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    Object.entries(headers).forEach(([key, val]) => {
      if (key.toLowerCase() !== "content-type" && val !== undefined) {
        xhr.setRequestHeader(key, val);
      }
    });
    xhr.onload = () => {
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        text: xhr.responseText || "",
      });
    };
    xhr.onerror = () => {
      reject(new Error("Network request failed. Please check your connection."));
    };
    xhr.ontimeout = () => {
      reject(new Error("Upload timed out. Please try again."));
    };
    xhr.timeout = 45000;
    xhr.send(formData);
  });
}

/** Submit a support ticket using multipart FormData matching web SupportPage.js */
export async function createSupportTicket(
  input: CreateSupportTicketInput,
): Promise<{ success: boolean; message: string; ticketId?: string }> {
  const session = getSession();
  const ticketPayload = {
    queryType: input.queryType,
    description: input.description.trim(),
    priority: SUPPORT_PRIORITY_MAP[input.queryType] || "MEDIUM",
    userid: session?.userId || "",
    clinicid: session?.clinicId || "",
    ...(input.alternateMobile ? { mobileNumber: input.alternateMobile.trim() } : {}),
    ...(input.module ? { modules: input.module } : {}),
  };

  const formData = new FormData();
  formData.append("ticket", JSON.stringify(ticketPayload));

  if (input.image) {
    if (Platform.OS === "web") {
      if (input.image.webFile) {
        formData.append("file", input.image.webFile, input.image.name);
      } else {
        const blob = await fetch(input.image.uri).then((r) => r.blob());
        formData.append("file", blob, input.image.name || "support_photo.jpg");
      }
    } else {
      formData.append("file", {
        uri: input.image.uri,
        name: input.image.name || "screenshot.jpg",
        type: input.image.mimeType || "image/jpeg",
      } as unknown as Blob);
    }
  }

  const headers = apiHeaders(session);
  delete headers["Content-Type"];

  let ok = false;
  let status = 0;
  let rawText = "";

  if (Platform.OS === "web") {
    const response = await fetch(`${hosts.main}/support/ticket/create`, {
      method: "POST",
      headers,
      body: formData,
    });
    ok = response.ok;
    status = response.status;
    rawText = await response.text().catch(() => "");
  } else {
    const res = await postMultipartNative(
      `${hosts.main}/support/ticket/create`,
      headers,
      formData,
    );
    ok = res.ok;
    status = res.status;
    rawText = res.text;
  }

  let parsed: unknown = {};
  try {
    parsed = rawText ? JSON.parse(rawText) : {};
  } catch {
    parsed = {};
  }

  if (!ok) {
    const errData = record(parsed);
    const errMsg =
      text(errData, "message", "error") || `Server error: ${status}`;

    if (input.image) {
      const sizeError = getSupportUploadSizeError(status, errMsg);
      if (sizeError) {
        const limitText = formatSupportBytes(
          sizeError.permitted ?? MAX_SUPPORT_IMAGE_BYTES,
        );
        throw new Error(
          `Image "${input.image.name}" is too large (${formatSupportBytes(input.image.size)}). Max allowed is ${limitText}.`,
        );
      }
    }

    throw new Error(errMsg);
  }

  const obj = record(parsed);
  const ticketId =
    text(obj, "ticketId", "ticket_id", "id") ||
    text(record(obj.data), "ticketId", "id");
  return {
    success: true,
    message:
      text(obj, "message") || "Your support ticket has been submitted successfully.",
    ticketId: ticketId || undefined,
  };
}

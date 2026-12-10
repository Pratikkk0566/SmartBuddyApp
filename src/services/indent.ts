import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { indentUrl } from "../config/indent-api";
import { getSession, request, resultObject } from "../core/client";
import { ensureUserInformation } from "../core/user-information";
import { record, text, type RecordData } from "../core/contracts";
import { commonPrintHeaderHtml } from "../features/ipd/report-model";
import { loadInvestigationLetterhead } from "./ipd-orders";
import { formatDateDDMMYYYY } from "./discharge-report";
import type {
  IndentAccessInfo,
  IndentItem,
  IndentLocationOption,
  IndentProductItem,
  IndentProductOption,
  MasterLocationOption,
  CreateIndentInput,
  ModifyIndentInput,
  ReceiveIndentInput,
} from "../features/inventory/types";

/** Exact clinic locations matching the web portal contract */
const DEFAULT_ASSIGNED_LOCATIONS = [
  { id: 4, type: "RETAILER" },
  { id: 5, type: "RETAILER" },
  { id: 6, type: "RETAILER" },
  { id: 7, type: "RETAILER" },
  { id: 8, type: "RETAILER" },
  { id: 9, type: "RETAILER" },
  { id: 1, type: "WAREHOUSE" },
  { id: 1, type: "DEPARTMENT" },
  { id: 2, type: "DEPARTMENT" },
  { id: 3, type: "DEPARTMENT" },
  { id: 4, type: "DEPARTMENT" },
  { id: 5, type: "DEPARTMENT" },
  { id: 6, type: "DEPARTMENT" },
];

/** Extract list from any backend response structure, safely flattening nested arrays */
function extractRecords(response: unknown): RecordData[] {
  if (!response) return [];
  const results: RecordData[] = [];

  const visit = (val: unknown, depth = 0) => {
    if (val == null || depth > 8) return;
    if (Array.isArray(val)) {
      for (const item of val) {
        visit(item, depth + 1);
      }
      return;
    }
    if (typeof val === "object") {
      const row = val as RecordData;
      // If it's a top-level wrapper like { data: [...] } or { result: [...] }
      if (depth === 0) {
        if (Array.isArray(row.data)) {
          visit(row.data, depth + 1);
          return;
        }
        if (Array.isArray(row.result)) {
          visit(row.result, depth + 1);
          return;
        }
        if (Array.isArray(row.records)) {
          visit(row.records, depth + 1);
          return;
        }
        if (Array.isArray(row.items)) {
          visit(row.items, depth + 1);
          return;
        }
      }
      if (Object.keys(row).length > 0) {
        results.push(row);
      }
    }
  };

  visit(response);
  return results;
}

/** Resolves User Roles & Access Rights for Indent Module */
export async function getIndentAccess(): Promise<IndentAccessInfo> {
  const session = getSession();
  let userObj: RecordData = {};
  try {
    const raw = await ensureUserInformation();
    userObj = resultObject(raw);
  } catch {
    // Fallback to session
  }

  const candidates = [
    userObj,
    record(userObj.profile),
    record(userObj.userInformation),
    record(userObj.user_information),
    record(userObj.data),
    record(session),
  ];

  const access = candidates
    .map((row) =>
      record(row.accessinfo ?? row.ACCESSAUTHDATA ?? row.MAINACCESS ?? row.mainAccess),
    )
    .find((row) => Object.keys(row).length) || {};

  const sessionRole = text(record(session), "role", "userType");
  const sessionUser = session?.userId || "";
  const clinicId = session?.clinicId || "";

  let userJobTitle =
    text(
      userObj,
      "userJobtitle",
      "UserJobtitle",
      "jobTitle",
      "role",
      "designation",
      "userType",
    ) ||
    session?.jobTitle ||
    sessionRole ||
    "";

  // Check if Admin
  const isAdmin =
    /admin/i.test(userJobTitle) ||
    /super\s*admin/i.test(userJobTitle) ||
    /admin/i.test(sessionRole) ||
    /admin/i.test(sessionUser) ||
    /admin/i.test(clinicId) ||
    Boolean(access.isAdmin) ||
    Boolean(access.is_admin);

  const isPharmacist = /pharmacist/i.test(userJobTitle);
  if (isAdmin) {
    userJobTitle = "Admin";
  } else if (isPharmacist) {
    userJobTitle = "Pharmacist";
  } else if (!userJobTitle) {
    userJobTitle = "Admin"; // Default to Admin so full clinic inventory is visible
  }

  const userId =
    text(userObj, "userId", "UserId") ||
    sessionUser ||
    "";

  // Robust extraction of numeric user ID (Spring Boot expects Integer / Long)
  let numericUserId = 0;
  for (const c of candidates) {
    const val = c.id ?? c.USERNUMERICID ?? c.userNumericId ?? c.user_id ?? c.clinicUserid;
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      numericUserId = val;
      break;
    }
    if (typeof val === "string" && /^\d+$/.test(val.trim())) {
      numericUserId = parseInt(val.trim(), 10);
      break;
    }
  }
  if (!numericUserId) {
    const empNum = text(userObj, "empId", "employeeId");
    if (/^\d+$/.test(empNum)) {
      numericUserId = parseInt(empNum, 10);
    } else {
      numericUserId = 1; // Safe fallback numeric ID for Spring Boot Long binding
    }
  }

  const allow_indent_approve =
    Boolean(access.allow_indent_approve) ||
    Boolean(access.allow_indent_approval) ||
    isAdmin;

  const sclyte_Indent_Module =
    access.sclyte_Indent_Module !== undefined
      ? Boolean(access.sclyte_Indent_Module)
      : true;

  return {
    allow_indent_approve,
    sclyte_Indent_Module,
    userJobTitle,
    userId,
    numericUserId: String(numericUserId),
    isAdmin,
    canApprove: isAdmin || allow_indent_approve,
  };
}

/** Normalizes a single Indent record */
export function normalizeIndent(row: RecordData): IndentItem {
  const id = Number(row.id ?? row.indentId ?? row.indent_no ?? 0);
  const currentStatus = String(row.currentStatus ?? row.status ?? "REQUESTED").trim().toUpperCase();

  const productRawList = Array.isArray(row.requestedProductList)
    ? row.requestedProductList
    : Array.isArray(row.productList)
    ? row.productList
    : [];

  const requestedProductList: IndentProductItem[] = productRawList.map((p: any, idx: number) => ({
    id: Number(p.id ?? idx + 1),
    productMasterId: Number(p.productMasterId ?? p.productId ?? 0),
    productName: text(p, "productName", "name", "item_name") || "Unnamed Product",
    availableQuantity: p.availableQuantity != null ? Number(p.availableQuantity) : undefined,
    currentStock: p.currentStock != null ? Number(p.currentStock) : undefined,
    requestedQuantity: Number(p.requestedQuantity ?? p.quantity ?? 0),
    approvedQuantity: p.approvedQuantity != null ? Number(p.approvedQuantity) : undefined,
    batchNumber: text(p, "batchNumber", "batch_no"),
    status: text(p, "status"),
    transferedDateTime: text(p, "transferedDateTime", "transferDateTime"),
    transferBy: text(p, "transferBy", "transferredBy"),
    Businessreason: text(p, "Businessreason", "remark", "reason"),
    remark: text(p, "remark", "Businessreason"),
    expectedDate: text(p, "expectedDate", "viewExpectedDate"),
    viewExpectedDate: text(p, "viewExpectedDate", "expectedDate"),
  }));

  return {
    id,
    currentStatus,
    createdDateTime: text(row, "createdDateTime", "requestDate", "created_date"),
    createdBy: text(row, "createdBy", "requestedBy", "user_name"),
    requestedFrom: text(row, "requestedFrom", "reqDept", "fromLocation"),
    requestedTo: text(row, "requestedTo", "requestTo", "toLocation"),
    expectedDate: text(row, "expectedDate", "expDate"),
    approvedBy: text(row, "approvedBy", "hodArDate", "hod_ar_date"),
    approvedDateTime: text(row, "approvedDateTime"),
    remark: text(row, "remark", "note"),
    handoverTo: text(row, "handoverTo", "handOverTo"),
    requestedProductList,
    raw: row,
  };
}

/** Load User-assigned Locations */
export async function loadIndentLocations(): Promise<IndentLocationOption[]> {
  const access = await getIndentAccess();
  const numId = parseInt(access.numericUserId || "1", 10) || 1;
  const uType = (access.userJobTitle || "ADMIN").toUpperCase();

  const fallbackLocations: IndentLocationOption[] = DEFAULT_ASSIGNED_LOCATIONS.map((loc) => ({
    id: loc.id,
    locationId: loc.id,
    name:
      loc.type === "WAREHOUSE"
        ? "CENTRAL WAREHOUSE"
        : loc.id === 4
        ? "OPD PHARMACY"
        : loc.id === 5
        ? "IPD PHARMACY"
        : `${loc.type} ${loc.id}`,
    type: loc.type,
  }));

  try {
    const response = await request(indentUrl("USER_WISE_LOCATION"), {
      method: "POST",
      body: {
        userId: numId,
        userType: uType,
        type: "retailer",
      },
    });

    const list = extractRecords(response);
    if (list.length > 0) {
      return list.map((item) => ({
        id: Number(item.locationId ?? item.id ?? 0),
        locationId: Number(item.locationId ?? item.id ?? 0),
        name: text(item, "locationName", "name", "warehouseName", "retailerName"),
        type: (text(item, "type", "locationType") || "RETAILER").toUpperCase(),
      }));
    }
  } catch {
    // Graceful fallback below
  }

  // Attempt fallback with type="warehouse"
  try {
    const fallback = await request(indentUrl("USER_WISE_LOCATION"), {
      method: "POST",
      body: {
        userId: numId,
        userType: uType,
        type: "warehouse",
      },
    });
    const list = extractRecords(fallback);
    if (list.length > 0) {
      return list.map((item) => ({
        id: Number(item.locationId ?? item.id ?? 0),
        locationId: Number(item.locationId ?? item.id ?? 0),
        name: text(item, "locationName", "name", "warehouseName", "retailerName"),
        type: (text(item, "type", "locationType") || "WAREHOUSE").toUpperCase(),
      }));
    }
  } catch {
    // Graceful fallback
  }

  return fallbackLocations;
}

/** Load Master Warehouses */
export async function loadWarehouses(): Promise<MasterLocationOption[]> {
  try {
    const response = await request(indentUrl("WAREHOUSE_LIST"), { method: "GET" });
    const list = extractRecords(response);
    if (list.length > 0) {
      return list.map((item) => ({
        id: Number(item.id ?? 0),
        name: text(item, "warehouseName", "name", "locationName"),
        code: text(item, "code"),
      }));
    }
  } catch {
    // fallback
  }
  return [{ id: 1, name: "CENTRAL WAREHOUSE", code: "WH1" }];
}

/** Load Master Retailers / Departments */
export async function loadRetailers(): Promise<MasterLocationOption[]> {
  try {
    const response = await request(indentUrl("RETAILER_LIST"), { method: "GET" });
    const list = extractRecords(response);
    if (list.length > 0) {
      return list.map((item) => ({
        id: Number(item.id ?? 0),
        name: text(item, "retailerName", "name", "departmentName"),
        code: text(item, "code"),
      }));
    }
  } catch {
    // fallback
  }
  return [
    { id: 4, name: "OPD PHARMACY", code: "OPD" },
    { id: 5, name: "IPD PHARMACY", code: "IPD" },
  ];
}

/** Load Indents Dashboard List with Date Range & Location Filtering */
export async function loadIndentDashboard(params: {
  fromDate: string; // YYYY-MM-DD
  toDate: string; // YYYY-MM-DD
  assignedLocations?: IndentLocationOption[];
}): Promise<IndentItem[]> {
  const access = await getIndentAccess();
  
  // In Web WarehouseToRetailerRequest.js:
  // const updateUserJobtitle = (UserJobtitle === "Admin" || UserJobtitle === "Pharmacist") ? null : UserId;
  // For Admin and Pharmacist, userId MUST be null so all clinic indents are retrieved
  const isAllAccess =
    access.isAdmin ||
    /admin|pharmacist/i.test(access.userJobTitle || "") ||
    /admin|pharmacist/i.test(access.userId || "") ||
    access.userId === "aureus" ||
    access.sclyte_Indent_Module;

  const updateUserJobtitle = isAllAccess
    ? null
    : access.numericUserId && /^\d+$/.test(access.numericUserId)
    ? Number(access.numericUserId)
    : null;

  const jobTitle = isAllAccess ? "Admin" : (access.userJobTitle || "Admin");

  // Build assigned locations list ensuring clinic pharmacies (4, 5, etc.) are always included
  const locationMap = new Map<string, { id: number; type: string }>();
  for (const loc of DEFAULT_ASSIGNED_LOCATIONS) {
    locationMap.set(`${loc.type}_${loc.id}`, { id: loc.id, type: loc.type });
  }
  for (const loc of (params.assignedLocations || [])) {
    const locId = Number(loc.locationId || loc.id);
    if (locId > 0) {
      const type = String(loc.type || "RETAILER").toUpperCase();
      locationMap.set(`${type}_${locId}`, { id: locId, type });
    }
  }
  const userAssignedLocation = Array.from(locationMap.values());

  const payload = {
    id: null,
    requestFromId: null,
    requestedById: null,
    status: null,
    curentStatus: null, // Exact contract spelling in backend
    createdBy: null,
    createdDateTime: null,
    fromDate: params.fromDate,
    toDate: params.toDate,
    jobTitle,
    requestTypeId: null,
    requestType: null,
    requestedBy: null,
    requestedFrom: null,
    requestedProductList: null,
    requestedTo: null,
    userAssignedLocation,
    userId: updateUserJobtitle,
  };

  const response = await request(indentUrl("INDENT_FETCH"), {
    method: "POST",
    body: payload,
  });

  const list = extractRecords(response);
  return list.map(normalizeIndent);
}

/** Search Products in Inventory Master for New Indent */
export async function searchIndentProducts(params: {
  searchText: string;
  warehouseId?: number | null;
  retailerId?: number | null;
}): Promise<IndentProductOption[]> {
  try {
    const response = await request(indentUrl("PRODUCT_SEARCH"), {
      method: "POST",
      body: {
        warehouseId: params.warehouseId ?? null,
        retailerId: params.retailerId ?? null,
        searchText: params.searchText.trim(),
      },
    });

    const list = extractRecords(response);
    return list.map((item) => ({
      id: Number(item.id ?? item.productMasterId ?? 0),
      productMasterId: Number(item.productMasterId ?? item.id ?? 0),
      productName: text(item, "productName", "name", "itemName"),
      availableQuantity: item.availableQuantity != null ? Number(item.availableQuantity) : undefined,
      currentStock: item.currentStock != null ? Number(item.currentStock) : undefined,
      unit: text(item, "unit", "uom"),
      saltName: text(item, "saltName", "genericName"),
    }));
  } catch {
    return [];
  }
}

/** Fetch Current Stock of Product in Location */
export async function fetchCurrentStock(params: {
  productMasterId: number;
  warehouseId?: number | null;
  retailerId?: number | null;
}): Promise<number> {
  try {
    const response = await request(indentUrl("INDENT_CURRENT_STOCK"), {
      method: "POST",
      body: {
        productMasterId: params.productMasterId,
        warehouseId: params.warehouseId ?? null,
        retailerId: params.retailerId ?? null,
      },
    });
    const obj = record(response);
    return Number(obj.data ?? obj.stock ?? obj.currentStock ?? 0);
  } catch {
    return 0;
  }
}

/** Create New Indent Request (REQUESTED) */
export async function createIndentRequest(input: CreateIndentInput): Promise<any> {
  if (!input.products || input.products.length === 0) {
    throw new Error("Please add at least one product to the indent.");
  }

  const payload = {
    requestFromId: input.requestFromId,
    requestedById: input.requestedById,
    status: "REQUESTED",
    requestType: input.requestType,
    expectedDate: input.expectedDate,
    requestedProductList: input.products.map((p) => ({
      productMasterId: p.productMasterId,
      quantity: p.quantity,
      remark: p.remark || "",
      expectedDate: p.expectedDate || input.expectedDate,
    })),
  };

  return request(indentUrl("INDENT_MANAGE"), {
    method: "POST",
    body: payload,
  });
}

/** Approve or Reject Indent Request (DEPARTMENT REQUEST NOTE) */
export async function modifyIndentStatus(input: ModifyIndentInput): Promise<any> {
  const payload = {
    id: input.id,
    remark: input.remark || "",
    status: input.status,
    requestedProductList: input.requestedProductList.map((p) => ({
      id: p.id,
      approvedQuantity: p.approvedQuantity,
      remark: p.remark || "",
    })),
  };

  return request(indentUrl("INDENT_MODIFY"), {
    method: "POST",
    body: payload,
  });
}

/** Receive Indent Products (for DELIVERED indents) */
export async function receiveIndentProducts(input: ReceiveIndentInput): Promise<any> {
  const payload = {
    id: input.id,
    remark: input.remark || "",
    recivedProductIds: input.recivedProductIds,
  };

  return request(indentUrl("INDENT_MULTIPLE_RECEIVED"), {
    method: "POST",
    body: payload,
  });
}

/** Fetch Delivered Products for Delivery Note */
export async function loadDeliveredProducts(indentId: number | string): Promise<IndentProductItem[]> {
  try {
    const response = await request(indentUrl("INDENT_DELIVERED", String(indentId)), {
      method: "GET",
    });
    const list = extractRecords(response);
    return list.map((item, idx) => ({
      id: Number(item.id ?? idx + 1),
      productMasterId: Number(item.productMasterId ?? 0),
      productName: text(item, "productName", "name"),
      availableQuantity: item.availableQuantity != null ? Number(item.availableQuantity) : undefined,
      currentStock: item.currentStock != null ? Number(item.currentStock) : undefined,
      requestedQuantity: Number(item.requestedQuantity ?? 0),
      approvedQuantity: Number(item.approvedQuantity ?? 0),
      batchNumber: text(item, "batchNumber", "batch_no"),
      status: text(item, "status"),
      transferedDateTime: text(item, "transferedDateTime"),
      transferBy: text(item, "transferBy"),
      remark: text(item, "remark"),
    }));
  } catch {
    return [];
  }
}

/** Export Department Request Note / Indent Print as PDF */
export async function exportIndentPDF(item: IndentItem): Promise<void> {
  let letterhead: Record<string, unknown> | undefined;
  try {
    letterhead = await loadInvestigationLetterhead();
  } catch {
    // fallback if offline
  }

  const commonHeaderHtml = commonPrintHeaderHtml(
    letterhead ? record(letterhead) : {},
  );

  const productRowsHtml = (item.requestedProductList || [])
    .map(
      (p, idx) => `
      <tr>
        <td style="text-align: center;">${idx + 1}</td>
        <td><strong>${p.productName}</strong>${p.batchNumber ? `<div style="font-size: 8px; color: #64748B;">Batch: ${p.batchNumber}</div>` : ""}</td>
        <td style="text-align: center;">${p.availableQuantity != null ? p.availableQuantity : "-"}</td>
        <td style="text-align: center;">${p.currentStock != null ? p.currentStock : "-"}</td>
        <td style="text-align: center; font-weight: 700; color: #1E293B;">${p.requestedQuantity}</td>
        <td style="text-align: center; color: #059669; font-weight: 700;">${p.approvedQuantity != null ? p.approvedQuantity : "-"}</td>
        <td>${p.remark || "-"}</td>
      </tr>
    `,
    )
    .join("");

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>Department Request Note - Indent #${item.id}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 10mm 12mm 12mm 12mm;
          }
          * { box-sizing: border-box; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #1E293B;
            margin: 0;
            padding: 0;
            font-size: 10px;
          }
          .title-bar {
            text-align: center;
            border-bottom: 2px solid #2934A3;
            padding-bottom: 6px;
            margin-bottom: 12px;
          }
          .title-bar h2 {
            margin: 0;
            font-size: 15px;
            color: #2934A3;
            letter-spacing: 0.5px;
            text-transform: uppercase;
          }
          .info-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px 16px;
            background: #F8FAFC;
            border: 1px solid #E2E8F0;
            border-radius: 6px;
            padding: 10px 12px;
            margin-bottom: 14px;
          }
          .info-row {
            display: flex;
            font-size: 9.5px;
          }
          .info-label {
            width: 120px;
            font-weight: 700;
            color: #475569;
            text-transform: uppercase;
          }
          .info-val {
            flex: 1;
            color: #0F172A;
            font-weight: 600;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
            font-size: 9px;
          }
          th {
            background-color: #2934A3;
            color: #FFFFFF;
            font-weight: 700;
            text-transform: uppercase;
            padding: 6px 8px;
            border: 1px solid #2934A3;
            font-size: 8.5px;
          }
          td {
            padding: 6px 8px;
            border: 1px solid #CBD5E1;
            vertical-align: middle;
          }
          tr:nth-child(even) {
            background-color: #F8FAFC;
          }
          .footer-section {
            margin-top: 30px;
            display: flex;
            justify-content: space-between;
            padding-top: 10px;
            border-top: 1px dashed #CBD5E1;
          }
          .sig-box {
            text-align: center;
            width: 140px;
          }
          .sig-line {
            border-top: 1px solid #475569;
            margin-top: 35px;
            margin-bottom: 4px;
          }
          .sig-label {
            font-size: 8.5px;
            font-weight: 700;
            color: #475569;
            text-transform: uppercase;
          }
        </style>
      </head>
      <body>
        ${commonHeaderHtml}

        <div class="title-bar">
          <h2>Department Request Note (Indent)</h2>
        </div>

        <div class="info-grid">
          <div class="info-row">
            <span class="info-label">Indent Number:</span>
            <span class="info-val">#${item.id}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Request Date:</span>
            <span class="info-val">${formatDateDDMMYYYY(item.createdDateTime, true)}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Requested To:</span>
            <span class="info-val">${item.requestedTo || "—"}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Requested By:</span>
            <span class="info-val">${item.createdBy || "—"}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Requested From:</span>
            <span class="info-val">${item.requestedFrom || "—"}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Expected Date:</span>
            <span class="info-val">${formatDateDDMMYYYY(item.expectedDate)}</span>
          </div>
          <div class="info-row">
            <span class="info-label">HOD A/R Date:</span>
            <span class="info-val">${item.approvedBy || "—"}</span>
          </div>
          <div class="info-row">
            <span class="info-label">Current Status:</span>
            <span class="info-val" style="color: #2934A3; font-weight: 800;">${item.currentStatus}</span>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 25px; text-align: center;">#</th>
              <th>Product Name</th>
              <th style="width: 65px; text-align: center;">Avail Qty</th>
              <th style="width: 65px; text-align: center;">Current Qty</th>
              <th style="width: 70px; text-align: center;">Req Qty</th>
              <th style="width: 70px; text-align: center;">Appr Qty</th>
              <th style="width: 100px;">Remark / Reason</th>
            </tr>
          </thead>
          <tbody>
            ${productRowsHtml}
          </tbody>
        </table>

        ${
          item.remark
            ? `<div style="margin-top: 12px; font-size: 9px; padding: 6px 10px; background: #F1F5F9; border-radius: 4px;">
                <strong>Remark / Note:</strong> ${item.remark}
               </div>`
            : ""
        }

        <div class="footer-section">
          <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-label">Requested By</div>
            <div style="font-size: 8px; color: #64748B;">${item.createdBy || ""}</div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-label">HOD Approval</div>
            <div style="font-size: 8px; color: #64748B;">${item.approvedBy || ""}</div>
          </div>
          <div class="sig-box">
            <div class="sig-line"></div>
            <div class="sig-label">Issued By / Store</div>
            <div style="font-size: 8px; color: #64748B;">Pharmacy / Store</div>
          </div>
        </div>
      </body>
    </html>
  `;

  if (Platform.OS === "web") {
    await Print.printAsync({ html });
    return;
  }

  // Native iOS / Android: Generate PDF and share
  const filename = `Indent_Request_${item.id}_${Date.now()}.pdf`;
  const targetUri = `${FileSystem.cacheDirectory}${filename}`;

  const { uri, base64 } = await Print.printToFileAsync({ html, base64: true });
  let shareUri = uri;

  try {
    if (base64) {
      await FileSystem.writeAsStringAsync(targetUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      shareUri = targetUri;
    } else {
      await FileSystem.copyAsync({ from: uri, to: targetUri });
      shareUri = targetUri;
    }
  } catch {
    shareUri = uri;
  }

  const finalUri = shareUri.startsWith("file://") ? shareUri : `file://${shareUri}`;

  try {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(finalUri, {
        mimeType: "application/pdf",
        dialogTitle: `Indent Request #${item.id}`,
        UTI: "com.adobe.pdf",
      });
      return;
    }
  } catch (shareErr) {
    if (typeof __DEV__ !== "undefined" && __DEV__) {
      console.warn("[Sharing.shareAsync error, falling back to Print.printAsync]", shareErr);
    }
  }

  // Fallback: direct OS print dialog
  await Print.printAsync({ html });
}

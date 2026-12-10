export type IndentStatus =
  | "ALL"
  | "REQUESTED"
  | "APPROVED"
  | "DELIVERED"
  | "RECIEVED"
  | "PENDING"
  | "READY TO TRANSFER";

export interface IndentProductItem {
  id: number;
  productMasterId: number;
  productName: string;
  availableQuantity?: number;
  currentStock?: number;
  requestedQuantity: number;
  approvedQuantity?: number;
  batchNumber?: string;
  status?: string;
  transferedDateTime?: string;
  transferBy?: string;
  Businessreason?: string;
  remark?: string;
  expectedDate?: string;
  viewExpectedDate?: string;
}

export interface IndentItem {
  id: number;
  currentStatus: string;
  createdDateTime: string;
  createdBy: string;
  requestedFrom: string;
  requestedTo: string;
  expectedDate: string;
  approvedBy?: string;
  approvedDateTime?: string;
  remark?: string;
  handoverTo?: string;
  requestedProductList: IndentProductItem[];
  raw?: Record<string, unknown>;
}

export interface IndentLocationOption {
  id: number;
  locationId: number;
  name: string;
  type: "warehouse" | "retailer" | "DEPARTMENT" | string;
}

export interface MasterLocationOption {
  id: number;
  name: string;
  code?: string;
}

export interface IndentProductOption {
  id: number;
  productName: string;
  productMasterId?: number;
  availableQuantity?: number;
  currentStock?: number;
  unit?: string;
  saltName?: string;
}

export interface CreateIndentInput {
  requestFromId: number; // Destination location (e.g. OPD PHARMACY / Retailer)
  requestedById: number; // Source location (e.g. IPD PHARMACY / Warehouse)
  requestType: "WTR" | "RTR" | "RTD";
  expectedDate: string; // YYYY-MM-DD
  products: {
    productMasterId: number;
    productName: string;
    quantity: number;
    remark?: string;
    expectedDate?: string;
  }[];
}

export interface ModifyIndentInput {
  id: number;
  status: "APPROVED" | "REJECTED";
  remark?: string;
  requestedProductList: {
    id: number;
    approvedQuantity: number;
    remark?: string;
  }[];
}

export interface ReceiveIndentInput {
  id: number;
  remark?: string;
  recivedProductIds: number[];
}

export interface IndentAccessInfo {
  allow_indent_approve: boolean;
  sclyte_Indent_Module: boolean;
  userJobTitle: string;
  userId: string;
  numericUserId: string;
  isAdmin: boolean;
  canApprove: boolean;
}


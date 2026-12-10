import { hosts } from "./api";

export const indentPaths = {
  // Indent Dashboard & Management
  INDENT_FETCH: "/inventory/indent/fetch",
  INDENT_MANAGE: "/inventory/indent/manage",
  INDENT_MODIFY: "/inventory/indent/modify",
  INDENT_CURRENT_STOCK: "/inventory/indent/current/stock",
  INDENT_DELIVERED: "/inventory/indent/fetch/delivered/",
  INDENT_RECEIVED: "/inventory/indent/recieved/",
  INDENT_MULTIPLE_RECEIVED: "/inventory/indent/multiplerecieved",

  // Master & Locations
  USER_WISE_LOCATION: "/inventory/location/userWise",
  PRODUCT_SEARCH: "/inventory/productmaster/getproductlist",
  WAREHOUSE_LIST: "/master/inventory/warehouse/get",
  RETAILER_LIST: "/master/retailer/fetch",
  PRODUCT_FETCH: "/inventory/stock/fetch/product",
};

export function indentUrl(pathKey: keyof typeof indentPaths, suffix = ""): string {
  const path = indentPaths[pathKey];
  return hosts.main + path + suffix;
}


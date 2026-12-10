import { endpoints } from "../config/api";
import {
  assertSessionGeneration,
  getSessionGeneration,
  getUserInformation,
  request,
  setUserInformation,
} from "./client";
import { record, text, type RecordData } from "./contracts";

let userInformationFlight:
  { generation: number; promise: Promise<RecordData> } | undefined;

export function refreshUserInformation(): Promise<RecordData> {
  const generation = getSessionGeneration();
  if (userInformationFlight?.generation === generation)
    return userInformationFlight.promise;
  const promise = (async () => {
    const response = await request(endpoints.user);
    assertSessionGeneration(generation);
    const information = record(response);
    if (!Object.keys(information).length)
      throw new Error("User information response was empty. Please retry.");
    await setUserInformation(information, generation);
    return information;
  })();
  userInformationFlight = { generation, promise };
  void promise
    .finally(() => {
      if (userInformationFlight?.promise === promise)
        userInformationFlight = undefined;
    })
    .catch(() => {});
  return promise;
}

export async function ensureUserInformation(): Promise<RecordData> {
  return getUserInformation() ?? refreshUserInformation();
}

export function employeeProfileFromUserInformation(
  information: RecordData,
): RecordData {
  const queue = [information];
  for (let depth = 0; queue.length && depth < 6; depth++) {
    const level = queue.splice(0);
    for (const candidate of level) {
      if (text(candidate, "empId", "employeeId", "employee_id", "emp_id"))
        return candidate;
      for (const key of [
        "data",
        "userInformation",
        "user_information",
        "profile",
        "userDetails",
      ]) {
        const nested = record(candidate[key]);
        if (Object.keys(nested).length) queue.push(nested);
      }
    }
  }
  return record(information.data ?? information);
}

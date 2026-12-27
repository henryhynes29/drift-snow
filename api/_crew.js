// Who can do which job. Used by both the app and the server, so they always agree.
//
// Two kinds of drivers:
//   plow  — has a plow truck (or anything else). Works exactly as it always has.
//   hand  — a snowblower and/or shovel and NO plow truck. Only sees sidewalks and car
//           dig-outs, and can't take a job until DRIFT approves their license.
export const HAND_TOOLS = ["Snowblower", "Snowblower / shovel"];
export const HAND_JOBS = ["sidewalk", "digout"];
const TOOL_FOR = { driveway: "Plow truck", sidewalk: "Snowblower", digout: "Snowblower / shovel", jumpstart: "Roadside kit" };

export const isHandCrew = (tools) => Array.isArray(tools) && !tools.includes("Plow truck") && tools.some((t) => HAND_TOOLS.includes(t));

// Can this gear do this job? (No gear listed = everything, as before.)
export function canDo(tools, jobType = "driveway", tool) {
  if (!tools?.length) return true;
  if (isHandCrew(tools) && HAND_JOBS.includes(jobType)) return true; // a shovel or a blower can clear either
  return tools.includes(tool || TOOL_FOR[jobType] || "Plow truck");
}

// docs: driver_documents rows, newest first. Drivers who signed up the regular way have a
// registration on file and were never held for approval, so they aren't held now either.
export const handCrewReady = (docs = []) => docs.some((d) => d.kind === "registration") || docs.find((d) => d.kind === "license")?.status === "approved";

// Shown to customers and in the owner lists where a plow driver's truck would be.
export const handLabel = (tools = []) => {
  const b = tools.includes(HAND_TOOLS[0]), s = tools.includes(HAND_TOOLS[1]);
  return b && s ? "Snowblower and shovel" : b ? "Snowblower" : "Shovel";
};

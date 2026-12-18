export function toDbStatus(uiStatus) {
  const s = String(uiStatus || "").toLowerCase().replace(/[\s_-]+/g, "");
  if (s === "completed" || s === "watched" || s === "finished") return "Completed";
  if (
    s === "currentlywatching" ||
    s === "currentlyreading" ||
    s === "inprogress" ||
    s === "watching" ||
    s === "reading"
  ) {
    return "In Progress";
  }
  return "Planned";
}

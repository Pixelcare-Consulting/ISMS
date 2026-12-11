/** Appended to a notification `type` when it reports something that failed. */
export const ERROR_NOTIFICATION_SUFFIX = ":error";

export function isErrorNotification(item: { type: string; title: string }): boolean {
  return (
    item.type.endsWith(ERROR_NOTIFICATION_SUFFIX) ||
    // Failed SAP checks saved before the suffix existed.
    item.title.endsWith("Could not check SAP")
  );
}

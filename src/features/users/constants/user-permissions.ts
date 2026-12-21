/** Opens Settings → Users (list, add, edit, delete). */
export const USERS_MANAGE = "users.manage";
/**
 * Reset session button (Users and Site Traffic). Checked on its own: Manage users does not
 * unlock it, so unticking it in Settings → Roles always removes the button.
 */
export const USERS_RESET_SESSION = "users.reset_session";
/** Enable / Disable account button on Users. Checked on its own, like Reset session. */
export const USERS_ENABLE_ACCOUNT = "users.enable_account";

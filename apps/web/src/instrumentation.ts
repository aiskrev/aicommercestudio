/** Runs once when the server starts. The refresh waits for the server to listen, so it must not be awaited here. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { refreshSwitchedPages } = await import("@/lib/switch-refresh");
  void refreshSwitchedPages();
}

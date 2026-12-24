/**
 * Server bootstrap: applies pending SQL migrations and seeds baseline data when
 * the database is empty, so any environment (local, staging, Vercel) comes up
 * consistent without a manual step. Failures are logged, never swallowed silently.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { ensureReady } = await import("@/db/migrate");
    await ensureReady();
  } catch (error) {
    console.error("[rjnx:instrumentation] database bootstrap failed", error);
  }
}

export const onRequestError = async (error: unknown) => {
  console.error("[rjnx:request-error]", error);
};

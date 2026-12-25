/**
 * Pure password policy helpers. Kept free of Node built-ins so client
 * components can import them without pulling `node:crypto` into the bundle.
 */

/** Password policy: >= 10 chars, upper, lower, digit, symbol. */
export function passwordIssues(password: string): string[] {
  const issues: string[] = [];
  if (password.length < 10) issues.push("at least 10 characters");
  if (!/[A-Z]/.test(password)) issues.push("one uppercase letter");
  if (!/[a-z]/.test(password)) issues.push("one lowercase letter");
  if (!/[0-9]/.test(password)) issues.push("one number");
  if (!/[^A-Za-z0-9]/.test(password)) issues.push("one symbol");
  return issues;
}

export function passwordStrength(password: string): number {
  let score = 0;
  if (password.length >= 10) score += 25;
  if (password.length >= 16) score += 15;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 20;
  if (/[0-9]/.test(password)) score += 20;
  if (/[^A-Za-z0-9]/.test(password)) score += 20;
  return Math.min(100, score);
}

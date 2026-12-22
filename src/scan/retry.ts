export interface FailedTest {
  target: string;
  suite: string;
  testCase: string;
  onlyTestingArg: string;
}

export function parseFailedTests(output: string): FailedTest[] {
  const results: FailedTest[] = [];
  // Strip ANSI color codes
  const clean = output.replace(/\x1b\[[0-9;]*m/g, "");

  // Look for "Failing tests:" section
  const failingMatch = clean.match(/Failing tests:\s*\n([\s\S]*?)(?:\n\n|\n\*\*|$)/);
  if (!failingMatch) return results;

  const lines = failingMatch[1].split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("*")) continue;

    // Format: -[TestSuite testMethod] or TestTarget.TestSuite/testMethod
    const bracketMatch = trimmed.match(/-\[(\w+)\s+(\w+)\]/);
    if (bracketMatch) {
      results.push({
        target: "",
        suite: bracketMatch[1],
        testCase: bracketMatch[2],
        onlyTestingArg: `${bracketMatch[1]}/${bracketMatch[2]}`,
      });
      continue;
    }

    const slashMatch = trimmed.match(/^(\w+)\.(\w+)\/(\w+)$/);
    if (slashMatch) {
      results.push({
        target: slashMatch[1],
        suite: slashMatch[2],
        testCase: slashMatch[3],
        onlyTestingArg: `${slashMatch[1]}/${slashMatch[2]}/${slashMatch[3]}`,
      });
    }
  }

  return results;
}

import { describe, it, expect } from "vitest";
import { parseFailedTests } from "../../src/scan/retry.js";

describe("parseFailedTests", () => {
  it("parses Objective-C style failures", () => {
    const output = `
Testing started
Failing tests:
  -[MyTestSuite testLogin]
  -[MyTestSuite testLogout]

** TEST FAILED **
`;
    const failures = parseFailedTests(output);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toEqual({
      target: "",
      suite: "MyTestSuite",
      testCase: "testLogin",
      onlyTestingArg: "MyTestSuite/testLogin",
    });
    expect(failures[1].testCase).toBe("testLogout");
  });

  it("parses Swift-style failures (Target.Suite/method)", () => {
    const output = `
Failing tests:
  MyAppTests.LoginTests/testInvalidEmail
  MyAppTests.LoginTests/testEmptyPassword
`;
    const failures = parseFailedTests(output);
    expect(failures).toHaveLength(2);
    expect(failures[0]).toEqual({
      target: "MyAppTests",
      suite: "LoginTests",
      testCase: "testInvalidEmail",
      onlyTestingArg: "MyAppTests/LoginTests/testInvalidEmail",
    });
  });

  it("strips ANSI color codes", () => {
    const output = "\x1b[31mFailing tests:\x1b[0m\n  -[TestSuite testFoo]\n";
    const failures = parseFailedTests(output);
    expect(failures).toHaveLength(1);
    expect(failures[0].testCase).toBe("testFoo");
  });

  it("returns empty array when no failures found", () => {
    const output = "All tests passed.\n** TEST SUCCEEDED **\n";
    expect(parseFailedTests(output)).toHaveLength(0);
  });

  it("returns empty array for empty string", () => {
    expect(parseFailedTests("")).toHaveLength(0);
  });

  it("handles mixed failure formats", () => {
    const output = `
Failing tests:
  -[ObjCTests testOne]
  SwiftTarget.SwiftTests/testTwo

** TEST FAILED **
`;
    const failures = parseFailedTests(output);
    expect(failures).toHaveLength(2);
    expect(failures[0].suite).toBe("ObjCTests");
    expect(failures[1].target).toBe("SwiftTarget");
  });

  it("skips lines starting with * in failing section", () => {
    const output = `
Failing tests:
  -[TestSuite testA]
** BUILD FAILED **
`;
    const failures = parseFailedTests(output);
    expect(failures).toHaveLength(1);
    expect(failures[0].testCase).toBe("testA");
  });

  it("stops parsing at double newline (section boundary)", () => {
    // The regex stops at \n\n, so only tests before the first blank line are captured
    const output = `
Failing tests:
  -[TestSuite testA]

  -[TestSuite testB]

** TEST FAILED **
`;
    const failures = parseFailedTests(output);
    // Only testA is captured because \n\n terminates the match
    expect(failures).toHaveLength(1);
    expect(failures[0].testCase).toBe("testA");
  });

  it("generates correct onlyTestingArg for ObjC style", () => {
    const output = "Failing tests:\n  -[AuthTests testTokenRefresh]\n";
    const failures = parseFailedTests(output);
    expect(failures[0].onlyTestingArg).toBe("AuthTests/testTokenRefresh");
  });

  it("generates correct onlyTestingArg for Swift style", () => {
    const output = "Failing tests:\n  MyTarget.AuthTests/testTokenRefresh\n";
    const failures = parseFailedTests(output);
    expect(failures[0].onlyTestingArg).toBe("MyTarget/AuthTests/testTokenRefresh");
  });

  it("handles complex ANSI sequences", () => {
    const output = "\x1b[1;33mFailing tests:\x1b[0m\n  \x1b[31m-[Tests testA]\x1b[0m\n\n";
    const failures = parseFailedTests(output);
    expect(failures).toHaveLength(1);
  });

  it("handles output with no Failing tests section", () => {
    const output = `
Build target MyApp
Compile Swift...
Link MyApp
** BUILD SUCCEEDED **
`;
    expect(parseFailedTests(output)).toHaveLength(0);
  });

  it("ignores lines that do not match any failure pattern", () => {
    const output = `
Failing tests:
  some random text
  -[Suite testA]
  another line that doesn't match
  Target.Suite/testB

`;
    const failures = parseFailedTests(output);
    expect(failures).toHaveLength(2);
    expect(failures[0].testCase).toBe("testA");
    expect(failures[1].testCase).toBe("testB");
  });
});

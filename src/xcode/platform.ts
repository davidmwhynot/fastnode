export function requireMacOS(feature: string): void {
  if (process.platform !== "darwin") {
    throw new Error(
      `${feature} requires macOS. This operation uses Xcode command-line tools ` +
      `which are not available on ${process.platform}.`
    );
  }
}

export function isMacOS(): boolean {
  return process.platform === "darwin";
}

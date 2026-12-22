import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readdir, stat } from "node:fs/promises";
import { join, extname, basename } from "node:path";
import { detectDeviceFromDimensions, detectDeviceFromFilename, type DeviceFrame } from "./devices.js";

export { DEVICE_FRAMES, detectDeviceFromDimensions, detectDeviceFromFilename } from "./devices.js";
export type { DeviceFrame } from "./devices.js";

const execFileAsync = promisify(execFile);

export interface FrameitOptions {
  screenshotsPath: string;
  outputPath?: string;
  forceDeviceType?: string;
  useDeviceOuterShadow?: boolean;
  whiteBackground?: boolean;
}

export async function frameScreenshots(options: FrameitOptions): Promise<void> {
  const inputDir = options.screenshotsPath;
  const outputDir = options.outputPath ?? inputDir;

  const entries = await readdir(inputDir);
  const imageFiles = entries.filter((f) =>
    [".png", ".jpg", ".jpeg"].includes(extname(f).toLowerCase()) &&
    !f.includes("_framed")
  );

  for (const file of imageFiles) {
    const filePath = join(inputDir, file);
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) continue;

    // Detect device from filename or dimensions
    let device = detectDeviceFromFilename(file);
    if (!device) {
      const dims = await getImageDimensions(filePath);
      if (dims) {
        device = detectDeviceFromDimensions(dims.width, dims.height);
      }
    }

    if (!device) continue;

    // Frame the screenshot using ImageMagick
    const outputFile = join(
      outputDir,
      basename(file, extname(file)) + "_framed.png"
    );

    try {
      await compositeScreenshot(filePath, device, outputFile, options);
    } catch {
      // ImageMagick may not be installed — skip gracefully
    }
  }
}

async function getImageDimensions(
  filePath: string
): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await execFileAsync("identify", ["-format", "%wx%h", filePath]);
    const [w, h] = stdout.trim().split("x").map(Number);
    if (w && h) return { width: w, height: h };
  } catch {
    // ImageMagick not available
  }
  return null;
}

async function compositeScreenshot(
  screenshotPath: string,
  device: DeviceFrame,
  outputPath: string,
  options: FrameitOptions
): Promise<void> {
  // Create a canvas of the device frame size, composite the screenshot at the offset
  const bgColor = options.whiteBackground ? "white" : "none";

  const args = [
    "-size", `${device.width}x${device.height}`,
    `xc:${bgColor}`,
    screenshotPath,
    "-geometry", `${device.screenWidth}x${device.screenHeight}+${device.screenOffsetX}+${device.screenOffsetY}`,
    "-composite",
    outputPath,
  ];

  await execFileAsync("convert", args);
}

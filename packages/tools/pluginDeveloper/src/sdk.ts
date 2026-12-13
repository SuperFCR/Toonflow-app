import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lstat, readFile } from "@toonflow/file";
import { z } from "zod";
import { fullSdkVersion as version } from "../package.json";

const maxArchiveBytes = 64 * 1024 * 1024;
const maxUnpackedBytes = 256 * 1024 * 1024;
const maxFileCount = 50000;
const target = process.platform === "win32" ? "Windows" : process.platform === "darwin" ? "Macos" : process.platform === "linux" ? "Linux" : undefined;
const architecture = process.arch === "x64" ? "X64" : process.arch === "arm64" ? "Arm64" : undefined;
const archiveName = `sdk${target}${architecture}.tar.zst`;
const toolDirectory = dirname(fileURLToPath(import.meta.url));
const resourcesDirectory = import.meta.url.endsWith(".ts") ? resolve(toolDirectory, "../build/cache")
  : join(toolDirectory, "pluginResources");
const cacheDirectory = join(resourcesDirectory, "pluginDeveloper", `sdk${version.replaceAll(".", "v")}`, `${target?.[0]?.toLowerCase()}${target?.slice(1)}${architecture}`);
const manifestSchema = z.strictObject({
  version: z.literal(version),
  platform: z.literal(process.platform),
  arch: z.literal(process.arch),
  file: z.literal(archiveName),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  size: z.number().int().positive().max(maxArchiveBytes),
  unpackedSize: z.number().int().positive().max(maxUnpackedBytes),
  fileCount: z.number().int().positive().max(maxFileCount),
});
type SdkManifest = z.infer<typeof manifestSchema>;

async function readManifest(path: string) {
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; });
  if (!info?.isFile() || info.size > 16384) return;
  const bytes = await readFile(path);
  if (bytes.byteLength > 16384) return;
  let input: unknown;
  try { input = JSON.parse(bytes.toString("utf8")); } catch { return; }
  const parsed = manifestSchema.safeParse(input);
  return parsed.success ? parsed.data : undefined;
}

async function isReady(directory: string, manifest: SdkManifest) {
  const saved = await readManifest(join(directory, "sdkManifest.json"));
  if (!saved || JSON.stringify(saved) !== JSON.stringify(manifest)) return false;
  const entries = await Promise.all([directory, join(directory, "pluginBuild.js"), join(directory, "node_modules")]
    .map(path => lstat(path).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; })));
  return entries.every(entry => entry && !entry.isSymbolicLink()) && entries[0]!.isDirectory() && entries[1]!.isFile() && entries[2]!.isDirectory();
}

export async function ensureSdk(signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  if (!target || !architecture) throw new Error("插件开发 SDK 仅支持 Windows、macOS、Linux 的 x64/arm64 平台");
  const markerPath = join(cacheDirectory, "current.json");
  const current = await readManifest(markerPath);
  if (current && await isReady(join(cacheDirectory, current.sha256), current)) return join(cacheDirectory, current.sha256);
  throw new Error("未配置本地完整 SDK 缓存");
}

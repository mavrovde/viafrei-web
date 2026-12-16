/**
 * Owner 2026-12-16: more API cache memory, with no risk of the pod's OOM kill. The cache's share lives inside the V8
 * heap, and the heap an explicit `--max-old-space-size` fixes must leave `WEB_POD_MEMORY_HEADROOM_FRACTION` of the
 * container's memory limit free, or the process refuses to start (prod: 256 + 24 MiB of 512 MiB, 0.55).
 */
import { describe, expect, it } from "vitest";
import { checkPodMemory, containerMemoryLimitOf, explicitHeapBytesOf, POD_MEMORY_HEADROOM } from "../src/lib/heap-budget.js";
import { SETTING_SPECS } from "../src/lib/settings.js";

const MiB = 1024 * 1024;

describe("the heap an explicit old space fixes", () => {
  it("is the old space and three semi-spaces, from NODE_OPTIONS or the command line; null without the flag", () => {
    expect(explicitHeapBytesOf([], "--max-old-space-size=256 --max-semi-space-size=8")).toBe((256 + 24) * MiB);
    expect(explicitHeapBytesOf(["--max-old-space-size", "96"], undefined)).toBe((96 + 3 * 32) * MiB);
    expect(explicitHeapBytesOf(["--max_old_space_size=128", "--max-semi-space-size=16"], "")).toBe((128 + 48) * MiB);
    expect(explicitHeapBytesOf([], "--max-semi-space-size=8")).toBeNull();
    expect(explicitHeapBytesOf([], undefined)).toBeNull();
  });
});

describe("the container's memory limit", () => {
  it("reads cgroup v2, else v1; none for 'max', a v1 'unlimited' or no file", () => {
    const files = (m: Record<string, string>) => (p: string): string | null => m[p] ?? null;
    expect(containerMemoryLimitOf(files({ "/sys/fs/cgroup/memory.max": "536870912\n" }))).toBe(512 * MiB);
    expect(containerMemoryLimitOf(files({ "/sys/fs/cgroup/memory.max": "max\n", "/sys/fs/cgroup/memory/memory.limit_in_bytes": "268435456" }))).toBe(256 * MiB);
    expect(containerMemoryLimitOf(files({ "/sys/fs/cgroup/memory/memory.limit_in_bytes": "9223372036854771712" }))).toBeNull();
    expect(containerMemoryLimitOf(files({ "/sys/fs/cgroup/memory.max": "max" }))).toBeNull();
    expect(containerMemoryLimitOf(files({}))).toBeNull();
  });
});

describe("checkPodMemory", () => {
  it("passes prod's heap in prod's pod; refuses a heap past (1 - headroom) of the limit", () => {
    expect(POD_MEMORY_HEADROOM).toBe(SETTING_SPECS.podMemoryHeadroomFraction.def);
    expect(POD_MEMORY_HEADROOM).toBe(0.3);
    expect(() => checkPodMemory((256 + 24) * MiB, 512 * MiB)).not.toThrow();
    // exactly at the bound passes, a byte past it is refused, naming both figures
    expect(() => checkPodMemory(700, 1000)).not.toThrow();
    expect(() => checkPodMemory(701, 1000)).toThrow(/the V8 heap \(701 bytes\) must leave 0.3 of the container's memory limit \(1000 bytes\) free/u);
    expect(() => checkPodMemory((448 + 24) * MiB, 512 * MiB, 0.05)).not.toThrow();
    expect(() => checkPodMemory((448 + 24) * MiB, 512 * MiB, 0.1)).toThrow();
  });

  it("checks nothing without an explicit heap or without a limit", () => {
    expect(() => checkPodMemory(null, 1)).not.toThrow();
    expect(() => checkPodMemory(10 ** 12, null)).not.toThrow();
  });
});

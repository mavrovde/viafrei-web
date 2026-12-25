import { describe, expect, it } from "vitest";
import { toolPath } from "../scripts/tool-path.js";

describe("the scripts run git and gh by their full path", () => {
  it("takes the system's own folder first, then the others in order", () => {
    expect(toolPath("git", () => true)).toBe("/usr/bin/git");
    expect(toolPath("gh", (p) => p.startsWith("/opt/homebrew/"))).toBe("/opt/homebrew/bin/gh");
  });
  it("says where it looked when the tool is nowhere", () => {
    expect(() => toolPath("gh", () => false)).toThrow("gh is in none of /usr/bin, /usr/local/bin, /opt/homebrew/bin");
  });
});

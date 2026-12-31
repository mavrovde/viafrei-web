/** The step `publish-assets` as a process of its own, as the server's entry runs it: without the adapter, which only a build has. */
import { publishStep } from "../../src/server/publish-assets.js";

await publishStep(process.env, process.env["OWN_DIR"] ?? "");
process.exit(0);

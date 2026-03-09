import { Command } from "commander";
import { readFileSync } from "node:fs";
import { verifyBundle } from "trustbundle";
import type { TrustBundle } from "trustbundle";

export const verifyCommand = new Command("verify")
  .description("Verify a trust bundle's integrity via digest re-computation")
  .argument("<bundle>", "Path to trust bundle JSON file")
  .option("-q, --quiet", "Print only valid/invalid (for CI)")
  .option("--json", "Output full verification result as JSON")
  .action((bundlePath: string, opts: { quiet?: boolean; json?: boolean }) => {
    let raw: string;
    try {
      raw = readFileSync(bundlePath, "utf-8");
    } catch {
      console.error(`Error: Cannot read file '${bundlePath}'`);
      process.exit(2);
    }

    let bundle: TrustBundle;
    try {
      bundle = JSON.parse(raw) as TrustBundle;
    } catch {
      console.error(`Error: '${bundlePath}' is not valid JSON`);
      process.exit(2);
    }

    const result = verifyBundle(bundle);

    if (opts.quiet) {
      console.log(result.valid ? "valid" : "invalid");
    } else if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      // Human-readable output
      const status = result.valid ? "\x1b[32m✓ valid\x1b[0m" : "\x1b[31m✗ invalid\x1b[0m";
      console.log(`Bundle:     ${result.bundle_id}`);
      console.log(`Events:     ${result.event_count}`);
      console.log(`Algorithm:  ${result.digest_algorithm}`);
      console.log(`Status:     ${status}`);
      if (!result.valid && result.reason) {
        console.log(`Reason:     ${result.reason}`);
      }
    }

    process.exit(result.valid ? 0 : 1);
  });

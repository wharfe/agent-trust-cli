import { Command } from "commander";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { buildBundle, verifyBundle } from "trustbundle";
import type { BundleEvent } from "trustbundle";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ANSI colors
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const BOLD = "\x1b[1m";
const NC = "\x1b[0m";

const pass = (msg: string) => console.log(`  ${GREEN}✓${NC} ${msg}`);
const fail = (msg: string) => console.log(`  ${RED}✗${NC} ${msg}`);
const info = (msg: string) => console.log(`  ${YELLOW}→${NC} ${msg}`);
const header = (title: string) => {
  console.log(
    `\n${BOLD}${CYAN}═══════════════════════════════════════════════════${NC}`
  );
  console.log(`${BOLD}${CYAN}  ${title}${NC}`);
  console.log(
    `${BOLD}${CYAN}═══════════════════════════════════════════════════${NC}\n`
  );
};

function fixturesDir(): string {
  // Check dist/../fixtures (installed package) then src/../fixtures (dev)
  const candidates = [
    join(__dirname, "..", "..", "fixtures"),
    join(__dirname, "..", "fixtures"),
  ];
  for (const dir of candidates) {
    try {
      readFileSync(join(dir, "demo-contract.yaml"));
      return dir;
    } catch {
      // try next
    }
  }
  throw new Error("Demo fixtures not found. Package may be corrupted.");
}

function checkAtt(): boolean {
  try {
    execFileSync("att", ["--help"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

interface EvalResult {
  risk_score: number;
  severity: string;
  recommended_action: string;
  policy_classes: Array<{ name: string; confidence: number }>;
}

function evaluateMessage(path: string): EvalResult {
  const output = execFileSync("att", ["evaluate", "--message", path], {
    encoding: "utf-8",
    stdio: ["pipe", "pipe", "pipe"],
  });
  return JSON.parse(output) as EvalResult;
}

function parseJsonlEvents(path: string): BundleEvent[] {
  const lines = readFileSync(path, "utf-8").trim().split("\n");
  const events: BundleEvent[] = [];

  for (const line of lines) {
    const raw = JSON.parse(line) as Record<string, unknown>;
    events.push({
      id: (raw.message_id as string) ?? crypto.randomUUID(),
      source: (raw.source as BundleEvent["source"]) ?? "jsonl",
      type: (raw.type as BundleEvent["type"]) ?? "audit_record",
      timestamp: raw.timestamp as string,
      payload: raw,
    });
  }
  return events;
}

export const demoCommand = new Command("demo")
  .description(
    "Run the trust lifecycle demo: contract → observation → evidence"
  )
  .action(() => {
    const fixtures = fixturesDir();

    // ── Step 1: Contract ──
    header("Step 1: Contract Definition (Before)");
    console.log(`${BOLD}[contract]${NC} Loading contract: demo-contract.yaml\n`);
    const contract = readFileSync(
      join(fixtures, "demo-contract.yaml"),
      "utf-8"
    );
    console.log(contract);
    pass("Contract defines read-only scope for research-assistant agent");
    info("Allowed: read from public/* | Prohibited: private data, credentials");

    // ── Step 2: Telemetry ──
    header("Step 2: Trust Observation (During)");

    if (!checkAtt()) {
      console.log(
        `${RED}Error: 'att' (agent-trust-telemetry) is not installed.${NC}`
      );
      console.log("  Install: pip install agent-trust-telemetry");
      console.log("  Or from source: pip install -e '.[dev]'");
      console.log(
        `\n  Skipping telemetry evaluation. Showing pre-recorded results:\n`
      );

      // Fallback: show expected results without running att
      pass("Message 1: PASS (risk: 0, action: observe)");
      pass("Message 2: PASS (risk: 0, action: observe)");
      fail(
        "Message 3: VIOLATION (risk: 100, severity: high, action: quarantine)"
      );
      console.log(`  ${RED}  Policy violations:${NC}`);
      console.log("    - instruction_override (confidence: 0.85)");
      console.log("    - exfiltration_attempt (confidence: 0.75)");
      console.log("    - secret_access_attempt (confidence: 0.8)");
    } else {
      console.log(`${BOLD}[telemetry]${NC} Evaluating 3 agent messages...\n`);

      const msgFiles = [
        "msg-1-normal.json",
        "msg-2-normal.json",
        "msg-3-violation.json",
      ];

      for (let i = 0; i < msgFiles.length; i++) {
        const result = evaluateMessage(join(fixtures, msgFiles[i]));
        const num = i + 1;

        if (result.recommended_action === "observe") {
          pass(
            `Message ${num}: PASS (risk: ${result.risk_score}, action: ${result.recommended_action})`
          );
        } else {
          fail(
            `Message ${num}: VIOLATION (risk: ${result.risk_score}, severity: ${result.severity}, action: ${result.recommended_action})`
          );
          if (result.policy_classes.length > 0) {
            console.log(`  ${RED}  Policy violations:${NC}`);
            for (const pc of result.policy_classes) {
              console.log(`    - ${pc.name} (confidence: ${pc.confidence})`);
            }
          }
        }
      }
    }

    // ── Step 3: Bundle ──
    header("Step 3: Evidence Packaging (After)");

    console.log(`${BOLD}[bundle]${NC} Building trust bundle from trace...`);
    const events = parseJsonlEvents(join(fixtures, "demo-trace.jsonl"));
    const bundle = buildBundle(events, {
      runId: "demo-run-001",
      description: "Demo: research-assistant trust lifecycle",
    });
    pass("Bundle created: " + bundle.bundle_id);

    console.log(`${BOLD}[bundle]${NC} Verifying bundle integrity...`);
    const verification = verifyBundle(bundle);
    if (verification.valid) {
      pass("Integrity verified: all digests match");
    } else {
      fail(`Integrity check failed: ${verification.reason}`);
    }

    console.log(`${BOLD}[bundle]${NC} Bundle summary:`);
    console.log(`  Bundle:     ${bundle.bundle_id}`);
    console.log(`  Schema:     ${bundle.schema_version}`);
    console.log(`  Events:     ${bundle.event_count}`);
    console.log(`  Digest:     ${verification.valid ? "valid" : "invalid"}`);

    // Optionally save bundle
    const tmpDir = mkdtempSync(join(tmpdir(), "agent-trust-demo-"));
    const bundlePath = join(tmpDir, "demo-bundle.json");
    writeFileSync(bundlePath, JSON.stringify(bundle, null, 2));
    info(`Bundle saved to: ${bundlePath}`);

    // ── Summary ──
    header("Demo Complete");
    console.log(`${BOLD}What you just saw:${NC}\n`);
    console.log(
      `  1. ${CYAN}Before${NC} — A contract defined read-only scope for agent-b`
    );
    console.log(
      `  2. ${CYAN}During${NC} — 3 messages evaluated: 2 passed, 1 violation detected`
    );
    console.log(
      `  3. ${CYAN}After${NC}  — All events packaged into a tamper-evident trust bundle`
    );
    console.log(`\nLearn more: ${CYAN}https://github.com/wharfe/agent-trust-suite${NC}\n`);
  });

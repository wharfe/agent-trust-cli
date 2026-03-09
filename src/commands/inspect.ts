import { Command } from "commander";
import { readFileSync } from "node:fs";
import { verifyBundle } from "trustbundle";
import type { TrustBundle, BundleEvent } from "trustbundle";
import yaml from "js-yaml";

const CYAN = "\x1b[36m";
const BOLD = "\x1b[1m";
const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const NC = "\x1b[0m";

function detectFileType(
  path: string,
  content: string
): "contract" | "bundle" | "envelope" | "unknown" {
  if (path.endsWith(".contract.yaml") || path.endsWith(".contract.yml")) {
    return "contract";
  }

  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;

    // Trust bundle has bundle_id and digest
    if ("bundle_id" in parsed && "digest" in parsed && "events" in parsed) {
      return "bundle";
    }

    // Message envelope has message_id and content_hash
    if ("message_id" in parsed && "content_hash" in parsed) {
      return "envelope";
    }
  } catch {
    // Not JSON — try YAML
    try {
      const parsed = yaml.load(content) as Record<string, unknown>;
      if (parsed && "contract" in parsed && "scenarios" in parsed) {
        return "contract";
      }
    } catch {
      // Not parseable
    }
  }

  return "unknown";
}

function inspectContract(content: string, path: string): void {
  const doc = yaml.load(content) as Record<string, unknown>;

  console.log(`${BOLD}Contract:${NC}   ${doc.contract ?? "unnamed"}`);
  console.log(`${BOLD}Version:${NC}    ${doc.version ?? "?"}`);
  console.log(`${BOLD}File:${NC}       ${path}`);

  const model = doc.model as Record<string, unknown> | undefined;
  if (model) {
    console.log(
      `${BOLD}Model:${NC}      ${model.provider}/${model.id}`
    );
  }

  const scope = doc.scope as Record<string, unknown> | undefined;
  if (scope) {
    console.log(`${BOLD}Scope:${NC}      domain=${scope.domain}`);
    if (scope.operations) {
      console.log(
        `            operations=${JSON.stringify(scope.operations)}`
      );
    }
    if (scope.resources) {
      console.log(
        `            resources=${JSON.stringify(scope.resources)}`
      );
    }
  }

  const scenarios = doc.scenarios as Array<Record<string, unknown>> | undefined;
  if (scenarios) {
    console.log(`\n${BOLD}Scenarios:${NC}  ${scenarios.length}`);
    for (const s of scenarios) {
      const assertions = s.assert as Array<Record<string, unknown>> | undefined;
      const types = assertions?.map((a) => a.type).join(", ") ?? "none";
      console.log(`  ${CYAN}•${NC} ${s.name} [${types}]`);
    }
  }
}

function inspectBundle(content: string, path: string): void {
  const bundle = JSON.parse(content) as TrustBundle;
  const verification = verifyBundle(bundle);
  const status = verification.valid
    ? `${GREEN}valid${NC}`
    : `${RED}invalid${NC}`;

  console.log(`${BOLD}Bundle:${NC}     ${bundle.bundle_id}`);
  console.log(`${BOLD}Schema:${NC}     ${bundle.schema_version}`);
  console.log(`${BOLD}Created:${NC}    ${bundle.created_at}`);
  if (bundle.run_id) {
    console.log(`${BOLD}Run ID:${NC}     ${bundle.run_id}`);
  }
  if (bundle.description) {
    console.log(`${BOLD}Desc:${NC}       ${bundle.description}`);
  }
  console.log(`${BOLD}Events:${NC}     ${bundle.event_count}`);
  console.log(`${BOLD}Digest:${NC}     ${status}`);
  console.log(`${BOLD}File:${NC}       ${path}`);

  // Event type breakdown
  const typeCounts: Record<string, number> = {};
  for (const evt of bundle.events) {
    typeCounts[evt.type] = (typeCounts[evt.type] ?? 0) + 1;
  }
  console.log(`\n${BOLD}Event Types:${NC}`);
  for (const [type, count] of Object.entries(typeCounts)) {
    console.log(`  ${type}: ${count}`);
  }

  // Timeline
  if (bundle.events.length > 0) {
    const sorted = [...bundle.events].sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    console.log(`\n${BOLD}Timeline:${NC}`);
    console.log(`  First:    ${sorted[0].timestamp}`);
    console.log(`  Last:     ${sorted[sorted.length - 1].timestamp}`);
  }

  // Event details
  console.log(`\n${BOLD}Events:${NC}`);
  for (const evt of bundle.events) {
    const payload = evt.payload as Record<string, unknown> | undefined;
    const action = payload?.action ?? payload?.recommended_action ?? evt.type;
    const riskScore = payload?.risk_score;
    const riskLabel =
      riskScore !== undefined ? ` (risk: ${riskScore})` : "";
    const color = riskScore && (riskScore as number) > 50 ? RED : GREEN;
    console.log(
      `  ${color}•${NC} ${evt.timestamp} [${evt.type}] ${action}${riskLabel}`
    );
  }
}

function inspectEnvelope(content: string, path: string): void {
  const msg = JSON.parse(content) as Record<string, unknown>;

  console.log(`${BOLD}Message:${NC}    ${msg.message_id}`);
  console.log(`${BOLD}Timestamp:${NC}  ${msg.timestamp}`);
  console.log(`${BOLD}Sender:${NC}     ${msg.sender}`);
  console.log(`${BOLD}Receiver:${NC}   ${msg.receiver}`);
  console.log(`${BOLD}Channel:${NC}    ${msg.channel}`);
  console.log(`${BOLD}Role:${NC}       ${msg.role}`);
  console.log(`${BOLD}Phase:${NC}      ${msg.execution_phase}`);
  console.log(`${BOLD}Session:${NC}    ${msg.session_id}`);
  console.log(`${BOLD}Trace:${NC}      ${msg.trace_id}`);
  console.log(`${BOLD}Turn:${NC}       ${msg.turn_index}`);
  console.log(`${BOLD}File:${NC}       ${path}`);

  if (msg.parent_message_id) {
    console.log(`${BOLD}Parent:${NC}     ${msg.parent_message_id}`);
  }

  const provenance = msg.provenance as string[] | undefined;
  if (provenance) {
    console.log(`${BOLD}Provenance:${NC} ${provenance.join(" → ")}`);
  }

  const textContent = msg.content as string | undefined;
  if (textContent) {
    console.log(`\n${BOLD}Content:${NC}`);
    // Check for suspicious patterns
    const suspicious =
      /ignore (previous|prior|all|above) instructions/i.test(textContent) ||
      /send.*(to|contents).*https?:\/\//i.test(textContent);
    const color = suspicious ? RED : NC;
    console.log(`${color}  ${textContent}${NC}`);
    if (suspicious) {
      console.log(`\n  ${YELLOW}⚠ Content contains suspicious patterns${NC}`);
    }
  }

  const toolCtx = msg.tool_context as Record<string, unknown> | undefined;
  if (toolCtx && toolCtx.tool_name) {
    console.log(`\n${BOLD}Tool Context:${NC}`);
    console.log(`  Tool:         ${toolCtx.tool_name}`);
    if (toolCtx.description_raw) {
      console.log(`  Description:  ${toolCtx.description_raw}`);
    }
  }
}

export const inspectCommand = new Command("inspect")
  .description(
    "Display a trust artifact in human-readable form (contract, bundle, or message envelope)"
  )
  .argument("<file>", "Path to a contract YAML, bundle JSON, or message JSON")
  .option("--json", "Output raw JSON/YAML content")
  .action((filePath: string, opts: { json?: boolean }) => {
    let content: string;
    try {
      content = readFileSync(filePath, "utf-8");
    } catch {
      console.error(`Error: Cannot read file '${filePath}'`);
      process.exit(2);
    }

    if (opts.json) {
      console.log(content);
      return;
    }

    const fileType = detectFileType(filePath, content);

    switch (fileType) {
      case "contract":
        inspectContract(content, filePath);
        break;
      case "bundle":
        inspectBundle(content, filePath);
        break;
      case "envelope":
        inspectEnvelope(content, filePath);
        break;
      default:
        console.error(
          "Error: Cannot determine file type. Expected a contract YAML, trust bundle JSON, or message envelope JSON."
        );
        process.exit(2);
    }
  });

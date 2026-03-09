#!/usr/bin/env node

import { Command } from "commander";
import { demoCommand } from "./commands/demo.js";
import { verifyCommand } from "./commands/verify.js";
import { inspectCommand } from "./commands/inspect.js";

const program = new Command();

program
  .name("agent-trust")
  .description(
    "Unified CLI for Agent Trust Suite — demo, verify, and inspect trust artifacts"
  )
  .version("0.1.0");

program.addCommand(demoCommand);
program.addCommand(verifyCommand);
program.addCommand(inspectCommand);

program.parse();

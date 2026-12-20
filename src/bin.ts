#!/usr/bin/env -S bun --no-env-file
import { runCli } from "./cli.js";

process.exitCode = await runCli(process.argv);

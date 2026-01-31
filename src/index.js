#!/usr/bin/env node
require("dotenv").config();
const fs = require("fs");
const { program } = require("commander");
const { parse } = require("./emailParser");
const { draftReply } = require("./drafter");

program
  .option("-f, --file <path>", "path to raw email file (plain text)")
  .option("-t, --tone <tone>", "tone: concise|formal|friendly", "concise")
  .option(
    "-i, --instructions <text>",
    "additional instructions for the assistant"
  )
  .parse(process.argv);

const opts = program.opts();

async function run() {
  let raw = "";

  if (opts.file) raw = fs.readFileSync(opts.file, "utf8");
  else raw = fs.readFileSync(0, "utf8");

  const email = parse(raw);
  const reply = await draftReply(email, opts.tone, opts.instructions || "");
  console.log(reply);
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

#!/usr/bin/env node
require("dotenv").config();
const {
  authorize,
  listUnread,
  getMessage,
  sendReply,
  createDraftReply,
} = require("./gmailClient");
const { parse } = require("./emailParser");
const { draftReply } = require("./drafter");

const AUTO_SEND = process.env.AUTO_SEND === "true";
const CREATE_DRAFT = process.env.CREATE_DRAFT === "true";

async function processOnce() {
  const auth = await authorize();
  const msgs = await listUnread(auth, 10);
  if (!msgs.length) {
    console.log("No unread messages.");
    return;
  }

  console.log(`Found ${msgs.length} unread message(s). AUTO_SEND=${AUTO_SEND}`);

  for (const m of msgs) {
    try {
      const full = await getMessage(auth, m.id);
      const parsed = parse(full.raw);

      console.log("\n--- Email ---");
      console.log("From:", parsed.from);
      console.log("Subject:", parsed.subject);
      console.log(
        "Body preview:",
        parsed.body.slice(0, 200).replace(/\n/g, " ")
      );

      const reply = await draftReply(
        parsed,
        "concise",
        "Be helpful and concise."
      );

      console.log("\n--- Draft Reply ---");
      console.log(reply);

      if (CREATE_DRAFT) {
        const draft = await createDraftReply(auth, full, reply);
        console.log("✓ Created Gmail draft", draft.id);
      } else if (AUTO_SEND) {
        await sendReply(auth, full, reply);
        console.log("✓ Sent reply for message", m.id);
      } else {
        console.log(
          "(Preview only — set CREATE_DRAFT=true to create Gmail drafts, or AUTO_SEND=true to send)"
        );
      }
    } catch (e) {
      console.error("Failed to process message", m.id, e.message || e);
    }
  }
}

if (require.main === module) {
  processOnce().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { processOnce };

const llm = require("./llmClient");

function makePrompt(email, tone = "concise", instructions = "") {
  return `You are an assistant that drafts email replies.

Email metadata:
From: ${email.from}
To: ${email.to}
Subject: ${email.subject}

Email body:
${email.body}

Draft a ${tone} reply that acknowledges key points, provides any requested information, and ends with a clear next step or closing. ${instructions}

Reply:`;
}

async function draftReply(email, tone = "concise", instructions = "") {
  const prompt = makePrompt(email, tone, instructions);
  const text = await llm.generateText(prompt, { max_new_tokens: 500, temperature: 0.4 });
  return text;
}

module.exports = { draftReply };

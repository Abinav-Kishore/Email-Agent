const fs = require("fs");
const path = require("path");
const { google } = require("googleapis");
const { authenticate } = require("@google-cloud/local-auth");

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
];
const CREDENTIALS_PATH =
  process.env.GOOGLE_CREDENTIALS_PATH ||
  path.resolve(process.cwd(), "credentials.json");
const TOKEN_PATH =
  process.env.GOOGLE_TOKEN_PATH || path.resolve(process.cwd(), "token.json");

function saveToken(token) {
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(token, null, 2));
}

async function authorize() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error(
      `Missing credentials.json at ${CREDENTIALS_PATH}. Create credentials in Google Cloud Console and save as credentials.json`
    );
  }

  let keyFile;
  try {
    keyFile = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, "utf8"));
  } catch (e) {
    throw new Error(
      `Unable to read/parse credentials.json at ${CREDENTIALS_PATH}. ` +
        `Make sure you downloaded an OAuth Client ID JSON (not an API key or service account).`
    );
  }

  const keys = keyFile.installed || keyFile.web;
  if (!keys || !keys.client_id || !keys.client_secret) {
    throw new Error(
      `credentials.json at ${CREDENTIALS_PATH} does not look like an OAuth Client ID file. ` +
        `Download OAuth 2.0 Client credentials (Desktop app or Web app) from Google Cloud Console.`
    );
  }

  if (!Array.isArray(keys.redirect_uris) || keys.redirect_uris.length === 0) {
    throw new Error(
      `credentials.json is missing \"redirect_uris\". ` +
        `Fix by creating an OAuth Client ID (Desktop app recommended). ` +
        `The downloaded JSON should include something like: ` +
        `\n\n\"redirect_uris\": [\n  \"http://localhost\"\n]\n\n` +
        `Then re-download and replace your credentials.json.`
    );
  }

  const firstRedirect = String(keys.redirect_uris[0] || "");
  let redirectHost = "";
  try {
    redirectHost = new URL(firstRedirect).hostname;
  } catch {}
  if (redirectHost !== "localhost") {
    throw new Error(
      `Your credentials.json has an invalid redirect_uris entry for local auth: ${firstRedirect}\n\n` +
        `Fix: In Google Cloud Console, create an OAuth Client ID (Desktop app recommended) and download the JSON. ` +
        `It should contain redirect_uris like ["http://localhost"] or ["http://localhost:3000/oauth2callback"].\n\n` +
        `Do NOT set redirect_uris to a Gmail URL (like https://mail.google.com/...)—that is not an OAuth callback URL.`
    );
  }

  const oAuth2Client = new google.auth.OAuth2(
    keys.client_id,
    keys.client_secret,
    keys.redirect_uris[0]
  );

  if (process.env.FORCE_REAUTH === "true") {
    try {
      if (fs.existsSync(TOKEN_PATH)) fs.unlinkSync(TOKEN_PATH);
    } catch (e) {
      console.warn("Failed to delete token.json:", e.message || e);
    }
  }

  if (fs.existsSync(TOKEN_PATH)) {
    try {
      const token = JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8"));
      oAuth2Client.setCredentials(token);
      return oAuth2Client;
    } catch (e) {
      console.warn(
        "Failed to read token.json; re-auth required:",
        e.message || e
      );
    }
  }

  const client = await authenticate({
    scopes: SCOPES,
    keyfilePath: CREDENTIALS_PATH,
  });

  if (client.credentials) {
    saveToken(client.credentials);
    console.log("Token stored to", TOKEN_PATH);
    oAuth2Client.setCredentials(client.credentials);
    return oAuth2Client;
  }

  throw new Error("OAuth completed but no credentials were returned.");
}

function base64UrlDecode(str) {
  str = str.replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  return Buffer.from(str, "base64").toString("utf8");
}

function base64UrlEncode(str) {
  return Buffer.from(str, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function listUnread(auth, maxResults = 10) {
  const gmail = google.gmail({ version: "v1", auth });
  const res = await gmail.users.messages.list({
    userId: "me",
    q: "is:unread",
    maxResults,
  });
  return res.data.messages || [];
}

async function getMessage(auth, id) {
  const gmail = google.gmail({ version: "v1", auth });
  const res = await gmail.users.messages.get({
    userId: "me",
    id,
    format: "raw",
  });
  const raw = res.data.raw;
  const decoded = base64UrlDecode(raw);
  return {
    id: res.data.id,
    threadId: res.data.threadId,
    raw: decoded,
    gmailRaw: res.data,
  };
}

async function getProfileEmail(auth) {
  const gmail = google.gmail({ version: "v1", auth });
  const res = await gmail.users.getProfile({ userId: "me" });
  return res.data.emailAddress;
}

function parseOriginalHeaders(originalRaw) {
  const lines = originalRaw.split(/\r?\n/);
  let from = "";
  let subject = "";
  let messageId = "";

  for (const l of lines) {
    const lower = l.toLowerCase();
    if (!from && lower.startsWith("from:")) from = l.slice(5).trim();
    if (!subject && lower.startsWith("subject:")) subject = l.slice(8).trim();
    if (!messageId && lower.startsWith("message-id:"))
      messageId = l.slice(11).trim();
    if (l === "") break;
  }

  return { from, subject, messageId };
}

async function sendReply(auth, original, replyText) {
  const gmail = google.gmail({ version: "v1", auth });

  const { from, subject, messageId } = parseOriginalHeaders(original.raw);

  const me = await getProfileEmail(auth);
  const replySubject = subject.toLowerCase().startsWith("re:")
    ? subject
    : `Re: ${subject}`;

  const rawMessage = [
    `From: ${me}`,
    `To: ${from}`,
    `Subject: ${replySubject}`,
    messageId ? `In-Reply-To: ${messageId}` : "",
    messageId ? `References: ${messageId}` : "",
    "",
    replyText,
  ]
    .filter(Boolean)
    .join("\r\n");

  const encoded = base64UrlEncode(rawMessage);

  const res = await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw: encoded, threadId: original.threadId },
  });

  try {
    await gmail.users.messages.modify({
      userId: "me",
      id: original.id,
      requestBody: { removeLabelIds: ["UNREAD"] },
    });
  } catch (e) {
    // non-fatal
    console.warn("Failed to modify labels:", e.message || e);
  }

  return res.data;
}

function extractEmailAddress(value) {
  const match = String(value || "").match(/<([^>]+)>/);
  return (match ? match[1] : String(value || "")).trim();
}

async function createDraftReply(auth, original, replyText) {
  const gmail = google.gmail({ version: "v1", auth });

  const { from, subject, messageId } = parseOriginalHeaders(original.raw);

  const me = await getProfileEmail(auth);
  const toEmail = extractEmailAddress(from);
  const replySubject = subject.toLowerCase().startsWith("re:")
    ? subject
    : `Re: ${subject}`;

  const rawMessage = [
    `From: ${me}`,
    `To: ${toEmail}`,
    `Subject: ${replySubject}`,
    messageId ? `In-Reply-To: ${messageId}` : "",
    messageId ? `References: ${messageId}` : "",
    "Content-Type: text/plain; charset=utf-8",
    "",
    replyText,
  ]
    .filter(Boolean)
    .join("\r\n");

  const encoded = base64UrlEncode(rawMessage);

  const res = await gmail.users.drafts.create({
    userId: "me",
    requestBody: {
      message: {
        raw: encoded,
        threadId: original.threadId,
      },
    },
  });

  return res.data;
}

module.exports = {
  authorize,
  listUnread,
  getMessage,
  sendReply,
  createDraftReply,
};

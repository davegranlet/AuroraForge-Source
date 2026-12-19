const fs = require("node:fs");
const path = require("node:path");

loadDotEnv();

const required = [
  "DISCORD_BOT_TOKEN",
  "DISCORD_REPORT_CHANNEL_ID",
  "DISCORD_REPORT_REVIEW_CHANNEL_ID",
  "DISCORD_REPORT_OWNER_USER_ID"
];

let ok = true;
for (const key of required) {
  if (!process.env[key]) {
    ok = false;
    console.error(`missing ${key}`);
  }
}

const outputDir = process.env.REPORT_OUTPUT_DIR || path.join(__dirname, "..", "reports");
try {
  fs.mkdirSync(outputDir, { recursive: true });
  console.log(`report output ready: ${outputDir}`);
} catch (error) {
  ok = false;
  console.error(`cannot create report output: ${error.message}`);
}
if (!process.env.DISCORD_ANNOUNCEMENT_CHANNEL_ID) {
  console.log("DISCORD_ANNOUNCEMENT_CHANNEL_ID not set; !announce will fall back to the current channel.");
}

process.exit(ok ? 0 : 1);

function loadDotEnv() {
  const envPath = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = /^([^=]+)=(.*)$/.exec(trimmed);
    if (!match) continue;
    const key = match[1].trim();
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const outputDir = path.join(root, "research");

async function loadDotEnv(filePath) {
  if (!existsSync(filePath)) return;

  const contents = await readFile(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;

    const [rawKey, ...valueParts] = trimmed.split("=");
    const key = rawKey.trim();
    const value = valueParts.join("=").trim().replace(/^['"]|['"]$/g, "");

    if (key && !process.env[key]) {
      process.env[key] = value;
    }
  }
}

function parseArgs(argv) {
  const args = {
    query: "",
    limit: 10,
    location: "Egypt",
    language: "ar",
  };

  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--limit") {
      args.limit = Number(argv[++index] ?? args.limit);
    } else if (arg === "--location") {
      args.location = argv[++index] ?? args.location;
    } else if (arg === "--language") {
      args.language = argv[++index] ?? args.language;
    } else {
      positional.push(arg);
    }
  }

  args.query = positional.join(" ").trim();
  return args;
}

function usage() {
  console.log(`
Usage:
  npm run research -- "Arabic AI coding memes"

Options:
  --limit 10
  --location "Egypt"
  --language ar
`);
}

function slugify(value) {
  return (
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "query"
  );
}

function getOrganicResults(data, limit) {
  return (data.organic_results ?? []).slice(0, limit).map((item) => ({
    title: item.title ?? "",
    link: item.link ?? "",
    snippet: item.snippet ?? "",
  }));
}

function getRelatedQuestions(data) {
  return (data.related_questions ?? [])
    .map((item) => item.question)
    .filter(Boolean);
}

async function searchSerpApi({ query, limit, location, language }) {
  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing SERPAPI_API_KEY. Add it to .env first.");
  }

  const params = new URLSearchParams({
    engine: "google",
    q: query,
    api_key: apiKey,
    num: String(limit),
    hl: language,
    location,
  });

  const response = await fetch(`https://serpapi.com/search.json?${params}`);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || `SerpAPI request failed with HTTP ${response.status}`);
  }

  return data;
}

async function writeOutputs(query, data, results, questions) {
  await mkdir(outputDir, { recursive: true });

  const now = new Date();
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
  const base = `${stamp}-${slugify(query)}`;
  const jsonPath = path.join(outputDir, `${base}.json`);
  const mdPath = path.join(outputDir, `${base}.md`);

  await writeFile(jsonPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");

  const lines = [
    `# SerpAPI Research: ${query}`,
    "",
    `- Generated: ${now.toISOString()}`,
    `- Raw JSON: \`${path.basename(jsonPath)}\``,
    "",
    "## Organic Results",
    "",
  ];

  if (results.length) {
    results.forEach((item, index) => {
      lines.push(
        `### ${index + 1}. ${item.title || "Untitled"}`,
        "",
        `- Link: ${item.link || "N/A"}`,
        `- Snippet: ${item.snippet || "N/A"}`,
        "",
      );
    });
  } else {
    lines.push("No organic results found.", "");
  }

  lines.push("## Related Questions", "");
  if (questions.length) {
    questions.forEach((question) => lines.push(`- ${question}`));
  } else {
    lines.push("No related questions found.");
  }

  lines.push(
    "",
    "## Content Ideas To Extract",
    "",
    "- Turn surprising AI/coding news into Arabic meme captions.",
    "- Adapt repeated pain points into short reels.",
    "- Save useful phrases, trends, and tool names for the content calendar.",
    "",
  );

  await writeFile(mdPath, lines.join("\n"), "utf8");
  return mdPath;
}

async function main() {
  await loadDotEnv(path.join(root, ".env"));

  const args = parseArgs(process.argv.slice(2));
  if (!args.query) {
    usage();
    process.exitCode = 1;
    return;
  }

  const data = await searchSerpApi(args);
  const results = getOrganicResults(data, args.limit);
  const questions = getRelatedQuestions(data);
  const outputPath = await writeOutputs(args.query, data, results, questions);

  console.log(`Saved research notes to ${outputPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});


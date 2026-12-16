# SerpAPI Local Setup

## Important Security Note

The SerpAPI key should be treated like a password. Do not commit it to git, paste it into public places, or hardcode it inside source files.

This project is set up to keep the real key in a local `.env` file. The `.env` file is ignored by git through `.gitignore`.

## 1. Create The Local `.env` File

Create a file named `.env` in this folder:

```text
F:\web-dev\fbMeme\.env
```

Add this line:

```env
SERPAPI_API_KEY=your_real_key_here
```

Replace `your_real_key_here` with the SerpAPI key from your SerpAPI dashboard.

## 2. How Codex Or Scripts Should Use It

Any local script, MCP server, or automation should read the key from the environment variable:

```text
SERPAPI_API_KEY
```

The key should not be written directly inside JavaScript, Python, JSON config, Markdown docs, or MCP source files.

## 3. Example JavaScript Usage

Install dependencies if you build a Node.js script later:

```powershell
npm install dotenv
```

Example:

```js
import "dotenv/config";

const apiKey = process.env.SERPAPI_API_KEY;

if (!apiKey) {
  throw new Error("Missing SERPAPI_API_KEY in .env");
}

const params = new URLSearchParams({
  engine: "google",
  q: "AI coding memes Arabic",
  api_key: apiKey,
});

const response = await fetch(`https://serpapi.com/search.json?${params}`);
const data = await response.json();

console.log(data);
```

## 4. Example Python Usage

Install dependencies if you build a Python script later:

```powershell
pip install python-dotenv requests
```

Example:

```python
import os
import requests
from dotenv import load_dotenv

load_dotenv()

api_key = os.getenv("SERPAPI_API_KEY")

if not api_key:
    raise RuntimeError("Missing SERPAPI_API_KEY in .env")

params = {
    "engine": "google",
    "q": "AI coding memes Arabic",
    "api_key": api_key,
}

response = requests.get("https://serpapi.com/search.json", params=params)
response.raise_for_status()

print(response.json())
```

## 5. MCP Server Setup Idea

When creating an MCP server for this project, configure it to read:

```text
SERPAPI_API_KEY
```

from the local environment.

The MCP server can then expose tools like:

- `search_trends`
- `find_ai_news`
- `research_meme_topics`
- `analyze_competitor_pages`
- `generate_content_brief`

## 6. Recommended First Search Tasks

- Arabic AI memes.
- Arabic programming memes.
- ChatGPT coding memes.
- Vibe coding trends.
- AI tools news.
- Meta AI news.
- Cursor, Codex, Claude Code, Gemini CLI, and developer workflow trends.

## 7. Run The Local Research Script

Recommended Node.js command:

```powershell
npm run research -- "Arabic AI coding memes"
```

Useful examples:

```powershell
npm run research -- "vibe coding memes" --language en --location "United States"
npm run research -- "ميمز برمجة ذكاء اصطناعي" --language ar --location "Egypt"
npm run research -- "ChatGPT coding jokes" --language en --location "Egypt"
```

The script saves:

- A Markdown summary in `research/`.
- The raw SerpAPI JSON response in `research/`.

Optional Python version:

After creating `.env`, run:

```powershell
python .\scripts\serpapi_research.py "Arabic AI coding memes"
```

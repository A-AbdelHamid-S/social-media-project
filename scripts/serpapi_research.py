#!/usr/bin/env python3
"""Run simple SerpAPI research queries for the Facebook meme page."""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "research"


def load_dotenv(path: Path) -> None:
    if not path.exists():
        return

    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue

        key, value = stripped.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")

        if key and key not in os.environ:
            os.environ[key] = value


def request_serpapi(query: str, limit: int, location: str, language: str) -> dict:
    api_key = os.getenv("SERPAPI_API_KEY")
    if not api_key:
        raise RuntimeError(
            "Missing SERPAPI_API_KEY. Add it to .env or set it in your shell environment."
        )

    params = {
        "engine": "google",
        "q": query,
        "api_key": api_key,
        "num": str(limit),
        "hl": language,
        "location": location,
    }

    url = f"https://serpapi.com/search.json?{urlencode(params)}"
    with urlopen(url, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def organic_results(data: dict, limit: int) -> list[dict]:
    results = []
    for item in data.get("organic_results", [])[:limit]:
        results.append(
            {
                "title": item.get("title", ""),
                "link": item.get("link", ""),
                "snippet": item.get("snippet", ""),
            }
        )
    return results


def related_questions(data: dict) -> list[str]:
    questions = []
    for item in data.get("related_questions", []):
        question = item.get("question")
        if question:
            questions.append(question)
    return questions


def write_outputs(query: str, data: dict, results: list[dict], questions: list[str]) -> Path:
    OUTPUT_DIR.mkdir(exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    slug = "".join(char.lower() if char.isalnum() else "-" for char in query)
    slug = "-".join(part for part in slug.split("-") if part)[:60] or "query"
    base = OUTPUT_DIR / f"{stamp}-{slug}"

    json_path = base.with_suffix(".json")
    md_path = base.with_suffix(".md")

    json_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    lines = [
        f"# SerpAPI Research: {query}",
        "",
        f"- Generated: {datetime.now().isoformat(timespec='seconds')}",
        f"- Raw JSON: `{json_path.name}`",
        "",
        "## Organic Results",
        "",
    ]

    if results:
        for index, item in enumerate(results, start=1):
            lines.extend(
                [
                    f"### {index}. {item['title'] or 'Untitled'}",
                    "",
                    f"- Link: {item['link'] or 'N/A'}",
                    f"- Snippet: {item['snippet'] or 'N/A'}",
                    "",
                ]
            )
    else:
        lines.extend(["No organic results found.", ""])

    lines.extend(["## Related Questions", ""])
    if questions:
        for question in questions:
            lines.append(f"- {question}")
    else:
        lines.append("No related questions found.")

    lines.extend(
        [
            "",
            "## Content Ideas To Extract",
            "",
            "- Turn surprising AI/coding news into Arabic meme captions.",
            "- Adapt repeated pain points into short reels.",
            "- Save useful phrases, trends, and tool names for the content calendar.",
            "",
        ]
    )

    md_path.write_text("\n".join(lines), encoding="utf-8")
    return md_path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Search SerpAPI and save research notes for Arabic AI/coding meme ideas."
    )
    parser.add_argument("query", help="Search query, for example: \"AI coding memes Arabic\"")
    parser.add_argument("--limit", type=int, default=10, help="Number of results to request")
    parser.add_argument("--location", default="Egypt", help="Google search location")
    parser.add_argument("--language", default="ar", help="Google interface language, like ar or en")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    load_dotenv(ROOT / ".env")

    try:
        data = request_serpapi(args.query, args.limit, args.location, args.language)
    except HTTPError as error:
        print(f"SerpAPI HTTP error: {error.code} {error.reason}", file=sys.stderr)
        return 1
    except URLError as error:
        print(f"Network error while calling SerpAPI: {error.reason}", file=sys.stderr)
        return 1
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        return 1

    results = organic_results(data, args.limit)
    questions = related_questions(data)
    output_path = write_outputs(args.query, data, results, questions)

    print(f"Saved research notes to {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())


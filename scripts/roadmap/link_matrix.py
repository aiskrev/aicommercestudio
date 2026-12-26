"""Matrix of the public links of a LOCAL or TEST stack: page, language, place, address, section and result (A18).

    docker compose -p <project> --profile test run --rm --no-deps -v "${PWD}:/repo" api-tests \
        python /repo/scripts/roadmap/link_matrix.py http://web:3000 /repo/reports/aics-20/<run>/05_LINKS_AND_LOCALES.csv

One row for every different link of a page: header, footer and body are told apart. A link to a section is checked in the
target page. The second table (`…-pages.csv`) holds, for every page of the sitemap, its title, the pair in the other
language, how many pages link to it from their body, and how many steps it is from the homepage. Read-only GET requests;
the summary on the last line names what is wrong.
"""

from __future__ import annotations

import csv
import html
import json
import re
import sys
from collections import Counter, defaultdict, deque
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit, urlunsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "apps" / "api"))

from app.control import sitecheck  # noqa: E402

ORIGINS = ("http://localhost:3000", "http://web:3000")
LEGAL = re.compile(r"/(poveritelnost|biskvitki|obshti-usloviya|privacy|cookies|terms)")


class _Places(sitecheck._Reader):
    """The same reader, which also remembers where on the page a link stands and its visible text."""

    def __init__(self) -> None:
        super().__init__()
        self.places: list[str] = []
        self.found: list[list[str]] = []
        self.open = False

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        if tag in ("header", "footer", "nav", "main"):
            self.places.append(tag)
        href = dict(attrs).get("href")
        if tag == "a" and href:
            outer = [place for place in self.places if place != "nav"]
            place = outer[-1] if outer else (self.places[-1] if self.places else "body")
            # A <header> inside <main> belongs to the content.
            self.found.append(["main" if "main" in self.places else place, href, ""])
            self.open = True

    def handle_endtag(self, tag):
        super().handle_endtag(tag)
        if self.places and tag == self.places[-1]:
            self.places.pop()
        if tag == "a":
            self.open = False

    def handle_data(self, data):
        super().handle_data(data)
        if self.open:
            self.found[-1][2] += data


def main(base: str, target: str) -> int:
    base = base.rstrip("/")

    def local(url: str) -> str:
        for origin in ORIGINS:
            if url.startswith(origin):
                return base + url[len(origin) :]
        return url

    def clean(url: str) -> str:
        parts = urlsplit(local(url))
        return urlunsplit((parts.scheme, parts.netloc, parts.path.rstrip("/") or "/", "", ""))

    sitemap = sitecheck.http_fetch(f"{base}/sitemap.xml").body
    listed = list(dict.fromkeys(clean(html.unescape(loc)) for loc in re.findall(r"<loc>([^<]+)</loc>", sitemap)))
    answers: dict[str, tuple[int, _Places]] = {}

    def read(url: str) -> tuple[int, _Places]:
        if url not in answers:
            answer = sitecheck.http_fetch(url)
            reader = _Places()
            if "html" in answer.headers.get("content-type", ""):
                reader.feed(answer.body)
            answers[url] = (answer.status, reader)
        return answers[url]

    rows, wrong = [], Counter()
    body_links: dict[str, set[str]] = defaultdict(set)
    edges: dict[str, set[str]] = defaultdict(set)
    for url in listed:
        _, reader = read(url)
        seen = set()
        for place, href, text in reader.found:
            if (place, href) in seen:
                continue
            seen.add((place, href))
            parts = urlsplit(local(urljoin(url, href)))
            language = urlsplit(url).path[1:3]
            label = " ".join(text.split())[:80]
            if parts.scheme not in ("http", "https") or parts.netloc != urlsplit(base).netloc:
                kind = parts.scheme if parts.scheme not in ("http", "https") else f"external: {parts.netloc}"
                rows.append([urlsplit(url).path, language, place, label, kind, "", "not requested", ""])
                continue
            goal = clean(urlunsplit(parts))
            status, page = read(goal)
            section = unquote(parts.fragment)
            result = "ok"
            if status >= 400:
                result = "broken"
            elif section and section not in page.page.ids:
                result = "section missing"
            elif (
                goal in listed
                and urlsplit(goal).path[1:3] != language
                and not re.search(r"^(BG|EN|Български|English)", label)
            ):
                result = "other language"
            if result != "ok":
                wrong[result] += 1
            if goal != url:
                edges[url].add(goal)
                if place == "main":
                    body_links[goal].add(url)
            rows.append([urlsplit(url).path, language, place, label, urlsplit(goal).path, section, str(status), result])

    steps = {}
    for home in (f"{base}/bg", f"{base}/en"):
        queue = deque([(home, 0)])
        while queue:
            url, depth = queue.popleft()
            if url in steps and steps[url] <= depth:
                continue
            steps[url] = depth
            queue.extend(
                (goal, depth + 1) for goal in edges[url] if urlsplit(goal).path[1:3] == urlsplit(home).path[1:3]
            )

    out = Path(target)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["page", "language", "place", "text", "target", "section", "http", "result"])
        writer.writerows(["'" + cell if cell[:1] in "=+-@" and cell else cell for cell in row] for row in rows)
    with out.with_name(f"{out.stem}-pages.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["page", "title", "pair", "h1", "linked_from_content_of", "steps_from_home"])
        for url in listed:
            page = answers[url][1].page
            other = page.alternates.get("en" if urlsplit(url).path.startswith("/bg") else "bg", "")
            title = page.titles[0] if page.titles else ""
            writer.writerow(
                [urlsplit(url).path, title, urlsplit(other).path, page.h1, len(body_links[url]), steps.get(url, "")]
            )
    unlinked = [
        urlsplit(url).path
        for url in listed
        if not body_links[url] and not LEGAL.search(url) and url not in (f"{base}/bg", f"{base}/en")
    ]
    deep = {urlsplit(url).path: depth for url, depth in steps.items() if url in listed and depth > 3}
    print(
        json.dumps(
            {
                "pages": len(listed),
                "links": len(rows),
                "wrong": wrong,
                "only_in_menu_or_footer": unlinked,
                "deeper_than_3": deep,
            },
            ensure_ascii=False,
        )
    )
    return 1 if wrong else 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    raise SystemExit(main(sys.argv[1], sys.argv[2]))

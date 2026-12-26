"""Read-only check of the public pages: GET requests to the addresses the site itself publishes.

It runs from the command line (`python -m app.cli site-check`, scripts/seo_check.py), never while a visitor or a member
of staff waits. Standard library only, so that the script can use it without the packages of the API.

Every address of /sitemap.xml: 200, one <title>, a description, one <h1>, a canonical link to itself, a reciprocal bg/en
pair, no noindex, valid JSON-LD, and at least one other page that links to it. Every internal link: the target answers
and, when the link names a section (#id), that section exists. A link to the contact form names only a service that the
API knows. An optional part of the site answers 200 or 404 as its switch says, the same in the site and the API.
"""

from __future__ import annotations

import html
import json
import re
import urllib.error
import urllib.request
from collections import defaultdict
from collections.abc import Callable, Iterable, Mapping
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import parse_qs, unquote, urljoin, urlsplit, urlunsplit

ASSET = re.compile(r"\.(png|jpe?g|webp|avif|svg|ico|css|js|woff2?|pdf|xml|txt|apk|webmanifest)$")
SERVICE_PARAMS = ("usluga", "service")
CONTACT_PATHS = ("/bg/kontakti", "/en/contact")
# Optional parts: the address that says whether the site shows it, the field in the answer, and its pages.
MODULES: dict[str, tuple[str, str, tuple[str, ...]]] = {
    "project_configurator": ("/api/configurator-flag", "enabled", ("/bg/konfigurator", "/en/configurator")),
    "project_brief": ("/api/site-flags", "projectBrief", ("/bg/proektno-rezyume", "/en/project-summary")),
    "demo_flows": ("/api/site-flags", "demoFlows", ("/bg/demo-tsentar/protsesi", "/en/demo-centre/processes")),
    "own_projects": ("/api/site-flags", "ownProjects", ("/bg/proekti", "/en/case-studies")),
    # Sections of pages that exist in any case, so there is no address of their own to try.
    "total_cost": ("/api/site-flags", "totalCost", ()),
    "care_guide": ("/api/site-flags", "careGuide", ()),
}
APP_PAGES = ("/bg/prilozhenie", "/en/app")


@dataclass(frozen=True)
class Answer:
    status: int
    headers: Mapping[str, str]
    body: str


Fetch = Callable[[str, bool], Answer]


@dataclass
class Page:
    titles: list[str] = field(default_factory=list)
    description: str = ""
    h1: int = 0
    canonical: str = ""
    noindex: bool = False
    alternates: dict[str, str] = field(default_factory=dict)
    ids: set[str] = field(default_factory=set)
    links: list[str] = field(default_factory=list)
    broken_json: int = 0


class _Reader(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.page = Page()
        self._title = False
        self._svg = 0
        self._json: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {name: value or "" for name, value in attrs}
        page = self.page
        if a.get("id"):
            page.ids.add(a["id"])
        if tag == "svg":
            self._svg += 1
        elif tag == "title" and not self._svg:
            self._title = True
            page.titles.append("")
        elif tag == "h1":
            page.h1 += 1
        elif tag == "a" and a.get("href"):
            page.links.append(a["href"])
        elif tag == "meta" and a.get("name") == "description":
            page.description = a.get("content", "")
        elif tag == "meta" and a.get("name") == "robots":
            page.noindex = page.noindex or "noindex" in a.get("content", "")
        elif tag == "link" and a.get("rel") == "canonical":
            page.canonical = a.get("href", "")
        elif tag == "link" and a.get("rel") == "alternate" and a.get("hreflang"):
            page.alternates[a["hreflang"]] = a.get("href", "")
        elif tag == "script" and a.get("type") == "application/ld+json":
            self._json = []

    def handle_endtag(self, tag: str) -> None:
        if tag == "svg":
            self._svg = max(0, self._svg - 1)
        elif tag == "title":
            self._title = False
        elif tag == "script" and self._json is not None:
            try:
                json.loads("".join(self._json))
            except ValueError:
                self.page.broken_json += 1
            self._json = None

    def handle_data(self, data: str) -> None:
        if self._title:
            self.page.titles[-1] += data
        if self._json is not None:
            self._json.append(data)


def read_page(body: str) -> Page:
    reader = _Reader()
    reader.feed(body)
    reader.close()
    return reader.page


def http_fetch(url: str, follow: bool = True) -> Answer:
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs):  # type: ignore[override]
            return None

    if urlsplit(url).scheme not in ("http", "https"):
        raise ValueError("only http and https addresses are read")
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(NoRedirect)
    request = urllib.request.Request(url, headers={"User-Agent": "acs-seo-check/1.0"})  # noqa: S310 (scheme checked above)
    try:
        with opener.open(request, timeout=30) as response:
            headers = {k.lower(): v for k, v in response.getheaders()}
            return Answer(response.status, headers, response.read(2_000_000).decode("utf-8", "replace"))
    except urllib.error.HTTPError as error:
        return Answer(error.code, {k.lower(): v for k, v in error.headers.items()}, "")


@dataclass
class Report:
    complete: bool
    pages: int
    links: int
    findings: dict[str, list[str]]

    @property
    def problems(self) -> int:
        return sum(len(items) for items in self.findings.values())


def check(
    base: str,
    *,
    origins: Iterable[str] = (),
    services: Iterable[str] = (),
    modules: Mapping[str, bool] | None = None,
    fetch: Fetch = http_fetch,
    workers: int = 4,
) -> Report:
    """`origins`: the site's own address as written in its pages (SITE_URL), read from `base` instead."""
    base = base.rstrip("/")
    own = [origin.rstrip("/") for origin in origins if origin]
    known_services = frozenset(services)
    findings: dict[str, list[str]] = defaultdict(list)

    def local(url: str) -> str:
        for origin in own:
            if url == origin or url.startswith((f"{origin}/", f"{origin}?", f"{origin}#")):
                return base + url[len(origin) :]
        return url

    def same(url: str) -> str:
        parts = urlsplit(local(url))
        return urlunsplit((parts.scheme, parts.netloc, parts.path.rstrip("/") or "/", "", ""))

    def path_of(url: str) -> str:
        return urlsplit(url).path

    def many(urls: list[str]) -> list[tuple[str, Answer]]:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            return list(zip(urls, pool.map(lambda url: fetch(url, True), urls), strict=True))

    sitemap = fetch(f"{base}/sitemap.xml", True)
    if sitemap.status != 200:
        findings["sitemap"].append(f"/sitemap.xml answered {sitemap.status}")
        return Report(False, 0, 0, dict(findings))
    urls = [same(html.unescape(loc)) for loc in re.findall(r"<loc>([^<]+)</loc>", sitemap.body)]
    if len(set(urls)) != len(urls):
        findings["sitemap"].append("duplicate <loc> entries")
    urls = list(dict.fromkeys(urls))
    listed = set(urls)

    robots = fetch(f"{base}/robots.txt", True)
    if robots.status != 200 or any(
        rule not in robots.body for rule in ("Sitemap:", "Disallow: /admin", "Disallow: /api/")
    ):
        findings["robots"].append(f"robots.txt answered {robots.status} or lacks Sitemap/Disallow rules")
    root = fetch(f"{base}/", False)
    if root.status not in (307, 308) or not re.search(r"/(bg|en)$", root.headers.get("location", "")):
        findings["root"].append(
            f"/ should redirect to a language home, got {root.status} {root.headers.get('location')}"
        )

    pages: dict[str, Page] = {}
    titles: dict[str, list[str]] = defaultdict(list)
    descriptions: dict[str, list[str]] = defaultdict(list)
    first_seen: dict[str, str] = {}
    anchors: dict[tuple[str, str], str] = {}
    linked: set[str] = set()
    for url, answer in many(urls):
        path = path_of(url)
        if answer.status != 200:
            findings["status"].append(f"{path} -> {answer.status}")
            continue
        page = pages[url] = read_page(answer.body)
        if len(page.titles) != 1 or not page.titles[0].strip():
            findings["title"].append(f"{path}: {len(page.titles)} <title>")
        else:
            titles[page.titles[0].strip()].append(path)
        if len(page.description.strip()) < 40:
            findings["description"].append(f"{path}: missing or too short meta description")
        else:
            descriptions[page.description].append(path)
        if page.h1 != 1:
            findings["h1"].append(f"{path}: {page.h1} <h1>")
        if not page.canonical:
            findings["canonical"].append(f"{path}: no canonical link")
        elif same(page.canonical) != url or urlsplit(page.canonical).query:
            findings["canonical"].append(f"{path}: canonical {page.canonical} differs from the page")
        if page.noindex:
            findings["noindex"].append(f"{path}: sitemap page is noindex")
        if page.broken_json:
            findings["json-ld"].append(f"{path}: invalid JSON-LD")
        for href in page.links:
            if href.startswith(("mailto:", "tel:", "javascript:")):
                continue
            target = local(urljoin(url, href))
            parts = urlsplit(target)
            if parts.netloc != urlsplit(base).netloc:
                continue
            clean = same(target)
            if clean != url:
                linked.add(clean)
                first_seen.setdefault(clean, path)
            if parts.fragment and not ASSET.search(parts.path):
                anchors.setdefault((clean, unquote(parts.fragment)), path)
            if parts.path.rstrip("/") in CONTACT_PATHS and known_services:
                asked = parse_qs(parts.query)
                for value in {v for name in SERVICE_PARAMS for v in asked.get(name, [])} - known_services:
                    findings["enquiry link"].append(f"{path}: the form does not know the service '{value}'")

    for kind, grouped in (("title", titles), ("description", descriptions)):
        for text, paths in grouped.items():
            if len(paths) > 1:
                findings[f"duplicate {kind}"].append(f"{len(paths)} pages share '{text[:60]}': {', '.join(paths[:4])}")

    pairs = {url: {lang: same(target) for lang, target in page.alternates.items()} for url, page in pages.items()}
    for url, alternates in pairs.items():
        path = path_of(url)
        if not alternates.get("bg") or not alternates.get("en"):
            findings["hreflang"].append(f"{path}: bg/en alternates missing {sorted(alternates)}")
            continue
        if url not in alternates.values():
            findings["hreflang"].append(f"{path}: does not list itself")
        for lang in ("bg", "en"):
            target = alternates[lang]
            if target in pairs and pairs[target] != alternates:
                findings["hreflang"].append(
                    f"{path}: {lang} alternate {path_of(target)} names other pages than this one"
                )
            if target not in listed:
                findings["hreflang"].append(f"{path}: {lang} alternate {path_of(target)} is not in the sitemap")
    for url in urls:
        if url not in linked and path_of(url) not in ("/bg", "/en"):
            findings["no inbound link"].append(f"{path_of(url)}: no other page links to it")

    others = [url for url in sorted(first_seen) if url not in listed and not ASSET.search(urlsplit(url).path)]
    ids: dict[str, set[str]] = {url: page.ids for url, page in pages.items()}
    for url, answer in many(others):
        if answer.status >= 400:
            findings["broken link"].append(f"{path_of(url)} -> {answer.status} (first seen on {first_seen[url]})")
        else:
            ids[url] = read_page(answer.body).ids
    for (url, fragment), source in sorted(anchors.items()):
        if url in ids and fragment not in ids[url]:
            findings["missing section"].append(f"{path_of(url)}#{fragment} (linked from {source})")

    for name, (address, key, addresses) in MODULES.items():
        answer = fetch(f"{base}{address}", True)
        try:
            shown = json.loads(answer.body).get(key) if answer.status == 200 else None
        except ValueError:
            shown = None
        if not isinstance(shown, bool):
            findings["optional part"].append(f"{name}: {address} answered {answer.status} without a yes or no")
            continue
        if modules is not None and name in modules and modules[name] != shown:
            findings["optional part"].append(f"{name}: on in the {'site' if shown else 'API'} only")
        for path in addresses:
            status = fetch(f"{base}{path}", True).status
            if (status == 200) != shown:
                findings["optional part"].append(f"{path}: answers {status} while {name} is {'on' if shown else 'off'}")

    _check_app(base, fetch, findings)
    return Report(True, len(urls), len(first_seen), dict(findings))


def _check_app(base: str, fetch: Fetch, findings: dict[str, list[str]]) -> None:
    """The page, the button and the QR code must offer the same version of the Android file."""
    pages = [(path, fetch(f"{base}{path}", True)) for path in APP_PAGES]
    download = fetch(f"{base}/android.apk", False)
    target = download.headers.get("location", "")
    offered = [path for path, answer in pages if answer.status == 200]
    if not offered and download.status == 404:
        return
    version = re.search(r"(\d+\.\d+\.\d+)", target)
    if len(offered) != len(APP_PAGES) or not 300 <= download.status < 400 or not version:
        findings["app file"].append(
            f"/android.apk answered {download.status}, pages: {len(offered)} of {len(APP_PAGES)}"
        )
        return
    for path, answer in pages:
        if version.group(1) not in answer.body:
            findings["app file"].append(f"{path}: does not name version {version.group(1)} of the offered file")

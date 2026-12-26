"""The text of a PDF made by reportlab, page by page, read back through the fonts' own Unicode maps.

Enough for our own documents (compressed streams, embedded TrueType subsets) and nothing more. It shows what a reader
sees and can copy: a letter without a glyph or a wrong map would come out wrong here too.
"""

from __future__ import annotations

import base64
import re
import zlib


def _objects(pdf: bytes) -> dict[int, bytes]:
    return {int(n): body for n, body in re.findall(rb"(?:^|\n)(\d+) 0 obj\s(.*?)\sendobj", pdf, re.DOTALL)}


def _stream(body: bytes) -> bytes:
    data = re.search(rb"stream\r?\n(.*?)\r?\n?endstream", body, re.DOTALL).group(1)
    head = body[: body.index(b"stream")]
    if b"ASCII85Decode" in head:
        data = base64.a85decode(data.strip().removesuffix(b"~>"))
    if b"FlateDecode" in head:
        data = zlib.decompress(data)
    return data


def _map(cmap: bytes) -> dict[int, str]:
    found: dict[int, str] = {}
    for block in re.findall(rb"beginbfchar(.*?)endbfchar", cmap, re.DOTALL):
        for code, char in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            found[int(code, 16)] = bytes.fromhex(char.decode()).decode("utf-16-be")
    for block in re.findall(rb"beginbfrange(.*?)endbfrange", cmap, re.DOTALL):
        for first, last, chars in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[(.*?)\]", block, re.DOTALL):
            listed = re.findall(rb"<([0-9A-Fa-f]+)>", chars)
            for offset, char in enumerate(listed[: int(last, 16) - int(first, 16) + 1]):
                found[int(first, 16) + offset] = bytes.fromhex(char.decode()).decode("utf-16-be")
        for first, last, start in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", block):
            for offset in range(int(last, 16) - int(first, 16) + 1):
                found[int(first, 16) + offset] = chr(int(start, 16) + offset)
    return found


_ESCAPES = {b"n": b"\n", b"r": b"\r", b"t": b"\t", b"b": b"\b", b"f": b"\f"}


def _literal(raw: bytes) -> bytes:
    def one(match: re.Match[bytes]) -> bytes:
        code = match.group(1)
        return bytes([int(code, 8)]) if code[:1].isdigit() else _ESCAPES.get(code, code)

    return re.sub(rb"\\([0-7]{1,3}|.)", one, raw, flags=re.DOTALL)


def pages(pdf: bytes) -> list[str]:
    objects = _objects(pdf)
    fonts: dict[bytes, dict[int, str]] = {}
    for body in objects.values():
        for name, number in re.findall(rb"/(F\d+(?:\+\d+)?)\s+(\d+) 0 R", body):
            unicode_map = re.search(rb"/ToUnicode\s+(\d+) 0 R", objects.get(int(number), b""))
            if unicode_map:
                fonts[name] = _map(_stream(objects[int(unicode_map.group(1))]))
    kids = next(re.search(rb"/Kids\s*\[(.*?)\]", body, re.DOTALL) for body in objects.values() if b"/Kids" in body)
    found = []
    for number in re.findall(rb"(\d+) 0 R", kids.group(1)):
        contents = re.search(rb"/Contents\s+(\d+) 0 R", objects[int(number)])
        font: dict[int, str] = {}
        text = []
        operators = rb"/(F\d+(?:\+\d+)?)\s+[\d.]+\s+Tf|\(((?:\\.|[^\\()])*)\)\s*Tj|(T\*|ET)"
        for name, raw, end in re.findall(operators, _stream(objects[int(contents.group(1))]), re.DOTALL):
            if name:
                font = fonts.get(name, {})
            elif end:
                text.append(" ")
            else:
                text.append("".join(font.get(code, chr(code)) for code in _literal(raw)))
        found.append(" ".join("".join(text).split()))
    return found


def text(pdf: bytes) -> str:
    return " ".join(pages(pdf))

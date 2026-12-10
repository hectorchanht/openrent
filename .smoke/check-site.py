#!/usr/bin/env python3
"""check-site.py — Dawn landing smoke check. FAILS (exit 1) when a landing is broken.

Canonical source: github.com/hectorchanht/dawn-test-kit  landing/check-site.py
Landing repos carry a byte-identical vendored copy at .smoke/check-site.py (a
dot-dir, so the deploy gate never ships it); do not edit the copy, edit the
canonical one (tests: landing/test_check_site.py) and re-vendor.

Checks, against the LIVE site and/or the REPO tree:
  text      homepage visible text (rendered DOM) >= --min-text chars
  goal      an END GOAL section is present (EN "end goal" or 最終目標/終極目標)
  roadmap   a ROADMAP section is present (EN "roadmap" or 路線圖)
  og        og:image is declared, resolves (HTTP 200 / file exists) and is 1200x630
  lang      EN and 繁中 language-toggle markers are both present
  assets    every homepage asset (img/script/link/source/video/audio) resolves
            (live: HTTP status < 400; repo: same-site files exist)

Usage:
  check-site.py                       # repo = the repo holding .smoke/, live = its canonical URL
  check-site.py --repo DIR            # repo tree only (add --live URL for both)
  check-site.py --live https://x.dawnstudio.app/
  check-site.py --json                # machine-readable result
Exit: 0 all pass, 1 any check failed, 2 usage / cannot load the page at all.

Rendering: text/goal/roadmap/lang read the rendered DOM (many landings fill
their copy from a JS i18n table). A headless Chrome is found via $CHECK_SITE_CHROME,
Google Chrome, or Playwright's cached chrome-headless-shell. Without one the
raw HTML is used and the result says renderer=raw (never silently).
Stdlib only, Python >= 3.8.
"""
import argparse
import glob
import html
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

VERSION = "1.0.0"
MIN_TEXT = 800
OG_SIZE = (1200, 630)
UA = "dawn-check-site/" + VERSION
TIMEOUT = 20

GOAL_RE = re.compile(r"end\s+goal|最終目標|終極目標", re.I)
ROADMAP_RE = re.compile(r"road\s*map|路線圖", re.I)
# A language toggle is a control (button / link / role=button) whose own text says 繁中.
# English is marked by a control saying EN/English (two-button or "繁中 / EN" toggles),
# or, for a single "繁中" flip button, by English-variant markup the toggle swaps.
LANG_CTRL_RE = re.compile(r"(?is)<(button|a)\b[^>]*>(.*?)</\1\s*>|<[a-z]+\b[^>]*role=[\"']button[^>]*>([^<]*)<")
LANG_ZH_TEXT = re.compile(r"繁中|繁體")
LANG_EN_TEXT = re.compile(r"\bEN\b|\bEnglish\b")
LANG_EN_MARKUP = re.compile(r"""(?i)data-lang=["']en|\bdata-en\b|<html\b[^>]*\blang=["']en|["']?\ben["']?\s*:\s*[\[{"']""")
ASSET_TAGS = {"img", "script", "link", "source", "video", "audio", "iframe", "embed"}
LINK_RELS_SKIP = {"canonical", "alternate", "preconnect", "dns-prefetch", "me",
                  "author", "license", "next", "prev", "search", "help"}


# ---------------------------------------------------------------- fetch / render

def http_get(url, want_body=True):
    """Return (status, bytes). status 0 = network error."""
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, (r.read() if want_body else b"")
    except urllib.error.HTTPError as e:
        e.close()
        return e.code, b""
    except Exception:  # DNS, TLS, timeout
        return 0, b""


def find_chrome():
    env = os.environ.get("CHECK_SITE_CHROME")
    if env:
        return env if env != "none" and os.path.exists(env) else None
    cands = [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
        "/usr/bin/chromium", "/usr/bin/chromium-browser",
    ]
    home = os.path.expanduser("~")
    for root in (home + "/Library/Caches/ms-playwright", home + "/.cache/ms-playwright"):
        cands += sorted(glob.glob(root + "/chromium_headless_shell-*/*/chrome-headless-shell"), reverse=True)
    for c in cands:
        if os.path.exists(c):
            return c
    return None


def render(target, chrome):
    """Rendered DOM of a URL or file:// path; None if rendering failed."""
    if not chrome:
        return None
    with tempfile.TemporaryDirectory() as prof:
        cmd = [chrome, "--headless", "--disable-gpu", "--no-sandbox", "--no-first-run",
               "--hide-scrollbars", "--user-data-dir=" + prof,
               "--virtual-time-budget=6000", "--dump-dom", target]
        try:
            out = subprocess.run(cmd, capture_output=True, timeout=60)
        except Exception:
            return None
    dom = out.stdout.decode("utf-8", "replace")
    return dom if "<" in dom else None


# ---------------------------------------------------------------- parsing

def visible_text(doc):
    s = re.sub(r"(?is)<!--.*?-->", " ", doc)
    s = re.sub(r"(?is)<(script|style|noscript|template|svg|head)\b.*?</\1\s*>", " ", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def attrs(tag_src):
    return {k.lower(): html.unescape(dq or sq or bare)
            for k, dq, sq, bare in re.findall(
                r'([A-Za-z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))', tag_src)}


def iter_tags(doc):
    clean = re.sub(r"(?is)<!--.*?-->", " ", doc)
    for m in re.finditer(r"(?is)<([a-zA-Z][\w-]*)\b([^>]*)>", clean):
        yield m.group(1).lower(), attrs(m.group(2))


def og_image(doc):
    for tag, a in iter_tags(doc):
        if tag == "meta" and (a.get("property", "").lower() == "og:image" or a.get("name", "").lower() == "og:image"):
            return a.get("content", "").strip() or None
    return None


def canonical(doc):
    for tag, a in iter_tags(doc):
        if tag == "link" and "canonical" in a.get("rel", "").lower().split():
            return a.get("href")
    for tag, a in iter_tags(doc):
        if tag == "meta" and a.get("property", "").lower() == "og:url":
            return a.get("content")
    return None


def asset_refs(doc):
    refs = []
    for tag, a in iter_tags(doc):
        if tag not in ASSET_TAGS:
            continue
        if tag == "link":
            rels = set(a.get("rel", "").lower().split())
            if not rels or rels & LINK_RELS_SKIP:
                continue
            if "href" in a:
                refs.append(a["href"])
            continue
        for key in ("src", "poster"):
            if a.get(key):
                refs.append(a[key])
        for key in ("srcset",):
            if a.get(key):
                refs += [p.strip().split()[0] for p in a[key].split(",") if p.strip()]
    out = []
    for r in refs:
        r = r.strip()
        if not r or r.startswith(("data:", "blob:", "javascript:", "#", "about:")) or "{" in r:
            continue
        if r not in out:
            out.append(r)
    return out


def image_size(b):
    if b[:8] == b"\x89PNG\r\n\x1a\n" and len(b) >= 24:
        return struct.unpack(">II", b[16:24])
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        c = b[12:16]
        if c == b"VP8X":
            return (1 + int.from_bytes(b[24:27], "little"), 1 + int.from_bytes(b[27:30], "little"))
        if c == b"VP8 ":
            w, h = struct.unpack("<HH", b[26:30])
            return (w & 0x3FFF, h & 0x3FFF)
        if c == b"VP8L":
            v = int.from_bytes(b[21:25], "little")
            return ((v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1)
    if b[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(b):
            if b[i] != 0xFF:
                i += 1
                continue
            mk = b[i + 1]
            if mk in (0xD8, 0x01) or 0xD0 <= mk <= 0xD7:
                i += 2
                continue
            seg = struct.unpack(">H", b[i + 2:i + 4])[0]
            if mk in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                h, w = struct.unpack(">HH", b[i + 5:i + 9])
                return (w, h)
            i += 2 + seg
    return None


# ---------------------------------------------------------------- the checks

def lang_markers(dom):
    ctrls = [re.sub(r"(?s)<[^>]+>", " ", (m.group(2) or m.group(3) or "")) for m in LANG_CTRL_RE.finditer(dom)]
    zh_ctrls = [c for c in ctrls if LANG_ZH_TEXT.search(c)]
    zh = bool(zh_ctrls)
    if any(LANG_EN_TEXT.search(c) for c in ctrls if len(c.strip()) <= 20):
        return True, zh, " (EN control)"
    if zh and LANG_EN_MARKUP.search(dom):
        return True, zh, " (繁中 flip + EN markup)"
    return False, zh, ""


def content_checks(text, dom, min_text, renderer):
    res = []
    res.append(("text", len(text) >= min_text, "%d chars (min %d, renderer=%s)" % (len(text), min_text, renderer)))
    res.append(("goal", bool(GOAL_RE.search(text)), "END GOAL marker " + ("found" if GOAL_RE.search(text) else "MISSING")))
    res.append(("roadmap", bool(ROADMAP_RE.search(text)), "ROADMAP marker " + ("found" if ROADMAP_RE.search(text) else "MISSING")))
    en, zh, how = lang_markers(dom)
    res.append(("lang", en and zh, "EN=%s 繁中=%s%s" % ("ok" if en else "MISSING", "ok" if zh else "MISSING", how)))
    return res


def og_check(og, getter):
    if not og:
        return ("og", False, "no og:image meta")
    status, body = getter(og)
    if status != 200:
        return ("og", False, "%s -> %s" % (og, status or "unreachable"))
    size = image_size(body)
    ok = size == OG_SIZE
    return ("og", ok, "%s %s (want %dx%d)" % (og, "%dx%d" % size if size else "unknown-format", OG_SIZE[0], OG_SIZE[1]))


def assets_check(refs, getter):
    bad = []
    for r in refs:
        status, _ = getter(r)
        if status is None:
            continue  # out of scope for this mode
        if status == 0 or status >= 400:
            bad.append("%s -> %s" % (r, status or "unreachable"))
    return ("assets", not bad, ("%d assets ok" % len(refs)) if not bad else "%d/%d broken: %s" % (len(bad), len(refs), "; ".join(bad)))


def check_live(url, min_text, chrome):
    if not url.endswith("/") and urllib.parse.urlparse(url).path in ("",):
        url += "/"
    status, body = http_get(url)
    if status != 200:
        return [("load", False, "%s -> %s" % (url, status or "unreachable"))]
    raw = body.decode("utf-8", "replace")
    dom = render(url, chrome)
    renderer = "chrome" if dom else "raw"
    dom = dom or raw
    res = [("load", True, "%s -> 200" % url)]
    res += content_checks(visible_text(dom), dom, min_text, renderer)

    def live_get(ref):
        return http_get(urllib.parse.urljoin(url, ref))
    res.append(og_check(og_image(raw), live_get))
    res.append(assets_check(asset_refs(raw), lambda r: (live_get(r)[0], b"")))
    return res


def site_root(repo):
    for cand in (repo, os.path.join(repo, "site"), os.path.join(repo, "public"), os.path.join(repo, "dist")):
        if os.path.isfile(os.path.join(cand, "index.html")):
            return cand
    return None


def check_repo(repo, min_text, chrome):
    root = site_root(repo)
    if not root:
        return [("load", False, "no index.html in %s (or site/ public/ dist/)" % repo)], None
    index = os.path.join(root, "index.html")
    with open(index, encoding="utf-8", errors="replace") as f:
        raw = f.read()
    canon = canonical(raw)
    host = urllib.parse.urlparse(canon).netloc if canon else ""
    dom = render("file://" + os.path.abspath(index), chrome)
    renderer = "chrome" if dom else "raw"
    dom = dom or raw
    res = [("load", True, os.path.relpath(index, repo))]
    res += content_checks(visible_text(dom), dom, min_text, renderer)

    def local(ref):
        """Map a ref to a repo file; None when it is another site's asset."""
        u = urllib.parse.urlparse(ref)
        if u.scheme in ("http", "https") or ref.startswith("//"):
            if not host or u.netloc != host:
                return None
            path = u.path
        else:
            path = urllib.parse.urljoin("/", u.path) if not u.path.startswith("/") else u.path
        path = urllib.parse.unquote(path).lstrip("/")
        p = os.path.join(root, path)
        if path == "" or p.endswith("/"):
            p = os.path.join(p, "index.html")
        return p

    def repo_get(ref):
        p = local(ref)
        if p is None:
            return None, b""
        if os.path.isfile(p):
            with open(p, "rb") as f:
                return 200, f.read()
        return 404, b""

    og = og_image(raw)
    if og and repo_get(og)[0] is None:
        res.append(("og", False, "%s is not on this site's host (%s)" % (og, host or "no canonical")))
    else:
        res.append(og_check(og, repo_get))
    res.append(assets_check(asset_refs(raw), lambda r: (repo_get(r)[0], b"")))
    return res, canon


# ---------------------------------------------------------------- main

def default_repo():
    """The repo this copy is vendored into: its own dir, or the parent when it sits
    in a dot-dir such as .smoke/ (dot-paths never ship, so the check stays off the site)."""
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.dirname(here) if os.path.basename(here).startswith(".") else here


def main(argv=None):
    ap = argparse.ArgumentParser(description="Dawn landing smoke check (fails if broken).")
    ap.add_argument("--repo", help="repo tree to check (default: this script's directory when no --live)")
    ap.add_argument("--live", help="live URL to check (default: the repo's canonical URL)")
    ap.add_argument("--no-live", action="store_true", help="skip the live check")
    ap.add_argument("--min-text", type=int, default=MIN_TEXT)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)

    chrome = find_chrome()
    report = {"version": VERSION, "renderer": chrome or "raw", "targets": []}
    repo = a.repo or (None if a.live else default_repo())
    live = a.live
    if repo:
        res, canon = check_repo(repo, a.min_text, chrome)
        report["targets"].append({"target": "repo:" + os.path.abspath(repo), "checks": res})
        if not live and not a.no_live and canon:
            live = canon
    if live and not a.no_live:
        report["targets"].append({"target": "live:" + live, "checks": check_live(live, a.min_text, chrome)})
    if not report["targets"]:
        print("nothing to check", file=sys.stderr)
        return 2

    ok = all(c[1] for t in report["targets"] for c in t["checks"])
    loaded = all(t["checks"] and t["checks"][0][0] == "load" and t["checks"][0][1] for t in report["targets"])
    report["pass"] = ok
    if a.json:
        out = dict(report, targets=[{"target": t["target"], "checks": [
            {"check": n, "pass": p, "detail": d} for n, p, d in t["checks"]]} for t in report["targets"]])
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else:
        for t in report["targets"]:
            print(t["target"])
            for n, p, d in t["checks"]:
                print("  %s %-8s %s" % ("PASS" if p else "FAIL", n, d))
        print("RESULT:", "PASS" if ok else "FAIL")
    if ok:
        return 0
    return 1 if loaded else 2


if __name__ == "__main__":
    sys.exit(main())

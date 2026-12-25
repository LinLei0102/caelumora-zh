#!/usr/bin/env python3
"""Fast concurrent mirror of an itch.io HTML5 (Vite) build into backup/original."""
import os
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

BASE = "https://html-classic.itch.zone/html/16809002-2865879/"
PROXY = os.environ.get("MIRROR_PROXY", "http://127.0.0.1:7897")
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backup", "original"))

EXTS = r"(?:js|css|html|ico|png|jpg|jpeg|webp|svg|gif|ogg|mp3|wav|woff2?|ttf|otf|json|txt|mp4)"
# Only quoted paths that look like real asset references (directory or ./ prefix)
QUOTED = re.compile(
    r"""["'`](\.?/?(?:assets|bgs|bg-sounds|icons|audio|fonts|images|sounds|music|data|locales|i18n|src|public)/[^"'`\n]+?)["'`]|"""
    r"""["'`](\./[A-Za-z0-9._\- /()+]+\.""" + EXTS + r""")["'`]|"""
    r"""url\(\s*["']?(\.?/?[^)'"\n]+\.""" + EXTS + r""")["']?\s*\)""",
    re.VERBOSE | re.I,
)

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE
opener = urllib.request.build_opener(
    urllib.request.ProxyHandler({"https": PROXY, "http": PROXY}),
    urllib.request.HTTPSHandler(context=ctx),
)


def fetch(rel):
    rel = rel.lstrip("/")
    dest = os.path.join(OUT, rel.replace("/", os.sep))
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return rel, "cached", os.path.getsize(dest)
    url = BASE + urllib.parse.quote(rel, safe="/?=&%.-_")
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with opener.open(req, timeout=60) as r:
                data = r.read()
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as f:
                f.write(data)
            return rel, "ok", len(data)
        except urllib.error.HTTPError as e:
            if e.code in (404, 403):
                return rel, f"HTTP {e.code}", 0
            err = str(e)
        except Exception as e:
            err = str(e)
        time.sleep(0.4 * (attempt + 1))
    return rel, "ERR", err


def extract_paths(text):
    out = set()
    for m in QUOTED.finditer(text):
        p = next(g for g in m.groups() if g)
        p = p.split("?")[0]
        if p.startswith("./"):
            p = p[2:]
        elif p.startswith("/"):
            p = p.lstrip("/")
        p = urllib.parse.unquote(p).strip()
        if p and ".." not in p and not p.lower().startswith("http"):
            out.add(p)
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    seen = set()
    files = {}
    missing = set()
    batch = ["index.html"]
    for round_no in range(1, 8):
        todo = [p for p in batch if p not in seen and p not in missing]
        if not todo:
            break
        seen.update(todo)
        print(f"--- round {round_no}: {len(todo)} candidates", flush=True)
        next_batch = set()
        with ThreadPoolExecutor(max_workers=10) as pool:
            futs = {pool.submit(fetch, p): p for p in todo}
            for fut in as_completed(futs):
                rel, status, info = fut.result()
                if status in ("ok", "cached"):
                    files[rel] = info
                    print(f"[{status}] {info:>9} {rel}", flush=True)
                    if rel.endswith((".js", ".css", ".html")):
                        path = os.path.join(OUT, rel.replace("/", os.sep))
                        txt = open(path, encoding="utf-8", errors="replace").read()
                        base_dir = os.path.dirname(rel)
                        for cand in extract_paths(txt):
                            p = cand
                            if p.startswith("assets/"):
                                resolved = p
                            elif p.startswith(("bgs/", "bg-sounds/", "icons/", "audio/", "sounds/", "fonts/", "images/", "music/", "data/")):
                                resolved = p
                            elif p.endswith((".js", ".css")) and "/" not in p:
                                resolved = "assets/" + p
                            elif base_dir in ("", "assets"):
                                resolved = "assets/" + p
                            else:
                                resolved = os.path.normpath(os.path.join(base_dir, p)).replace("\\", "/")
                            if resolved not in seen and resolved not in missing:
                                next_batch.add(resolved)
                else:
                    missing.add(rel)
                    print(f"[{status}] {rel}", flush=True)
        batch = sorted(next_batch)
    print(f"\nTOTAL: {len(files)} files, {sum(files.values())} bytes; MISSING: {len(missing)}", flush=True)
    with open(os.path.join(OUT, "_mirror_manifest.txt"), "w", encoding="utf-8") as f:
        for k in sorted(files):
            f.write(f"{k}\t{files[k]}\n")
    with open(os.path.join(OUT, "_mirror_missing.txt"), "w", encoding="utf-8") as f:
        for m in sorted(missing):
            f.write(m + "\n")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Download one public Instagram reel inside the Cloudflare container."""

import html
import json
import os
import re
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote

import yt_dlp
from curl_cffi import requests as cffi
from yt_dlp.networking.impersonate import ImpersonateTarget

MAX_BYTES = 80 * 1024 * 1024
LINK = re.compile(
    r"^https://(?:www\.)?instagram\.com/"
    r"(?:(?:reel|reels|p|tv)/[A-Za-z0-9_-]{5,40}|[A-Za-z0-9._]{1,30}/(?:reel|reels)/[A-Za-z0-9_-]{5,40})/?$"
)
VIDEO_SUFFIXES = {".mp4", ".mov", ".webm", ".m4v"}


def public_error(error: BaseException) -> str:
    detail = " ".join(str(part).strip() for part in getattr(error, "args", ()) if str(part).strip())
    message = detail or str(error).strip() or type(error).__name__
    cleaned = re.sub(r"sessionid=[^;\s]+", "sessionid=redacted", message)
    cleaned = re.sub(r"[\x00-\x1f]", " ", cleaned)
    return cleaned.strip()[:300] or "Instagram did not return a video."


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        path = self.path.split("?", 1)[0]
        sys.stderr.write(f"{self.command} {path}\n")

    def do_GET(self) -> None:
        if self.path.split("?", 1)[0] != "/health":
            self._json(404, {"error": "not_found"})
            return
        body = b"ok"
        self.send_response(200)
        self.send_header("content-type", "text/plain")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        if self.path.split("?", 1)[0] == "/playable":
            self._playable()
            return
        if self.path.split("?", 1)[0] != "/download":
            self._json(404, {"error": "not_found"})
            return
        length = int(self.headers.get("content-length") or "0")
        if length <= 0 or length > 4_096:
            self._json(400, {"error": "expected a reel url"})
            return
        try:
            payload = json.loads(self.rfile.read(length))
            url = payload.get("url") if isinstance(payload, dict) else None
        except (json.JSONDecodeError, ValueError):
            self._json(400, {"error": "expected a reel url"})
            return
        if not isinstance(url, str) or not LINK.match(url):
            self._json(400, {"error": "expected a public Instagram reel or post url"})
            return
        try:
            path, facts = download(url)
        except Exception as error:
            self._json(422, {"error": public_error(error)})
            return
        try:
            size = path.stat().st_size
            if size <= 0 or size > MAX_BYTES or path.suffix.lower() not in VIDEO_SUFFIXES:
                self._json(422, {"error": "Instagram did not return a video of an accepted size."})
                return
            self.send_response(200)
            self.send_header("content-type", "video/mp4")
            self.send_header("content-length", str(size))
            if facts:
                self.send_header("x-reel-facts", quote(json.dumps(facts, ensure_ascii=False), safe=""))
            self.end_headers()
            with path.open("rb") as handle:
                while True:
                    chunk = handle.read(1024 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        finally:
            path.unlink(missing_ok=True)

    def _playable(self) -> None:
        """Sends back the posted MP4 as iOS plays it: the same video stream, AAC audio in place of Studio's Opus, and the
        index at the front."""
        length = int(self.headers.get("content-length") or "0")
        if length <= 0 or length > MAX_BYTES:
            self._json(400, {"error": "expected an mp4 of an accepted size"})
            return
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory, "in.mp4")
            target = Path(directory, "out.mp4")
            with source.open("wb") as handle:
                left = length
                while left > 0:
                    chunk = self.rfile.read(min(left, 1024 * 1024))
                    if not chunk:
                        break
                    handle.write(chunk)
                    left -= len(chunk)
            if left:
                self._json(400, {"error": "the upload ended early"})
                return
            done = subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-i", str(source), "-map", "0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                 "-movflags", "+faststart", str(target)],
                capture_output=True, timeout=300,
            )
            if done.returncode != 0 or not target.exists():
                self._json(422, {"error": public_error(RuntimeError(done.stderr.decode(errors="replace")[-300:]))})
                return
            size = target.stat().st_size
            self.send_response(200)
            self.send_header("content-type", "video/mp4")
            self.send_header("content-length", str(size))
            self.end_headers()
            with target.open("rb") as handle:
                while True:
                    chunk = handle.read(1024 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)

    def _json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def clean_text(value, limit: int) -> str:
    text = re.sub(r"\S+@\S+\.\S+|https?://\S+", " ", str(value or ""))
    return re.sub(r"\s+", " ", re.sub(r"[\x00-\x1f]", " ", text)).strip()[:limit]


def count(value):
    return value if isinstance(value, int) and value >= 0 else None


def reel_facts(info) -> dict:
    if not isinstance(info, dict):
        return {}
    raw_date = str(info.get("upload_date") or "")
    facts = {
        "date": f"{raw_date[0:4]}-{raw_date[4:6]}-{raw_date[6:8]}" if re.fullmatch(r"\d{8}", raw_date) else None,
        # yt-dlp titles Instagram media "Video by <handle>"; the caption is the real title.
        "caption": clean_text(info.get("description"), 220) or None,
        "creator": clean_text(info.get("uploader"), 80) or None,
        "likes": count(info.get("like_count")),
        "comments": count(info.get("comment_count")),
        "views": count(info.get("view_count")),
    }
    handle = str(info.get("channel") or "")
    if re.fullmatch(r"[A-Za-z0-9._]{1,30}", handle):
        facts["handle"] = handle
        facts.update(profile_facts(handle))
    return {key: value for key, value in facts.items() if value not in (None, "")}


PROFILE_COUNTS = re.compile(r"^([\d.,]+[KMB]?) Followers, ([\d.,]+[KMB]?) Following, ([\d.,]+[KMB]?) Posts")


def profile_facts(handle: str) -> dict:
    """Public counts and bio from the profile page meta tags. Best effort: a miss only drops stats."""
    try:
        page = cffi.get(f"https://www.instagram.com/{handle}/", impersonate="chrome146", timeout=15)
        if page.status_code != 200:
            return {}
        text = page.text
    except Exception:
        return {}
    facts = {}
    og = re.search(r'<meta property="og:description" content="([^"]*)"', text)
    counts = PROFILE_COUNTS.match(html.unescape(og.group(1))) if og else None
    if counts:
        facts["followers"], _, facts["posts"] = counts.groups()
    meta = re.search(r'<meta content="([^"]*)" name="description"', text)
    bio = re.search(r'on Instagram: "(.*)"', html.unescape(meta.group(1)), re.S) if meta else None
    if bio:
        facts["bio"] = clean_text(bio.group(1), 160)
    return facts


def download(url: str) -> tuple[Path, dict]:
    with tempfile.TemporaryDirectory(prefix="reel-") as directory:
        cookie = cookie_file(directory)
        options = {
            "outtmpl": str(Path(directory) / "%(id)s.%(ext)s"),
            "format": "best[ext=mp4]/best",
            "merge_output_format": "mp4",
            "quiet": True,
            "noplaylist": True,
            "noprogress": True,
            "retries": 3,
            "fragment_retries": 3,
            "socket_timeout": 30,
            "max_filesize": MAX_BYTES,
            # yt-dlp 2026 rejects a plain string here. chrome-146 matches curl_cffi's chrome146.
            "impersonate": ImpersonateTarget.from_str("chrome-146"),
            "restrictfilenames": True,
        }
        if cookie is not None:
            options["cookiefile"] = str(cookie)
        with yt_dlp.YoutubeDL(options) as ydl:
            info = ydl.extract_info(url, download=True)
            path = saved_path(ydl, info, directory)
        if path is None or not path.exists():
            raise RuntimeError("Instagram sent an empty media response.")
        kept = Path(directory).parent / f"kept-{path.name}"
        path.replace(kept)
        return kept, reel_facts(info)


def saved_path(ydl, info, directory: str):
    requested = (info or {}).get("requested_downloads") or []
    for item in requested:
        filepath = item.get("filepath")
        if filepath and Path(filepath).exists():
            return Path(filepath)
    if info:
        candidate = Path(ydl.prepare_filename(info))
        if candidate.exists():
            return candidate
        mp4 = candidate.with_suffix(".mp4")
        if mp4.exists():
            return mp4
    videos = [path for path in Path(directory).iterdir() if path.suffix.lower() in VIDEO_SUFFIXES]
    return videos[0] if videos else None


def cookie_file(directory: str):
    session = os.environ.get("INSTAGRAM_SESSIONID", "").strip()
    if not session or any(char in session for char in "\r\n\t ;"):
        return None
    path = Path(directory) / "cookies.txt"
    path.write_text(
        "# Netscape HTTP Cookie File\n"
        f".instagram.com\tTRUE\t/\tTRUE\t0\tsessionid\t{session}\n",
        encoding="utf-8",
    )
    path.chmod(0o600)
    return path


def main() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", 8080), Handler)
    server.serve_forever()


if __name__ == "__main__":
    main()

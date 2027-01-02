#!/usr/bin/env python3
"""Local SensMe storage, animated artwork lookup and optional static web server; standard library only."""
import argparse
import concurrent.futures
import html.parser
import json
import os
from pathlib import Path
import re
import sqlite3
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
APPLE_HOSTS = {'itunes.apple.com', 'music.apple.com'}
VIDEO_HOSTS = {'mvod.itunes.apple.com', 'mvod.itunes.apple.com.edgesuite.net'}


def normalize(value):
    return ''.join(c for c in unicodedata.normalize('NFKD', str(value)).lower()
                   if c.isalnum() and not unicodedata.combining(c))


def album_name(value):
    return normalize(re.sub(r'\s*(?:[-–—]\s*|\(\s*|\[\s*)(?:single|ep)\s*[)\]]?\s*$', '', value, flags=re.I))


def artist_matches(expected, actual):
    split = lambda s: {normalize(p) for p in re.split(r'\s*(?:&|,|;|\bfeat\.?|\bft\.?|\bwith\b)\s*', s, flags=re.I) if normalize(p)}
    return normalize(expected) == normalize(actual) or bool(split(expected) & split(actual))


def walk(value, depth=0):
    if depth > 48:
        return
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from walk(child, depth + 1)
    elif isinstance(value, list):
        for child in value:
            yield from walk(child, depth + 1)
    elif isinstance(value, str) and value.startswith(('{', '[')):
        try:
            yield from walk(json.loads(value), depth + 1)
        except (ValueError, RecursionError):
            pass


def valid_video(url):
    try:
        parsed = urllib.parse.urlsplit(url)
        return parsed.scheme == 'https' and parsed.hostname in VIDEO_HOSTS and not parsed.username and not parsed.password and parsed.path.endswith('.m3u8')
    except (ValueError, TypeError):
        return False


class SerializedData(html.parser.HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.active = False
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == 'script':
            self.active = dict(attrs).get('id') == 'serialized-server-data'

    def handle_endtag(self, tag):
        if tag == 'script':
            self.active = False

    def handle_data(self, data):
        if self.active:
            self.parts.append(data)


def apple_motion_url(page, identifier):
    parser = SerializedData()
    parser.feed(page)
    if not parser.parts:
        raise ValueError('Apple metadata unavailable')
    payload = json.loads(''.join(parser.parts))
    for node in walk(payload):
        if 'videoArtwork' not in node and 'tallVideoArtwork' not in node:
            continue
        descriptor = node.get('contentDescriptor') or {}
        ids = [node.get('id'), (descriptor.get('identifiers') or {}).get('storeAdamID')]
        ids.extend(item.get('id') for item in walk(descriptor))
        if str(identifier) not in map(str, ids):
            continue
        for key in ('videoArtwork', 'tallVideoArtwork'):
            for artwork in walk(node.get(key)):
                url = artwork.get('video')
                if valid_video(url):
                    return url
    return ''


class AppleRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urllib.parse.urlsplit(newurl)
        if target.scheme != 'https' or target.hostname not in APPLE_HOSTS:
            raise ValueError('Unexpected upstream redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def load_text(url):
    target = urllib.parse.urlsplit(url)
    if target.scheme != 'https' or target.hostname not in APPLE_HOSTS:
        raise ValueError('Invalid upstream')
    request = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 WalkmanArtwork/5.0', 'Accept': 'application/json,text/html'})
    with urllib.request.build_opener(AppleRedirect()).open(request, timeout=7) as response:
        data = response.read(4 * 1024 * 1024 + 1)
        if len(data) > 4 * 1024 * 1024:
            raise ValueError('Metadata too large')
        return data.decode('utf-8')


def lookup(artist, album, load=load_text):
    candidates, seen = [], set()
    for entity in ('album', 'song'):
        query = urllib.parse.urlencode({'term': artist + ' ' + album, 'entity': entity, 'country': 'es', 'limit': 25})
        catalog = json.loads(load('https://itunes.apple.com/search?' + query))
        for entry in catalog.get('results', []):
            identifier = str(entry.get('collectionId', ''))
            if identifier.isdigit() and identifier not in seen and artist_matches(artist, entry.get('artistName', '')) and album_name(album) == album_name(entry.get('collectionName', '')):
                seen.add(identifier)
                candidates.append(entry)
        if candidates:
            break
    candidates.sort(key=lambda e: normalize(e.get('collectionName', '')) != normalize(album))
    for entry in candidates[:2]:
        url = apple_motion_url(load('https://music.apple.com/es/album/' + str(entry['collectionId'])), entry['collectionId'])
        if url:
            return {'status': 'found', 'url': url}
    return {'status': 'missing', 'url': ''}


SENSME_CHANNELS = {'energetic', 'relax', 'upbeat', 'mellow', 'lounge', 'emotional', 'dance', 'extreme'}


def sensme(path, payload):
    if not isinstance(payload, dict) or set(payload) not in ({'keys'}, {'entries'}):
        raise ValueError
    writing = 'entries' in payload
    keys = payload['entries'] if writing else payload['keys']
    if not isinstance(keys, dict if writing else list) or not 1 <= len(keys) <= 250:
        raise ValueError
    if any(not isinstance(key, str) or not re.fullmatch('[a-f0-9]{64}', key) for key in keys):
        raise ValueError
    with sqlite3.connect(path, timeout=10) as db:
        if writing:
            for tags in keys.values():
                if (not isinstance(tags, list) or len(tags) > len(SENSME_CHANNELS)
                        or any(not isinstance(tag, str) or tag not in SENSME_CHANNELS for tag in tags)
                        or len(set(tags)) != len(tags)):
                    raise ValueError
            db.executemany('INSERT OR REPLACE INTO sensme VALUES (?, ?)',
                           [(key, json.dumps(tags)) for key, tags in keys.items()])
            return {'saved': len(keys)}
        placeholders = ','.join('?' for _ in keys)
        rows = db.execute(f'SELECT key, tags FROM sensme WHERE key IN ({placeholders})', keys)
        return {key: json.loads(tags) for key, tags in rows}


class ArtworkService:
    def __init__(self, path, search=lookup):
        self.path, self.search = str(path), search
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(self.path) as db:
            db.execute('CREATE TABLE IF NOT EXISTS sensme (key TEXT PRIMARY KEY, tags TEXT NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS artwork (key TEXT PRIMARY KEY, result TEXT NOT NULL, checked REAL NOT NULL)')
        self.lock = threading.Lock()
        self.pending = {}
        self.slots = threading.BoundedSemaphore(3)

    def get(self, artist, album):
        key = json.dumps([normalize(artist), album_name(album)])
        with sqlite3.connect(self.path, timeout=10) as db:
            row = db.execute('SELECT result, checked FROM artwork WHERE key=?', (key,)).fetchone()
        previous = json.loads(row[0]) if row else None
        if previous and time.time() - row[1] < (30 if previous['status'] == 'found' else 7) * 86400:
            return {**previous, 'cached': True}
        with self.lock:
            future = self.pending.get(key)
            owner = future is None
            if owner:
                future = concurrent.futures.Future()
                self.pending[key] = future
        if not owner:
            return future.result(timeout=90)
        try:
            with self.slots:
                result = self.search(artist, album)
            result = {**result, 'checkedAt': time.time()}
            if result['status'] not in ('found', 'missing') or (result['status'] == 'found' and not valid_video(result['url'])):
                raise ValueError('Invalid artwork result')
            with sqlite3.connect(self.path, timeout=10) as db:
                db.execute('INSERT OR REPLACE INTO artwork VALUES (?, ?, ?)', (key, json.dumps(result), result['checkedAt']))
            future.set_result(result)
            return result
        except Exception as error:
            # Keep known working URLs through transient network failures, without
            # caching failures as permanently missing artwork.
            if previous and previous['status'] == 'found':
                result = {**previous, 'cached': True, 'stale': True}
                future.set_result(result)
                return result
            future.set_exception(error)
            raise
        finally:
            with self.lock:
                self.pending.pop(key, None)


def handler(service, root=ROOT, api_only=False):
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(root), **kwargs)

        def log_message(self, *_):
            pass  # Album names and request URLs do not enter access logs.

        def origin_allowed(self):
            origin = self.headers.get('Origin')
            if not origin or origin == 'null':
                return True
            parsed = urllib.parse.urlsplit(origin)
            return parsed.scheme in ('http', 'https') and (parsed.netloc == self.headers.get('Host') or parsed.hostname in ('localhost', '127.0.0.1', '::1'))

        def respond(self, status, value):
            body = json.dumps(value, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            if self.headers.get('Origin') and self.origin_allowed():
                self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
                self.send_header('Vary', 'Origin')
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            if urllib.parse.urlsplit(self.path).path != '/api/sensme':
                return self.respond(404, {'error': 'Not found'})
            origin = self.headers.get('Origin')
            host = self.headers.get('Host', '')
            if origin and origin not in ('http://' + host, 'https://' + host):
                return self.respond(403, {'error': 'Origin not allowed'})
            if self.headers.get_content_type() != 'application/json':
                return self.respond(415, {'error': 'Expected JSON'})
            try:
                size = int(self.headers.get('Content-Length', 0))
                if not 0 < size <= 65536:
                    return self.respond(413, {'error': 'Invalid request size'})
                data = sensme(service.path, json.loads(self.rfile.read(size)))
            except (ValueError, RecursionError):
                return self.respond(400, {'error': 'Invalid SensMe data'})
            except sqlite3.Error:
                return self.respond(503, {'error': 'SensMe storage unavailable'})
            return self.respond(200, data)

        def do_GET(self):
            parsed = urllib.parse.urlsplit(self.path)
            if parsed.path == '/api/animated-artwork':
                if not self.origin_allowed():
                    return self.respond(403, {'error': 'Origin not allowed'})
                query = urllib.parse.parse_qs(parsed.query)
                artist, album = query.get('artist', [''])[0].strip(), query.get('album', [''])[0].strip()
                if not artist or not album or max(len(artist), len(album)) > 300:
                    return self.respond(400, {'error': 'Artist and album names are required (up to 300 characters)'})
                try:
                    return self.respond(200, service.get(artist, album))
                except Exception:
                    return self.respond(503, {'error': 'Artwork lookup temporarily unavailable'})
            if parsed.path == '/api/health':
                return self.respond(200, {'status': 'ok'})
            # Serve only the web app, never the source tree, caches or dotfiles.
            path = urllib.parse.unquote(parsed.path)
            allowed = {'index.html', 'config.js', 'manifest.json', 'sw.js', 'version.json'}
            folder = path.lstrip('/').split('/')[0]
            if api_only or '..' in path.split('/') or any(p.startswith('.') for p in path.split('/') if p) or (path not in ('', '/') and path.lstrip('/') not in allowed and folder not in {'js', 'css', 'icons', 'images', 'backgrounds', 'vendor', 'sounds'}):
                return self.respond(404, {'error': 'Not found'})
            candidate = (Path(root) / path.lstrip('/')).resolve()
            if not candidate.is_relative_to(Path(root).resolve()) or candidate.is_dir() and path not in ('', '/'):
                return self.respond(404, {'error': 'Not found'})
            return super().do_GET()
    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8766)
    parser.add_argument('--api-only', action='store_true')
    parser.add_argument('--cache', default=os.environ.get('ARTWORK_CACHE_PATH', str(Path.home() / '.cache/walkman/artwork.sqlite3')))
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), handler(ArtworkService(args.cache), api_only=args.api_only))
    print(f'WALKMAN Python artwork service: http://{args.host}:{args.port}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()

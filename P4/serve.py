#!/usr/bin/env python3
"""Starts Dual Track on this computer only and opens it in your browser.

It also does one job for the page: fetching your calendar feed link, which a web page
may not read by itself. The link is never written to disk or printed.
"""
import functools, http.client, http.server, ipaddress, json, os, socket, ssl, sys, threading, webbrowser
import urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
MAX_FEED = 5 * 1024 * 1024


class FeedError(Exception):
    pass


def check_url(url):
    """Only https links to public addresses, so this cannot be used to probe your own network."""
    try:
        parts = urllib.parse.urlsplit(url)
        port = parts.port or 443
    except ValueError:
        raise FeedError('bad_link')
    if parts.scheme != 'https' or not parts.hostname or parts.username:
        raise FeedError('not_public')
    try:
        found = socket.getaddrinfo(parts.hostname, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError):
        raise FeedError('offline')
    for entry in found:
        if not ipaddress.ip_address(entry[4][0].split('%')[0]).is_global:
            raise FeedError('not_public')


class CheckedRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch_feed(url):
    check_url(url)
    request = urllib.request.Request(url, headers={'User-Agent': 'dual-track', 'Accept': 'text/calendar'})
    try:
        with urllib.request.build_opener(CheckedRedirects).open(request, timeout=20) as response:
            body = response.read(MAX_FEED + 1)
    except urllib.error.HTTPError:
        raise FeedError('rejected')
    except urllib.error.URLError as error:
        raise FeedError('certificate' if isinstance(error.reason, ssl.SSLCertVerificationError) else 'offline')
    except (OSError, http.client.HTTPException, ValueError):
        raise FeedError('offline')
    if len(body) > MAX_FEED:
        raise FeedError('too_big')
    if b'BEGIN:VCALENDAR' not in body[:2000]:
        raise FeedError('not_calendar')
    return body


class Handler(http.server.SimpleHTTPRequestHandler):
    # Some computers guess these wrongly, which stops the app from loading.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
                      '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.gz': 'application/gzip'}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def reply(self, status, kind, body):
        self.send_response(status)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def from_the_app(self):
        """Refuse requests that other websites could send through your browser."""
        port = self.server.server_address[1]
        hosts = {f'localhost:{port}', f'127.0.0.1:{port}'}
        origin = self.headers.get('Origin')
        return (self.headers.get('Host') in hosts
                and self.headers.get('X-Dual-Track') == '1'
                and (origin is None or origin in {f'http://{h}' for h in hosts}))

    def do_POST(self):
        if self.path != '/feed' or not self.from_the_app():
            return self.reply(403, 'application/json', b'{"error": "forbidden"}')
        try:
            length = int(self.headers.get('Content-Length') or 0)
            if not 0 < length <= 4096:
                raise FeedError('bad_link')
            url = json.loads(self.rfile.read(length))['url']
            if not isinstance(url, str):
                raise FeedError('bad_link')
            self.reply(200, 'text/calendar; charset=utf-8', fetch_feed(url.strip()))
        except FeedError as error:
            self.reply(502, 'application/json', json.dumps({'error': str(error)}).encode())
        except (ValueError, KeyError, TypeError):
            self.reply(400, 'application/json', b'{"error": "bad_link"}')

    def log_message(self, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    try:
        server = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Handler, directory=ROOT))
    except OSError:
        sys.exit(f'Port {port} is busy. Close the other copy, or run: python3 serve.py {port + 1}')
    url = f'http://localhost:{port}/'
    print(f'Dual Track is running at {url}\nKeep this window open. Press Ctrl+C to stop.')
    threading.Timer(0.6, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')


if __name__ == '__main__':
    main()

"""Optional zero-dependency local HTTP server for the Ecommerce Sales & Profit Dashboard."""
import http.server
import os
import socketserver
import webbrowser

PREFERRED_PORTS = [8765, 8766, 8767, 8800, 0]
DIRECTORY = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def create_server():
    last_err = None
    for port in PREFERRED_PORTS:
        try:
            return ReusableTCPServer(("127.0.0.1", port), Handler)
        except OSError as exc:
            last_err = exc
    raise RuntimeError(f"Could not bind a local port: {last_err}")


if __name__ == "__main__":
    with create_server() as httpd:
        port = httpd.server_address[1]
        url = f"http://127.0.0.1:{port}/index.html"
        print(f"Serving dashboard from: {DIRECTORY}")
        print(f"Open in browser: {url} (Press Ctrl+C to stop)")
        webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")

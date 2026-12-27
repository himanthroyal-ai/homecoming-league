"""Serve web/ on the first port nobody else is using.  Run: python serve.py [--open]"""
import functools, http.server, pathlib, socket, sys, webbrowser

WEB = pathlib.Path(__file__).resolve().parent / "web"


class Server(http.server.ThreadingHTTPServer):
    # Windows lets two programs share a port when address reuse is on, and requests can
    # then reach the wrong one. Demand sole use instead.
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(WEB))
    for port in range(8431, 8451):
        try:
            server = Server(("127.0.0.1", port), handler)
        except OSError:
            continue
        url = f"http://127.0.0.1:{port}"
        print("Homecoming League:", url, flush=True)
        if "--open" in sys.argv:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        return
    sys.exit("No free port between 8431 and 8450.")


if __name__ == "__main__":
    main()

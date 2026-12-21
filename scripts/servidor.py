"""Servidor local ligero para abrir MesaViva en el PC y en el móvil (Wi-Fi)."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import threading
import time
import webbrowser

ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        # Registro limpio y legible
        print(f"  [{self.log_date_time_string()}] {args[0]}")


def get_local_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def create_server(preferred_ports=(8080, 8081, 8765, 0)):
    handler = partial(QuietHandler, directory=str(ROOT))
    for port in preferred_ports:
        try:
            return ThreadingHTTPServer(("0.0.0.0", port), handler)
        except OSError:
            continue
    raise RuntimeError("No se encontró ningún puerto libre para iniciar el servidor.")


def main():
    server = create_server()
    port = server.server_address[1]
    local_ip = get_local_ip()
    pc_url = f"http://localhost:{port}/"
    mobile_url = f"http://{local_ip}:{port}/"

    print("============================================================")
    print("  MesaViva - Planificador Familiar de Comidas (PWA)")
    print("============================================================")
    print()
    print(f"  En este PC:                   {pc_url}")
    if local_ip != "127.0.0.1":
        print(f"  En tu móvil (misma Wi-Fi):    {mobile_url}")
    print()
    print("  No cierres esta ventana mientras uses la app.")
    print("  Pulsa Ctrl+C para detener el servidor.")
    print()

    def open_browser():
        time.sleep(0.4)
        webbrowser.open(pc_url)

    threading.Thread(target=open_browser, daemon=True).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()

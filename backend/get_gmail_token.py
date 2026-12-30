"""One-time helper to generate GMAIL_REFRESH_TOKEN for sending OTPs directly from your Gmail.

Usage (on your PC, with zero extra packages):
    python backend/get_gmail_token.py

Requires a Google Cloud OAuth 2.0 Web Client ID & Secret with:
  1. Gmail API enabled in Google Cloud Console.
  2. Redirect URI added under Authorized redirect URIs:
       http://127.0.0.1:8765/callback
  3. Your Gmail account added as a Test user (or Consent Screen published In production).
"""
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen
import webbrowser

REDIRECT_URI = "http://127.0.0.1:8765/callback"
SCOPE = "https://www.googleapis.com/auth/gmail.send"


def main() -> None:
    client_id = input("Paste your Google Web Client ID: ").strip()
    client_secret = input("Paste your Google Web Client Secret: ").strip()
    if not client_id or not client_secret:
        raise SystemExit("Both Client ID and Client Secret are required.")

    auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": client_id,
        "redirect_uri": REDIRECT_URI,
        "response_type": "code",
        "scope": SCOPE,
        "access_type": "offline",
        "prompt": "consent",
    })

    captured: dict[str, str] = {}

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            if "code" in qs:
                captured["code"] = qs["code"][0]
                body = b"<h2>Done! You can close this tab and check your terminal.</h2>"
            else:
                captured["error"] = qs.get("error", ["unknown_error"])[0]
                body = f"<h2>Error: {captured['error']}</h2>".encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format, *args):
            return

    server = HTTPServer(("127.0.0.1", 8765), Handler)
    print("\nOpening Google consent page in your browser...")
    print("If it does not open automatically, visit:\n" + auth_url)
    webbrowser.open(auth_url)

    server.handle_request()
    server.server_close()

    if "code" not in captured:
        raise SystemExit(f"Authorization failed: {captured.get('error', 'no code received')}")

    data = urlencode({
        "code": captured["code"],
        "client_id": client_id,
        "client_secret": client_secret,
        "redirect_uri": REDIRECT_URI,
        "grant_type": "authorization_code",
    }).encode("utf-8")
    req = Request(
        "https://oauth2.googleapis.com/token",
        data=data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urlopen(req, timeout=15) as resp:
            tokens = json.loads(resp.read().decode("utf-8"))
    except HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")
        raise SystemExit(
            f"\nToken exchange failed (HTTP {exc.code}): {err_body}\n"
            "Double-check that the Web Client Secret matches the exact Web Client ID "
            "(if you can't view it, click '+ Add secret' in Google Cloud Console and use the new one)."
        ) from exc

    refresh_token = tokens.get("refresh_token")
    if not refresh_token:
        raise SystemExit("Google did not return a refresh_token. Try again and ensure prompt=consent.")

    print("\nPaste these 4 values into Render -> Environment (NEVER commit them to Git):")
    print(f"GMAIL_CLIENT_ID={client_id}")
    print(f"GMAIL_CLIENT_SECRET={client_secret}")
    print(f"GMAIL_REFRESH_TOKEN={refresh_token}")
    print("DEFAULT_FROM_EMAIL=<your-gmail-address>@gmail.com")


if __name__ == "__main__":
    main()

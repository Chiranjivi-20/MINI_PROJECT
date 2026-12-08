# Serves public user profiles from the shared JSON account store.
import json
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit


BACKEND_DIR = Path(__file__).resolve().parent
USERS_FILE = Path(os.environ.get("USERS_FILE", BACKEND_DIR / "data" / "users.json"))
HOST = os.environ.get("USER_DIRECTORY_HOST", "127.0.0.1")
PORT = int(os.environ.get("USER_DIRECTORY_PORT", "3002"))


def read_users():
    try:
        with USERS_FILE.open(encoding="utf-8") as users_file:
            users = json.load(users_file)
    except FileNotFoundError:
        return []

    if not isinstance(users, list):
        raise ValueError("User store must contain a JSON array.")
    return users


def public_profiles():
    profiles = []
    for user in read_users():
        if not isinstance(user, dict):
            continue
        user_id = user.get("id")
        name = user.get("name")
        if not isinstance(user_id, str) or not isinstance(name, str):
            continue
        profiles.append(public_profile(user))

    return profiles


def public_profile(user, include_resume=False):
    profile = {
        "id": user["id"],
        "name": user["name"],
        "description": user.get("description") if isinstance(user.get("description"), str) else "",
        "avatar": user.get("avatar") if isinstance(user.get("avatar"), str) else "",
        "teachingSkills": public_string_list(user.get("teachingSkills")),
        "learningSkills": public_string_list(user.get("learningSkills")),
        "languages": public_string_list(user.get("languages")),
        "linkedinUrl": public_linkedin_url(user.get("linkedinUrl")),
    }
    if include_resume:
        profile["resume"] = public_resume(user.get("resume"))
    return profile


def public_string_list(value):
    if not isinstance(value, list):
        return []
    return [entry for entry in value if isinstance(entry, str)]


def public_linkedin_url(value):
    if not isinstance(value, str):
        return ""
    try:
        parsed = urlsplit(value)
        hostname = parsed.hostname
    except ValueError:
        return ""
    if (parsed.scheme not in ("http", "https")
            or hostname not in ("linkedin.com", "www.linkedin.com")
            or parsed.username or parsed.password):
        return ""
    return value


def public_resume(value):
    if not isinstance(value, dict):
        return None
    name = value.get("name")
    data = value.get("data")
    if (not isinstance(name, str) or not name.lower().endswith(".pdf")
            or len(name) > 255 or "/" in name or "\\" in name
            or not isinstance(data, str)
            or len(data) > 4_000_000
            or not re.fullmatch(r"data:application/pdf;base64,[A-Za-z0-9+/]+={0,2}", data)):
        return None
    return {"name": name, "data": data}


class UserDirectoryHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/users":
            profile_id = None
        elif path.startswith("/api/users/"):
            profile_id = unquote(path[len("/api/users/"):])
            if not profile_id or "/" in profile_id:
                self.send_error(404)
                return
        else:
            self.send_error(404)
            return

        try:
            if profile_id is None:
                result = {"users": public_profiles()}
                status = 200
            else:
                user = next(
                    (user for user in read_users()
                     if isinstance(user, dict) and user.get("id") == profile_id
                     and isinstance(user.get("name"), str)),
                    None,
                )
                profile = public_profile(user, include_resume=True) if user else None
                result = {"profile": profile} if profile else {"error": "Profile not found."}
                status = 200 if profile else 404
            body = json.dumps(result, ensure_ascii=False).encode("utf-8")
        except (OSError, ValueError, UnicodeError):
            body = json.dumps({"error": "Could not read the user directory."}).encode("utf-8")
            self.send_response(500)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(body)
            return

        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format_string, *args):
        print(f"User directory: {format_string % args}")


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), UserDirectoryHandler)
    print(f"SkillSwap user directory listening on {HOST}:{PORT}.")
    server.serve_forever()

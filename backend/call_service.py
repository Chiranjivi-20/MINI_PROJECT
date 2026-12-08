"""Authenticated call invitations and LiveKit access tokens."""

from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import time
from threading import Lock
from urllib.parse import unquote, urlsplit
from uuid import uuid4

from livekit import api

import connection_notifications as auth_store


BACKEND_DIR = Path(__file__).resolve().parent
HOST = os.environ.get("CALL_SERVICE_HOST", "127.0.0.1")
PORT = int(os.environ.get("CALL_SERVICE_PORT", "3005"))
RING_TIMEOUT_SECONDS = 45
IDLE_TIMEOUT_SECONDS = 90
TERMINAL_RETENTION_SECONDS = 300
CALLS = {}
CALLS_LOCK = Lock()


class CallApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def load_livekit_environment():
    env_file = BACKEND_DIR / ".env"
    try:
        lines = env_file.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return

    supported_keys = {"LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"}
    for line in lines:
        entry = line.strip()
        if not entry or entry.startswith("#"):
            continue
        key, separator, value = entry.partition("=")
        key = key.strip()
        if not separator or key not in supported_keys or key in os.environ:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        os.environ[key] = value


load_livekit_environment()
LIVEKIT_URL = os.environ.get("LIVEKIT_URL", "").strip()
LIVEKIT_API_KEY = os.environ.get("LIVEKIT_API_KEY", "").strip()
LIVEKIT_API_SECRET = os.environ.get("LIVEKIT_API_SECRET", "").strip()


def livekit_configuration_error():
    if not LIVEKIT_URL or not LIVEKIT_API_KEY or not LIVEKIT_API_SECRET:
        return (
            "Calling is not configured. Set LIVEKIT_URL, LIVEKIT_API_KEY, and "
            "LIVEKIT_API_SECRET in backend/.env."
        )
    try:
        parsed_url = urlsplit(LIVEKIT_URL)
        if (parsed_url.scheme not in ("ws", "wss") or not parsed_url.hostname
                or parsed_url.username or parsed_url.password
                or parsed_url.query or parsed_url.fragment):
            raise ValueError
    except ValueError:
        return "LIVEKIT_URL must be a valid ws:// or wss:// server URL."
    return ""


def require_accepted_connection(user_id, peer_id):
    for request in auth_store.read_notifications():
        if not isinstance(request, dict) or request.get("type") != "connection_request":
            continue
        if request.get("status") != "accepted":
            continue
        if ((request.get("senderId") == user_id and request.get("recipientId") == peer_id)
                or (request.get("senderId") == peer_id and request.get("recipientId") == user_id)):
            return
    raise CallApiError(403, "Calls are available only between accepted connections.")


def expire_calls(now):
    for call_id, call in list(CALLS.items()):
        if call["status"] == "ringing" and now >= call["ringDeadline"]:
            call["status"] = "missed"
            call["finishedAt"] = now
        elif call["status"] == "accepted":
            if any(now - call["lastSeen"].get(user_id, 0) > IDLE_TIMEOUT_SECONDS
                   for user_id in (call["callerId"], call["calleeId"])):
                call["status"] = "ended"
                call["finishedAt"] = now
        if call["status"] in ("missed", "declined", "cancelled", "ended"):
            if now - call["finishedAt"] > TERMINAL_RETENTION_SECONDS:
                del CALLS[call_id]


def public_call(call, user_id):
    is_caller = call["callerId"] == user_id
    return {
        "id": call["id"],
        "peerId": call["calleeId"] if is_caller else call["callerId"],
        "peerName": call["calleeName"] if is_caller else call["callerName"],
        "callType": call["callType"],
        "status": call["status"],
        "initiatedByMe": is_caller,
        "createdAt": call["createdAt"],
    }


def issue_token(call, user):
    configuration_error = livekit_configuration_error()
    if configuration_error:
        raise CallApiError(503, configuration_error)

    sources = ["microphone"]
    if call["callType"] == "video":
        sources.append("camera")
    grant = api.VideoGrants(
        room_join=True,
        room=call["roomName"],
        can_publish=True,
        can_publish_sources=sources,
        can_subscribe=True,
        can_publish_data=False,
    )
    try:
        token = (
            api.AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
            .with_identity(user["id"])
            .with_grants(grant)
            .with_ttl(timedelta(hours=2))
            .to_jwt()
        )
    except (TypeError, ValueError) as error:
        print(f"Could not create LiveKit access token: {error}")
        raise CallApiError(503, "Could not create a LiveKit access token.") from error
    return token


class CallHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/calls/") and path.endswith("/signal"):
            call_id = unquote(path[len("/api/calls/"): -len("/signal")])
            try:
                user = auth_store.signed_in_user(self.headers.get("Cookie", ""))
                self.get_signal(user, call_id)
            except auth_store.ApiError as error:
                self.send_json(error.status, {"error": str(error)})
            except CallApiError as error:
                self.send_json(error.status, {"error": str(error)})
            return
        if path != "/api/calls":
            self.send_json(404, {"error": "Not found."})
            return

        try:
            user = auth_store.signed_in_user(self.headers.get("Cookie", ""))
            now = time.time()
            with CALLS_LOCK:
                expire_calls(now)
                for call in CALLS.values():
                    if (call["status"] == "accepted"
                            and user["id"] in (call["callerId"], call["calleeId"])):
                        call["lastSeen"][user["id"]] = now
                calls = [
                    public_call(call, user["id"])
                    for call in CALLS.values()
                    if user["id"] in (call["callerId"], call["calleeId"])
                ]
            calls.sort(key=lambda call: call["createdAt"], reverse=True)
            self.send_json(200, {
                "calls": calls,
                "liveKitConfigured": not livekit_configuration_error(),
                "configurationError": livekit_configuration_error(),
            })
        except auth_store.ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not load call state: {error}")
            self.send_json(500, {"error": "Could not load call state."})

    def do_POST(self):
        path = urlsplit(self.path).path
        try:
            user = auth_store.signed_in_user(self.headers.get("Cookie", ""))
            if path == "/api/calls":
                self.create_call(user)
                return

            prefix = "/api/calls/"
            if not path.startswith(prefix):
                raise CallApiError(404, "Not found.")
            parts = path[len(prefix):].split("/")
            if len(parts) != 2 or not parts[0] or not parts[1]:
                raise CallApiError(404, "Not found.")
            call_id = unquote(parts[0])
            action = parts[1]
            if action == "token":
                self.get_token(user, call_id)
            elif action == "signal":
                self.update_signal(user, call_id)
            elif action in ("accept", "decline", "cancel", "end"):
                self.update_call(user, call_id, action)
            else:
                raise CallApiError(404, "Not found.")
        except auth_store.ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except CallApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not process call request: {error}")
            self.send_json(500, {"error": "Could not process the call request."})

    def create_call(self, user):
        body = self.read_json_body()
        if not isinstance(body, dict) or set(body) != {"peerId", "callType"}:
            raise CallApiError(400, "A peer and call type are required.")
        peer_id = body["peerId"]
        call_type = body["callType"]
        if (not isinstance(peer_id, str) or not peer_id or len(peer_id) > 128
                or peer_id == user["id"]):
            raise CallApiError(400, "Choose another member to call.")
        if call_type not in ("voice", "video"):
            raise CallApiError(400, "Call type must be voice or video.")
        require_accepted_connection(user["id"], peer_id)
        configuration_error = livekit_configuration_error()
        if configuration_error:
            raise CallApiError(503, configuration_error)

        now = time.time()
        with CALLS_LOCK:
            expire_calls(now)
            if any(call["status"] in ("ringing", "accepted")
                   and user["id"] in (call["callerId"], call["calleeId"])
                   for call in CALLS.values()):
                raise CallApiError(409, "You or this member is already in a call.")
            call_id = uuid4().hex
            call = {
                "id": call_id,
                "roomName": f"skillswap-{uuid4().hex}",
                "callerId": user["id"],
                "callerName": user.get("name") or "SkillSwap member",
                "calleeId": peer_id,
                "calleeName": self.find_user_name(peer_id),
                "callType": call_type,
                "status": "ringing",
                "createdAt": datetime.now(timezone.utc).isoformat(),
                "ringDeadline": now + RING_TIMEOUT_SECONDS,
                "lastSeen": {user["id"]: now},
                "signal": {"offer": None, "answer": None, "candidates": {}},
            }
            CALLS[call_id] = call
        self.send_json(201, {"call": public_call(call, user["id"])})

    def find_user_name(self, user_id):
        for user in auth_store.read_users():
            if isinstance(user, dict) and user.get("id") == user_id:
                name = user.get("name")
                return name if isinstance(name, str) and name.strip() else "SkillSwap member"
        raise CallApiError(404, "That member could not be found.")

    def update_call(self, user, call_id, action):
        now = time.time()
        with CALLS_LOCK:
            expire_calls(now)
            call = CALLS.get(call_id)
            if not call or user["id"] not in (call["callerId"], call["calleeId"]):
                raise CallApiError(404, "Call not found.")
            if action == "accept":
                if user["id"] != call["calleeId"]:
                    raise CallApiError(403, "Only the invited member can accept this call.")
                if call["status"] != "ringing":
                    raise CallApiError(409, "This call is no longer ringing.")
                require_accepted_connection(call["callerId"], call["calleeId"])
                call["status"] = "accepted"
                call["lastSeen"][user["id"]] = now
            elif action == "decline":
                if user["id"] != call["calleeId"]:
                    raise CallApiError(403, "Only the invited member can decline this call.")
                if call["status"] != "ringing":
                    raise CallApiError(409, "This call is no longer ringing.")
                call["status"] = "declined"
                call["finishedAt"] = now
            elif action == "cancel":
                if user["id"] != call["callerId"]:
                    raise CallApiError(403, "Only the caller can cancel this call.")
                if call["status"] != "ringing":
                    raise CallApiError(409, "This call is no longer ringing.")
                call["status"] = "cancelled"
                call["finishedAt"] = now
            else:
                if call["status"] not in ("ringing", "accepted"):
                    raise CallApiError(409, "This call has already ended.")
                call["status"] = "ended"
                call["finishedAt"] = now
        self.send_json(200, {"call": public_call(call, user["id"])})

    def get_signal(self, user, call_id):
        with CALLS_LOCK:
            expire_calls(time.time())
            call = CALLS.get(call_id)
            if (not call or call["status"] != "accepted"
                    or user["id"] not in (call["callerId"], call["calleeId"])):
                raise CallApiError(404, "Accepted call not found.")
            signal = call.setdefault("signal", {"offer": None, "answer": None, "candidates": {}})
            self.send_json(200, {
                "offer": signal.get("offer"),
                "answer": signal.get("answer"),
                "candidates": signal.get("candidates", {}),
            })

    def update_signal(self, user, call_id):
        body = self.read_json_body()
        if not isinstance(body, dict):
            raise CallApiError(400, "A valid WebRTC signal is required.")
        kind = body.get("kind")
        payload = body.get("payload")
        if kind not in ("offer", "answer", "candidate") or not isinstance(payload, dict):
            raise CallApiError(400, "A valid WebRTC signal is required.")
        with CALLS_LOCK:
            expire_calls(time.time())
            call = CALLS.get(call_id)
            if (not call or call["status"] != "accepted"
                    or user["id"] not in (call["callerId"], call["calleeId"])):
                raise CallApiError(404, "Accepted call not found.")
            signal = call.setdefault("signal", {"offer": None, "answer": None, "candidates": {}})
            candidates = signal.setdefault("candidates", {})
            if kind == "offer":
                if user["id"] != call["callerId"]:
                    raise CallApiError(403, "Only the caller can send an offer.")
                signal["offer"] = payload
            elif kind == "answer":
                if user["id"] != call["calleeId"]:
                    raise CallApiError(403, "Only the invited member can send an answer.")
                signal["answer"] = payload
            else:
                role = "caller" if user["id"] == call["callerId"] else "callee"
                role_candidates = candidates.setdefault(role, [])
                role_candidates.append(payload)
        self.send_json(200, {"ok": True})

    def get_token(self, user, call_id):
        with CALLS_LOCK:
            expire_calls(time.time())
            call = CALLS.get(call_id)
            if (not call or call["status"] != "accepted"
                    or user["id"] not in (call["callerId"], call["calleeId"])):
                raise CallApiError(404, "Accepted call not found.")
            require_accepted_connection(call["callerId"], call["calleeId"])
            token = issue_token(call, user)
        self.send_json(200, {"token": token, "serverUrl": LIVEKIT_URL})

    def read_json_body(self):
        if self.headers.get_content_type() != "application/json":
            raise CallApiError(415, "Content-Type must be application/json.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise CallApiError(400, "Request body length is invalid.") from error
        if length < 1 or length > 8192:
            raise CallApiError(413, "Request body is empty or too large.")
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeError, json.JSONDecodeError) as error:
            raise CallApiError(400, "Request body must be valid JSON.") from error

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format_string, *args):
        print(f"Call service: {format_string % args}")


if __name__ == "__main__":
    if not isinstance(PORT, int) or PORT < 1 or PORT > 65535:
        raise ValueError("CALL_SERVICE_PORT must be a valid TCP port.")
    server = ThreadingHTTPServer((HOST, PORT), CallHandler)
    print(f"SkillSwap call service listening on {HOST}:{PORT}.")
    server.serve_forever()

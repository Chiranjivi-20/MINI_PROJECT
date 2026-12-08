"""Authenticated connection-request notifications for the SkillSwap app."""

from datetime import datetime, timezone
from http.client import HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import tempfile
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4


BACKEND_DIR = Path(__file__).resolve().parent
DATA_DIR = BACKEND_DIR / "data"
USERS_FILE = Path(os.environ.get("USERS_FILE", DATA_DIR / "users.json"))
NOTIFICATIONS_FILE = Path(os.environ.get(
    "NOTIFICATIONS_FILE",
    DATA_DIR / "notifications.json",
))
AUTH_API_URL = os.environ.get("AUTH_API_URL", "http://127.0.0.1:3001").rstrip("/")
HOST = os.environ.get("CONNECTION_NOTIFICATIONS_HOST", "127.0.0.1")
PORT = int(os.environ.get("CONNECTION_NOTIFICATIONS_PORT", "3003"))
NOTIFICATION_LOCK = Lock()


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def signed_in_user(cookie_header):
    if not cookie_header:
        raise ApiError(401, "You are not signed in.")

    auth_request = Request(
        f"{AUTH_API_URL}/api/auth/me",
        headers={"Accept": "application/json", "Cookie": cookie_header},
    )
    try:
        with urlopen(auth_request, timeout=5) as response:
            result = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        if error.code == 401:
            raise ApiError(401, "You are not signed in.") from error
        raise ApiError(503, "Could not verify the current session.") from error
    except (URLError, TimeoutError, HTTPException, UnicodeError, json.JSONDecodeError) as error:
        raise ApiError(503, "Could not verify the current session.") from error

    user = result.get("user") if isinstance(result, dict) else None
    if not isinstance(user, dict) or not isinstance(user.get("id"), str):
        raise ApiError(503, "The authentication service returned an invalid response.")
    return user


def read_users():
    try:
        with USERS_FILE.open(encoding="utf-8") as users_file:
            users = json.load(users_file)
    except FileNotFoundError:
        return []
    if not isinstance(users, list):
        raise ValueError("User store must contain a JSON array.")
    return users


def read_notifications():
    try:
        with NOTIFICATIONS_FILE.open(encoding="utf-8") as notifications_file:
            notifications = json.load(notifications_file)
    except FileNotFoundError:
        return []
    if not isinstance(notifications, list):
        raise ValueError("Notification store must contain a JSON array.")
    return notifications


def save_notifications(notifications):
    NOTIFICATIONS_FILE.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=NOTIFICATIONS_FILE.parent,
            delete=False,
        ) as temporary_file:
            temporary_path = Path(temporary_file.name)
            json.dump(notifications, temporary_file, ensure_ascii=False, indent=2)
        os.replace(temporary_path, NOTIFICATIONS_FILE)
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()


def append_recipient_notification(notifications, notification):
    recipient_id = notification["recipientId"]
    existing = [
        item for item in notifications
        if isinstance(item, dict) and item.get("recipientId") == recipient_id
    ]
    other_recipients = [
        item for item in notifications
        if not isinstance(item, dict) or item.get("recipientId") != recipient_id
    ]
    return other_recipients + existing[-49:] + [notification]


class ConnectionNotificationsHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path != "/api/notifications":
            self.send_json(404, {"error": "Not found."})
            return

        try:
            user = signed_in_user(self.headers.get("Cookie", ""))
            with NOTIFICATION_LOCK:
                notifications = read_notifications()
            received = [
                item for item in notifications
                if isinstance(item, dict) and item.get("recipientId") == user["id"]
            ]
            received.sort(key=lambda item: item.get("createdAt", ""), reverse=True)
            self.send_json(200, {"notifications": received[:50]})
        except ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not read connection notifications: {error}")
            self.send_json(500, {"error": "Could not read notifications."})

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/notifications":
            self.create_connection_request()
            return

        request_prefix = "/api/notifications/"
        response_suffix = "/respond"
        if path.startswith(request_prefix) and path.endswith(response_suffix):
            notification_id = path[len(request_prefix):-len(response_suffix)]
            if notification_id and "/" not in notification_id:
                self.respond_to_connection_request(notification_id)
                return
        self.send_json(404, {"error": "Not found."})

    def create_connection_request(self):
        try:
            sender = signed_in_user(self.headers.get("Cookie", ""))
            body = self.read_json_body()
            if not isinstance(body, dict) or set(body) != {"recipientId"}:
                raise ApiError(400, "A recipient ID is required.")
            recipient_id = body["recipientId"]
            if not isinstance(recipient_id, str) or not recipient_id or len(recipient_id) > 128:
                raise ApiError(400, "A valid recipient ID is required.")
            if recipient_id == sender["id"]:
                raise ApiError(400, "You cannot send a connection request to yourself.")

            recipient_exists = any(
                isinstance(user, dict) and user.get("id") == recipient_id
                for user in read_users()
            )
            if not recipient_exists:
                raise ApiError(404, "That member could not be found.")

            sender_name = sender.get("name")
            if not isinstance(sender_name, str) or not sender_name.strip():
                sender_name = "A SkillSwap member"
            notification = {
                "id": uuid4().hex,
                "type": "connection_request",
                "recipientId": recipient_id,
                "senderId": sender["id"],
                "senderName": sender_name,
                "message": f"{sender_name} sent you a connection request.",
                "status": "pending",
                "createdAt": datetime.now(timezone.utc).isoformat(),
            }
            with NOTIFICATION_LOCK:
                notifications = read_notifications()
                save_notifications(append_recipient_notification(notifications, notification))
            self.send_json(201, {"notification": notification})
        except ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not save connection notification: {error}")
            self.send_json(500, {"error": "Could not save the connection request."})

    def respond_to_connection_request(self, notification_id):
        try:
            user = signed_in_user(self.headers.get("Cookie", ""))
            body = self.read_json_body()
            if not isinstance(body, dict) or set(body) != {"action"}:
                raise ApiError(400, "Choose accept or reject for this connection request.")
            action = body["action"]
            if action not in ("accept", "reject"):
                raise ApiError(400, "Choose accept or reject for this connection request.")

            with NOTIFICATION_LOCK:
                notifications = read_notifications()
                request_index = next(
                    (
                        index for index, item in enumerate(notifications)
                        if isinstance(item, dict) and item.get("id") == notification_id
                    ),
                    None,
                )
                if request_index is None:
                    raise ApiError(404, "Connection request not found.")

                connection_request = notifications[request_index]
                if (connection_request.get("type") != "connection_request"
                    or connection_request.get("recipientId") != user["id"]):
                    raise ApiError(404, "Connection request not found.")
                if connection_request.get("status", "pending") != "pending":
                    raise ApiError(409, "This connection request has already been answered.")

                responder_name = user.get("name")
                if not isinstance(responder_name, str) or not responder_name.strip():
                    responder_name = "The member"
                created_at = datetime.now(timezone.utc).isoformat()
                if action == "accept":
                    message = (
                        f"{responder_name} accepted your connection request. "
                        "They are ready to connect and chat."
                    )
                    response_type = "connection_request_accepted"
                    status = "accepted"
                else:
                    message = (
                        f"Sorry, {responder_name} didn't want to connect at the moment. "
                        "Try again later, or check your profile and improve it."
                    )
                    response_type = "connection_request_rejected"
                    status = "rejected"

                connection_request["status"] = status
                connection_request["respondedAt"] = created_at
                response_notification = {
                    "id": uuid4().hex,
                    "type": response_type,
                    "recipientId": connection_request["senderId"],
                    "senderId": user["id"],
                    "senderName": responder_name,
                    "message": message,
                    "relatedNotificationId": connection_request["id"],
                    "createdAt": created_at,
                }
                updated_notifications = append_recipient_notification(
                    notifications,
                    response_notification,
                )
                save_notifications(updated_notifications)

            self.send_json(200, {
                "notification": connection_request,
                "response": response_notification,
            })
        except ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not respond to connection request: {error}")
            self.send_json(500, {"error": "Could not respond to the connection request."})

    def read_json_body(self):
        if self.headers.get_content_type() != "application/json":
            raise ApiError(415, "Content-Type must be application/json.")
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise ApiError(400, "Request body length is invalid.") from error
        if content_length < 1 or content_length > 4096:
            raise ApiError(413, "Request body is empty or too large.")
        try:
            return json.loads(self.rfile.read(content_length).decode("utf-8"))
        except (UnicodeError, json.JSONDecodeError) as error:
            raise ApiError(400, "Request body must be valid JSON.") from error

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
        print(f"Connection notifications: {format_string % args}")


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), ConnectionNotificationsHandler)
    print(f"SkillSwap connection notifications listening on {HOST}:{PORT}.")
    server.serve_forever()

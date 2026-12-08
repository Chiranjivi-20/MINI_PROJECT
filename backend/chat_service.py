"""Authenticated chat service for users with accepted connection requests."""

from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import tempfile
from threading import Lock
from urllib.parse import unquote, urlsplit
from uuid import uuid4

import connection_notifications as connection_store


BACKEND_DIR = Path(__file__).resolve().parent
MESSAGES_FILE = Path(os.environ.get(
    "CHAT_MESSAGES_FILE",
    BACKEND_DIR / "data" / "chat_messages.json",
))
HOST = os.environ.get("CHAT_SERVICE_HOST", "127.0.0.1")
PORT = int(os.environ.get("CHAT_SERVICE_PORT", "3004"))
MESSAGES_LOCK = Lock()


class ChatApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def read_messages():
    try:
        with MESSAGES_FILE.open(encoding="utf-8") as messages_file:
            messages = json.load(messages_file)
    except FileNotFoundError:
        return []
    if not isinstance(messages, list):
        raise ValueError("Chat message store must contain a JSON array.")
    return messages


def save_messages(messages):
    MESSAGES_FILE.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=MESSAGES_FILE.parent,
            delete=False,
        ) as temporary_file:
            temporary_path = Path(temporary_file.name)
            json.dump(messages, temporary_file, ensure_ascii=False, indent=2)
        os.replace(temporary_path, MESSAGES_FILE)
    finally:
        if temporary_path is not None and temporary_path.exists():
            temporary_path.unlink()


def accepted_peer_ids(user_id):
    peers = set()
    for request in connection_store.read_notifications():
        if not isinstance(request, dict) or request.get("type") != "connection_request":
            continue
        if request.get("status") != "accepted":
            continue

        sender_id = request.get("senderId")
        recipient_id = request.get("recipientId")
        if recipient_id == user_id and isinstance(sender_id, str):
            peers.add(sender_id)
        elif sender_id == user_id and isinstance(recipient_id, str):
            peers.add(recipient_id)
    return peers


def require_accepted_connection(user_id, peer_id):
    if not peer_id or peer_id == user_id:
        raise ChatApiError(400, "Choose another member to chat with.")
    if peer_id not in accepted_peer_ids(user_id):
        raise ChatApiError(403, "Chat is available after a connection request is accepted.")


class ChatHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        try:
            user = connection_store.signed_in_user(self.headers.get("Cookie", ""))
            if path == "/api/conversations":
                self.get_conversations(user)
                return

            prefix = "/api/conversations/"
            suffix = "/messages"
            if path.startswith(prefix) and path.endswith(suffix):
                peer_id = unquote(path[len(prefix):-len(suffix)])
                if peer_id and "/" not in peer_id:
                    self.get_messages(user, peer_id)
                    return
            raise ChatApiError(404, "Not found.")
        except connection_store.ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except ChatApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not load chat data: {error}")
            self.send_json(500, {"error": "Could not load chat data."})

    def do_POST(self):
        if urlsplit(self.path).path != "/api/messages":
            self.send_json(404, {"error": "Not found."})
            return

        try:
            sender = connection_store.signed_in_user(self.headers.get("Cookie", ""))
            body = self.read_json_body()
            if not isinstance(body, dict) or not {"recipientId", "message"} <= set(body):
                raise ChatApiError(400, "A recipient and message are required.")

            recipient_id = body["recipientId"]
            message_text = body["message"]
            if not isinstance(recipient_id, str) or not recipient_id or len(recipient_id) > 128:
                raise ChatApiError(400, "A valid chat recipient is required.")
            if not isinstance(message_text, str):
                raise ChatApiError(400, "Message must be text.")
            message_text = message_text.strip()
            if len(message_text) > 2000:
                raise ChatApiError(400, "Messages must be no more than 2000 characters.")
            require_accepted_connection(sender["id"], recipient_id)

            attachment = body.get("attachment")
            if attachment is not None:
                if not isinstance(attachment, dict):
                    raise ChatApiError(400, "Attachment must be a valid document.")
                name = attachment.get("name")
                mime_type = attachment.get("type")
                data = attachment.get("data")
                size = attachment.get("size")
                if (not isinstance(name, str) or not name.strip()
                        or not isinstance(mime_type, str)
                        or not isinstance(data, str)
                        or not isinstance(size, int) or size < 1 or size > 2_000_000):
                    raise ChatApiError(400, "Documents must be 2 MB or smaller.")
                attachment = {
                    "name": name.strip()[:255],
                    "type": mime_type[:255],
                    "size": size,
                    "data": data,
                }
            if not message_text and attachment is None:
                raise ChatApiError(400, "Message cannot be empty.")

            message = {
                "id": uuid4().hex,
                "senderId": sender["id"],
                "recipientId": recipient_id,
                "message": message_text,
                "createdAt": datetime.now(timezone.utc).isoformat(),
            }
            if attachment is not None:
                message["attachment"] = attachment
            with MESSAGES_LOCK:
                messages = read_messages()
                messages.append(message)
                save_messages(messages)
            self.send_json(201, {"message": message})
        except connection_store.ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except ChatApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not save chat message: {error}")
            self.send_json(500, {"error": "Could not send this message."})

    def do_PATCH(self):
        path = urlsplit(self.path).path
        prefix = "/api/messages/"
        if not path.startswith(prefix):
            self.send_json(404, {"error": "Not found."})
            return
        message_id = unquote(path[len(prefix):])
        if not message_id or "/" in message_id:
            self.send_json(404, {"error": "Not found."})
            return
        try:
            user = connection_store.signed_in_user(self.headers.get("Cookie", ""))
            body = self.read_json_body()
            if not isinstance(body, dict) or not isinstance(body.get("message"), str):
                raise ChatApiError(400, "A valid message is required.")
            message_text = body["message"].strip()
            if not message_text or len(message_text) > 2000:
                raise ChatApiError(400, "Messages must contain 1 to 2000 characters.")
            with MESSAGES_LOCK:
                messages = read_messages()
                for index, message in enumerate(messages):
                    if message.get("id") == message_id:
                        if message.get("senderId") != user["id"]:
                            raise ChatApiError(403, "You can only edit your own messages.")
                        message["message"] = message_text
                        message["updatedAt"] = datetime.now(timezone.utc).isoformat()
                        messages[index] = message
                        save_messages(messages)
                        self.send_json(200, {"message": message})
                        return
                raise ChatApiError(404, "Message not found.")
        except connection_store.ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except ChatApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not edit chat message: {error}")
            self.send_json(500, {"error": "Could not edit this message."})

    def do_DELETE(self):
        path = urlsplit(self.path).path
        prefix = "/api/messages/"
        if not path.startswith(prefix):
            self.send_json(404, {"error": "Not found."})
            return
        message_id = unquote(path[len(prefix):])
        if not message_id or "/" in message_id:
            self.send_json(404, {"error": "Not found."})
            return
        try:
            user = connection_store.signed_in_user(self.headers.get("Cookie", ""))
            with MESSAGES_LOCK:
                messages = read_messages()
                for index, message in enumerate(messages):
                    if message.get("id") == message_id:
                        if message.get("senderId") != user["id"]:
                            raise ChatApiError(403, "You can only delete your own messages.")
                        del messages[index]
                        save_messages(messages)
                        self.send_json(200, {"deleted": True, "messageId": message_id})
                        return
                raise ChatApiError(404, "Message not found.")
        except connection_store.ApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except ChatApiError as error:
            self.send_json(error.status, {"error": str(error)})
        except (OSError, ValueError, UnicodeError) as error:
            print(f"Could not delete chat message: {error}")
            self.send_json(500, {"error": "Could not delete this message."})

    def get_conversations(self, user):
        peer_ids = accepted_peer_ids(user["id"])
        users = {
            entry["id"]: entry
            for entry in connection_store.read_users()
            if isinstance(entry, dict)
            and isinstance(entry.get("id"), str)
            and isinstance(entry.get("name"), str)
        }
        with MESSAGES_LOCK:
            messages = read_messages()

        last_messages = {}
        for message in messages:
            if not isinstance(message, dict):
                continue
            if message.get("senderId") == user["id"]:
                peer_id = message.get("recipientId")
            elif message.get("recipientId") == user["id"]:
                peer_id = message.get("senderId")
            else:
                continue
            if peer_id not in peer_ids:
                continue
            previous = last_messages.get(peer_id)
            if previous is None or message.get("createdAt", "") > previous.get("createdAt", ""):
                last_messages[peer_id] = message

        conversations = []
        for peer_id in sorted(peer_ids):
            peer = users.get(peer_id)
            if peer is None:
                continue
            last_message = last_messages.get(peer_id)
            conversations.append({
                "id": peer_id,
                "name": peer["name"],
                "avatar": peer.get("avatar") if isinstance(peer.get("avatar"), str) else "",
                "lastMessage": last_message.get("message", "") if last_message else "",
                "lastMessageAt": last_message.get("createdAt", "") if last_message else "",
            })
        conversations.sort(key=lambda item: item["lastMessageAt"], reverse=True)
        self.send_json(200, {"conversations": conversations})

    def get_messages(self, user, peer_id):
        require_accepted_connection(user["id"], peer_id)
        with MESSAGES_LOCK:
            messages = read_messages()
        conversation_messages = [
            message for message in messages
            if isinstance(message, dict)
            and (
                message.get("senderId") == user["id"]
                and message.get("recipientId") == peer_id
                or message.get("senderId") == peer_id
                and message.get("recipientId") == user["id"]
            )
        ]
        conversation_messages.sort(key=lambda item: item.get("createdAt", ""))
        self.send_json(200, {"messages": conversation_messages})

    def read_json_body(self):
        if self.headers.get_content_type() != "application/json":
            raise ChatApiError(415, "Content-Type must be application/json.")
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError as error:
            raise ChatApiError(400, "Request body length is invalid.") from error
        if content_length < 1 or content_length > 4_000_000:
            raise ChatApiError(413, "Request body is empty or too large.")
        try:
            return json.loads(self.rfile.read(content_length).decode("utf-8"))
        except (UnicodeError, json.JSONDecodeError) as error:
            raise ChatApiError(400, "Request body must be valid JSON.") from error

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
        print(f"Chat service: {format_string % args}")


if __name__ == "__main__":
    server = ThreadingHTTPServer((HOST, PORT), ChatHandler)
    print(f"SkillSwap chat service listening on {HOST}:{PORT}.")
    server.serve_forever()

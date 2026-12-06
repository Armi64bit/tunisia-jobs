import base64
import binascii
import hashlib
import hmac
import time


TOKEN_LIFETIME_SECONDS = 12 * 60 * 60


def create_access_token(secret: str, now: int | None = None) -> str:
    expires_at = str((int(time.time()) if now is None else now) + TOKEN_LIFETIME_SECONDS)
    payload = base64.urlsafe_b64encode(expires_at.encode()).rstrip(b"=").decode()
    signature = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).digest()
    encoded_signature = base64.urlsafe_b64encode(signature).rstrip(b"=").decode()
    return f"{payload}.{encoded_signature}"


def verify_access_token(token: str, secret: str, now: int | None = None) -> bool:
    if len(token) > 256:
        return False

    try:
        payload, supplied_signature = token.split(".", 1)
        payload_bytes = payload.encode("ascii")
        supplied_signature_bytes = supplied_signature.encode("ascii")
        padding = b"=" * (-len(payload_bytes) % 4)
        expires_at = int(
            base64.b64decode(
                payload_bytes + padding,
                altchars=b"-_",
                validate=True,
            )
        )
    except (ValueError, TypeError, UnicodeEncodeError, binascii.Error):
        return False

    signature = hmac.new(secret.encode(), payload_bytes, hashlib.sha256).digest()
    expected_signature = base64.urlsafe_b64encode(signature).rstrip(b"=")
    current_time = int(time.time()) if now is None else now
    return (
        expires_at > current_time
        and hmac.compare_digest(supplied_signature_bytes, expected_signature)
    )

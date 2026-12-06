from unittest.mock import patch
import unittest

from backend.security import (
    TOKEN_LIFETIME_SECONDS,
    create_access_token,
    verify_access_token,
)


class AccessTokenTests(unittest.TestCase):
    def test_created_token_is_valid_until_expiry(self):
        token = create_access_token("test-secret", now=1000)

        self.assertTrue(verify_access_token(token, "test-secret", now=1001))
        self.assertFalse(
            verify_access_token(
                token,
                "test-secret",
                now=1000 + TOKEN_LIFETIME_SECONDS,
            )
        )

    def test_tampered_token_and_wrong_secret_are_rejected(self):
        token = create_access_token("test-secret", now=1000)
        payload, signature = token.split(".", 1)
        tampered = f"{payload}.{signature[:-1]}x"

        self.assertFalse(verify_access_token(tampered, "test-secret", now=1001))
        self.assertFalse(verify_access_token(token, "another-secret", now=1001))
        self.assertFalse(verify_access_token("••.signature", "test-secret", now=1001))
        self.assertFalse(verify_access_token("a" * 257, "test-secret", now=1001))


class ApiAuthMiddlewareTests(unittest.IsolatedAsyncioTestCase):
    async def test_password_login_returns_a_signed_token(self):
        from backend import main

        with (
            patch.object(main, "AUTH_REQUIRED", True),
            patch.object(main, "APP_PASSWORD", "long-test-password-123"),
            patch.object(main, "AUTH_TOKEN_SECRET", "test-token-secret"),
        ):
            result = await main.auth_login(
                main.PasswordLogin(password="long-test-password-123")
            )

        self.assertTrue(
            verify_access_token(result["access_token"], "test-token-secret")
        )

    async def test_protected_routes_require_a_valid_bearer_token(self):
        from fastapi import Request, Response

        from backend import main

        token = create_access_token("test-secret")
        scope = {
            "type": "http",
            "method": "GET",
            "path": "/jobs",
            "headers": [],
        }
        request = Request(scope)
        next_called = False

        async def call_next(_request):
            nonlocal next_called
            next_called = True
            return Response(status_code=204)

        with (
            patch.object(main, "AUTH_REQUIRED", True),
            patch.object(main, "AUTH_TOKEN_SECRET", "test-secret"),
        ):
            unauthorized = await main.protect_api(request, call_next)
            self.assertEqual(unauthorized.status_code, 401)
            self.assertFalse(next_called)

            request = Request(
                {
                    **scope,
                    "headers": [(b"authorization", f"Bearer {token}".encode())],
                }
            )
            authorized = await main.protect_api(request, call_next)
            self.assertEqual(authorized.status_code, 204)
            self.assertTrue(next_called)


if __name__ == "__main__":
    unittest.main()

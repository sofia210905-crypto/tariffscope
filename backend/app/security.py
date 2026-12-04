"""Пароли и JWT.

Пароль хранится только в виде хэша PBKDF2-SHA256 с солью (стандартная библиотека Python, без сторонних пакетов).
После входа сервер выдаёт JWT-токен; фронтенд передаёт его в заголовке Authorization: Bearer <token>.
"""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import User

ITERATIONS = 200_000
bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), ITERATIONS).hex()
    return f"pbkdf2_sha256${ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _algo, iterations, salt, digest = stored.split("$")
        check = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), int(iterations)).hex()
    except ValueError:
        return False
    return hmac.compare_digest(check, digest)


def create_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user.id), "email": user.email, "iat": now, "exp": now + timedelta(hours=settings.jwt_ttl_hours)}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail=detail, headers={"WWW-Authenticate": "Bearer"})


def _user_from_token(token: str, db: Session) -> User:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.ExpiredSignatureError as exc:
        raise _unauthorized("Срок действия входа истёк, войдите снова") from exc
    except jwt.PyJWTError as exc:
        raise _unauthorized("Неверный токен") from exc
    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise _unauthorized("Пользователь не найден")
    return user


def current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User:
    """Зависимость для защищённых маршрутов: без токена — 401."""
    if creds is None:
        raise _unauthorized("Нужно войти в аккаунт")
    return _user_from_token(creds.credentials, db)


def optional_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User | None:
    """Для открытых маршрутов, где пользователь может быть и гостем (например, события)."""
    if creds is None:
        return None
    try:
        return _user_from_token(creds.credentials, db)
    except HTTPException:
        return None

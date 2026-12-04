"""Регистрация, вход и профиль. Ответ входа — JWT-токен."""

import re

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import LoginIn, RegisterIn, TokenOut, UserOut
from ..security import create_token, current_user, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Авторизация"])
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _token_response(user: User) -> TokenOut:
    return TokenOut(access_token=create_token(user), user=UserOut(id=user.id, name=user.name, email=user.email))


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED, summary="Регистрация")
def register(body: RegisterIn, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Введите почту в формате name@example.ru")
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(409, "Пользователь с такой почтой уже есть")
    user = User(email=email, name=body.name.strip(), password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    return _token_response(user)


@router.post("/login", response_model=TokenOut, summary="Вход по почте и паролю")
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Неверная почта или пароль")
    return _token_response(user)


@router.get("/me", response_model=UserOut, summary="Текущий пользователь (по токену)")
def me(user: User = Depends(current_user)):
    return UserOut(id=user.id, name=user.name, email=user.email)

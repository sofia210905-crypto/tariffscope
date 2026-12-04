import { useId, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AppState';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FieldProps {
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  autoComplete?: string;
}

function Field({ label, type = 'text', value, onChange, error, autoComplete }: FieldProps) {
  const id = useId();
  return (
    <div className={`field ${error ? 'has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        value={value}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-err` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && (
        <span id={`${id}-err`} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
}

function useRedirectTarget() {
  const location = useLocation();
  return (location.state as { from?: string } | null)?.from ?? '/favorites';
}

export function LoginPage() {
  useDocumentTitle('Вход');
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const target = useRedirectTarget();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={target} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!EMAIL_RE.test(email)) next.email = 'Введите почту в формате name@example.ru';
    if (!password) next.password = 'Введите пароль';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    const err = await login(email, password); // POST /api/auth/login → JWT
    setBusy(false);
    if (err) setErrors({ form: err });
    else navigate(target, { replace: true });
  };

  return (
    <div className="auth">
      <form className="panel auth-form" onSubmit={submit} noValidate>
        <h1>Вход</h1>
        <p className="muted">Войдите, чтобы сохранять тарифы в избранное.</p>
        {errors.form && (
          <p className="form-error" role="alert">
            {errors.form}
          </p>
        )}
        <Field label="Почта" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} />
        <Field
          label="Пароль"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={errors.password}
        />
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Входим…' : 'Войти'}
        </button>
        <p className="muted small">
          Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
        </p>
      </form>
    </div>
  );
}

export function RegisterPage() {
  useDocumentTitle('Регистрация');
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/favorites" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = 'Имя — не короче 2 символов';
    if (!EMAIL_RE.test(email)) next.email = 'Введите почту в формате name@example.ru';
    if (password.length < 6) next.password = 'Пароль — не короче 6 символов';
    if (password2 !== password) next.password2 = 'Пароли не совпадают';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    const err = await register(name, email, password); // POST /api/auth/register → пользователь в БД + JWT
    setBusy(false);
    if (err) setErrors({ form: err });
    else navigate('/favorites', { replace: true });
  };

  return (
    <div className="auth">
      <form className="panel auth-form" onSubmit={submit} noValidate>
        <h1>Регистрация</h1>
        {errors.form && (
          <p className="form-error" role="alert">
            {errors.form}
          </p>
        )}
        <Field label="Имя" autoComplete="name" value={name} onChange={setName} error={errors.name} />
        <Field label="Почта" type="email" autoComplete="email" value={email} onChange={setEmail} error={errors.email} />
        <Field
          label="Пароль"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          error={errors.password}
        />
        <Field
          label="Повторите пароль"
          type="password"
          autoComplete="new-password"
          value={password2}
          onChange={setPassword2}
          error={errors.password2}
        />
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Создаём…' : 'Создать аккаунт'}
        </button>
        <p className="muted small">
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </p>
      </form>
    </div>
  );
}

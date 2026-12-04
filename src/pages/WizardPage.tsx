import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/States';
import { TariffGrid } from '../components/TariffGrid';
import { useRecommendations } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { track } from '../utils/track';
import { WIZARD_STEPS, type WizardAnswers } from '../utils/wizard';

type Answers = Partial<WizardAnswers>;

export function WizardPage() {
  useDocumentTitle('Подбор тарифа');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});

  const steps = WIZARD_STEPS;
  const done = step >= steps.length;
  const current = steps[step];

  const choose = (value: unknown) => {
    setAnswers((a) => ({ ...a, [current.key]: value }));
    setStep((s) => s + 1);
  };

  const restart = () => {
    setAnswers({});
    setStep(0);
  };

  const full: WizardAnswers = {
    internet: answers.internet ?? 'mid',
    calls: answers.calls ?? 'few',
    budget: answers.budget ?? null,
    operator: null,
  };

  return (
    <div className="wizard">
      <div className="page-head">
        <h1>Подбор тарифа</h1>
        <p className="muted">Ответьте на {steps.length} вопроса — покажем три самых подходящих тарифа.</p>
      </div>

      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={step}>
        <div className="progress-bar" style={{ width: `${(Math.min(step, steps.length) / steps.length) * 100}%` }} />
      </div>
      <p className="muted small">{done ? 'Готово' : `Шаг ${step + 1} из ${steps.length}`}</p>

      {!done && current && (
        <section className="panel wizard-step" aria-live="polite">
          <h2>{current.title}</h2>
          <div className="options">
            {current.options.map((o) => (
              <button
                key={String(o.value)}
                type="button"
                className={`option ${answers[current.key] === o.value ? 'is-active' : ''}`}
                onClick={() => choose(o.value)}
              >
                <strong>{o.label}</strong>
                {o.hint && <span className="muted small">{o.hint}</span>}
              </button>
            ))}
          </div>
          {step > 0 && (
            <button type="button" className="link-btn" onClick={() => setStep((s) => s - 1)}>
              ← Назад
            </button>
          )}
        </section>
      )}

      {done && (
        <section className="section">
          <WizardResults answers={full} onRestart={restart} />
        </section>
      )}
    </div>
  );
}

/** Результат подбора: баллы считает сервер (POST /api/recommendations). */
function WizardResults({ answers, onRestart }: { answers: WizardAnswers; onRestart: () => void }) {
  const result = useRecommendations(answers);

  useEffect(() => {
    if (result.status === 'success') track('wizard_complete', result.data.recs[0]?.tariff.id, { ...answers });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result.status]);

  if (result.status === 'loading') return <SkeletonGrid count={3} />;
  if (result.status === 'error') return <ErrorState error={result.error} onRetry={result.reload} />;

  const { recs, operators } = result.data;
  if (recs.length === 0) {
    return (
      <EmptyState
        title="Подходящих тарифов нет"
        text="Попробуйте увеличить бюджет или выбрать другой тип тарифа."
        action={
          <button type="button" className="btn btn-primary" onClick={onRestart}>
            Пройти заново
          </button>
        }
      />
    );
  }
  const notes = Object.fromEntries(
    recs.map((r, i) => [r.tariff.id, `${i === 0 ? 'Лучший выбор: ' : ''}${r.reasons.join(', ') || 'ближе всего к запросу'}`]),
  );
  return (
    <>
      <div className="section-head">
        <h2>Вам подойдут</h2>
        <div className="row-gap">
          <button type="button" className="btn btn-sm" onClick={onRestart}>
            Пройти заново
          </button>
          <Link className="btn btn-sm btn-ghost" to="/tariffs">
            Весь каталог
          </Link>
        </div>
      </div>
      <TariffGrid tariffs={recs.map((r) => r.tariff)} operators={operators} notes={notes} />
    </>
  );
}

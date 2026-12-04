import { NotFoundState } from '../components/States';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Страница не найдена');
  return (
    <div className="not-found">
      <p className="big-404" aria-hidden="true">
        404
      </p>
      <NotFoundState title="Страница не найдена" text="Такой страницы нет. Возможно, ссылка устарела или набрана с ошибкой." />
    </div>
  );
}

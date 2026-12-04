import { useEffect } from 'react';

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} — TariffScope` : 'TariffScope — сравнение тарифов мобильной связи';
  }, [title]);
}

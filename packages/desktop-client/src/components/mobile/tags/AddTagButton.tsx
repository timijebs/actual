import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { IconButton } from '#components/guapwise/phone/ui';
import { useNavigate } from '#hooks/useNavigate';

export function AddTagButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <IconButton
      icon="plus"
      label={t('Add new tag')}
      onClick={() => void navigate(`/tags/new${location.search}`)}
    />
  );
}

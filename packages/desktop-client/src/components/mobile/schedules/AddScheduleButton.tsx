import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { IconButton } from '#components/guapwise/phone/ui';
import { useNavigate } from '#hooks/useNavigate';

export function AddScheduleButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleAddSchedule = useCallback(() => {
    void navigate('/schedules/new');
  }, [navigate]);

  return (
    <IconButton
      icon="plus"
      label={t('Add new schedule')}
      onClick={handleAddSchedule}
    />
  );
}

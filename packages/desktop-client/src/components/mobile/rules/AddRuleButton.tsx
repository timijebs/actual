import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { IconButton } from '#components/guapwise/phone/ui';
import { useNavigate } from '#hooks/useNavigate';

export function AddRuleButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  const handleAddRule = useCallback(() => {
    // Carry the rules list filter so it is restored when coming back.
    void navigate(`/rules/new${location.search}`);
  }, [navigate, location.search]);

  return (
    <IconButton
      icon="plus"
      data-guide="add-rule"
      label={t('Add new rule')}
      onClick={handleAddRule}
    />
  );
}

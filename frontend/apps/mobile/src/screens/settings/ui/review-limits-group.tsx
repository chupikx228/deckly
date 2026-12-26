import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { formatCount, useLocale } from '@/shared/lib';
import { useSettingsStore } from '@/shared/model';

import {
  NEW_LIMIT_BOUNDS,
  REVIEW_LIMIT_BOUNDS,
  isAtMax,
  isAtMin,
  stepLimit,
} from '../model/daily-limits';

import { SettingsGroup } from './settings-group';
import { StepperRow } from './stepper-row';

export const ReviewLimitsGroup = () => {
  const { t } = useTranslation('profile');
  const locale = useLocale();

  const newLimit = useSettingsStore((state) => state.dailyNewLimit);
  const reviewLimit = useSettingsStore((state) => state.dailyReviewLimit);
  const setNewLimit = useSettingsStore((state) => state.setDailyNewLimit);
  const setReviewLimit = useSettingsStore((state) => state.setDailyReviewLimit);

  const decreaseNew = useCallback(() => {
    setNewLimit(stepLimit(newLimit, -1, NEW_LIMIT_BOUNDS));
  }, [newLimit, setNewLimit]);

  const increaseNew = useCallback(() => {
    setNewLimit(stepLimit(newLimit, 1, NEW_LIMIT_BOUNDS));
  }, [newLimit, setNewLimit]);

  const decreaseReview = useCallback(() => {
    setReviewLimit(stepLimit(reviewLimit, -1, REVIEW_LIMIT_BOUNDS));
  }, [reviewLimit, setReviewLimit]);

  const increaseReview = useCallback(() => {
    setReviewLimit(stepLimit(reviewLimit, 1, REVIEW_LIMIT_BOUNDS));
  }, [reviewLimit, setReviewLimit]);

  return (
    <SettingsGroup title={t('settings.sectionReview')} note={t('settings.limitNote')}>
      <StepperRow
        label={t('settings.dailyNewLimit')}
        value={formatCount(newLimit, locale)}
        atMin={isAtMin(newLimit, NEW_LIMIT_BOUNDS)}
        atMax={isAtMax(newLimit, NEW_LIMIT_BOUNDS)}
        decreaseLabel={t('settings.decrease')}
        increaseLabel={t('settings.increase')}
        onDecrease={decreaseNew}
        onIncrease={increaseNew}
      />

      <StepperRow
        divided
        label={t('settings.dailyReviewLimit')}
        value={formatCount(reviewLimit, locale)}
        atMin={isAtMin(reviewLimit, REVIEW_LIMIT_BOUNDS)}
        atMax={isAtMax(reviewLimit, REVIEW_LIMIT_BOUNDS)}
        decreaseLabel={t('settings.decrease')}
        increaseLabel={t('settings.increase')}
        onDecrease={decreaseReview}
        onIncrease={increaseReview}
      />
    </SettingsGroup>
  );
};

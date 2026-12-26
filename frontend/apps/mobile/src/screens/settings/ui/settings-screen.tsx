import { useTranslation } from 'react-i18next';

import { routes, SCREEN_TOP_GAP } from '@/shared/config';
import { useGoBack } from '@/shared/lib';
import { BackHeader, Screen } from '@/shared/ui';

import { AppearanceGroup } from './appearance-group';
import { InfoNote } from './info-note';
import { ReviewLimitsGroup } from './review-limits-group';

export const SettingsScreen = () => {
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation('common');
  const goBack = useGoBack(routes.profile());

  return (
    <Screen
      scrollable
      headerFade
      className="gap-6"
      topGap={SCREEN_TOP_GAP.SETTINGS}
      header={
        <BackHeader
          onBack={goBack}
          accessibilityLabel={tCommon('actions.back')}
          title={t('settings.title')}
        />
      }
    >
      <ReviewLimitsGroup />
      <AppearanceGroup />
      <InfoNote text={t('settings.localNote')} />
    </Screen>
  );
};

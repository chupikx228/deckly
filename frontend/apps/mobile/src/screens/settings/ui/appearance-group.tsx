import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LOCALE_LABEL, type Locale } from '@/shared/config';
import { useLocale } from '@/shared/lib';
import { useSettingsStore, type ThemePreference } from '@/shared/model';
import { DisclosureRow, OptionSheet } from '@/shared/ui';

import { LANGUAGE_OPTIONS, THEME_LABEL_KEY, THEME_OPTIONS } from '../model/settings-options';

import { SettingsGroup } from './settings-group';

const SHEET = {
  THEME: 'theme',
  LOCALE: 'locale',
  CONTENT: 'content',
} as const;

type SheetKey = (typeof SHEET)[keyof typeof SHEET];

export const AppearanceGroup = () => {
  const { t } = useTranslation('profile');
  const { t: tCommon } = useTranslation('common');
  const [openSheet, setOpenSheet] = useState<SheetKey | null>(null);

  const theme = useSettingsStore((state) => state.theme);
  const contentLanguage = useSettingsStore((state) => state.contentLanguage);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const setLocale = useSettingsStore((state) => state.setLocale);
  const setContentLanguage = useSettingsStore((state) => state.setContentLanguage);
  const locale = useLocale();

  const themeOptions = useMemo(
    () => THEME_OPTIONS.map((value) => ({ value, label: t(THEME_LABEL_KEY[value]) })),
    [t],
  );

  const languageOptions = useMemo(
    () => LANGUAGE_OPTIONS.map((value) => ({ value, label: LOCALE_LABEL[value] })),
    [],
  );

  const closeSheet = useCallback(() => {
    setOpenSheet(null);
  }, []);

  const openThemeSheet = useCallback(() => {
    setOpenSheet(SHEET.THEME);
  }, []);

  const openLocaleSheet = useCallback(() => {
    setOpenSheet(SHEET.LOCALE);
  }, []);

  const openContentSheet = useCallback(() => {
    setOpenSheet(SHEET.CONTENT);
  }, []);

  const selectTheme = useCallback(
    (value: ThemePreference) => {
      setTheme(value);
      closeSheet();
    },
    [closeSheet, setTheme],
  );

  const selectLocale = useCallback(
    (value: Locale) => {
      setLocale(value);
      closeSheet();
    },
    [closeSheet, setLocale],
  );

  const selectContentLanguage = useCallback(
    (value: Locale) => {
      setContentLanguage(value);
      closeSheet();
    },
    [closeSheet, setContentLanguage],
  );

  const closeLabel = tCommon('actions.close');

  return (
    <SettingsGroup title={t('settings.sectionAppearance')}>
      <DisclosureRow
        label={t('settings.theme')}
        value={t(THEME_LABEL_KEY[theme])}
        onPress={openThemeSheet}
      />

      <DisclosureRow
        divided
        label={t('settings.language')}
        value={LOCALE_LABEL[locale]}
        onPress={openLocaleSheet}
      />

      <DisclosureRow
        divided
        label={t('settings.contentLanguage')}
        value={LOCALE_LABEL[contentLanguage ?? locale]}
        onPress={openContentSheet}
      />

      <OptionSheet
        visible={openSheet === SHEET.THEME}
        title={t('settings.theme')}
        closeLabel={closeLabel}
        options={themeOptions}
        value={theme}
        onSelect={selectTheme}
        onClose={closeSheet}
      />

      <OptionSheet
        visible={openSheet === SHEET.LOCALE}
        title={t('settings.language')}
        closeLabel={closeLabel}
        options={languageOptions}
        value={locale}
        onSelect={selectLocale}
        onClose={closeSheet}
      />

      <OptionSheet
        visible={openSheet === SHEET.CONTENT}
        title={t('settings.contentLanguage')}
        closeLabel={closeLabel}
        options={languageOptions}
        value={contentLanguage ?? locale}
        onSelect={selectContentLanguage}
        onClose={closeSheet}
      />
    </SettingsGroup>
  );
};

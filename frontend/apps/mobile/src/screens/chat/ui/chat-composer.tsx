import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, TextInput, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { GENERATION_SOURCE, MOTION, type GenerationSource } from '@/shared/config';
import { GlassSurface, GLYPH, Icon, PressableScale, Text, VectorIcon } from '@/shared/ui';

import { ATTACHMENT_ICON_NAME } from './attachment-bubble';

const COMPOSER_RADIUS = 28;
const COMPOSER_HEIGHT = 56;
const COMPOSER_GLYPH_SIZE = 20;
const OPTION_GLYPH_SIZE = 16;
const TOGGLE_ROTATION = 45;
const OPTION_SHIFT = 14;
const CHIP_GLYPH_SIZE = 18;
const CHIP_CLOSE_SIZE = 12;

const chipEntering = FadeIn.duration(MOTION.CHAT_SWAP_MS)
  .withInitialValues({ opacity: 0, transform: [{ translateY: 8 }, { scale: 0.96 }] })
  .reduceMotion(ReduceMotion.System);

const chipExiting = FadeOut.duration(MOTION.PULL_RELEASE_MS).reduceMotion(ReduceMotion.System);

const SOURCES = [
  { source: GENERATION_SOURCE.DOCUMENT, glyph: GLYPH.DOCUMENT, labelKey: 'attach.short.document' },
  { source: GENERATION_SOURCE.ARTICLE, glyph: GLYPH.LINK, labelKey: 'attach.short.article' },
  {
    source: GENERATION_SOURCE.RECORDING,
    glyph: GLYPH.WAVEFORM,
    labelKey: 'attach.short.recording',
  },
] as const;

export interface StagedAttachmentView {
  readonly filename: string;
  readonly sourceKind: GenerationSource;
}

export interface ChatComposerProps {
  placeholder: string;
  attachment: StagedAttachmentView | null;
  isPending: boolean;
  isUploading: boolean;
  uploadPercent: number;
  errorMessage: string | null;
  onSend: (text: string) => boolean;
  canSubmit: (text: string) => boolean;
  onSelectSource: (source: GenerationSource) => void;
  onRemoveAttachment: () => void;
}

export const ChatComposer = ({
  placeholder,
  attachment,
  isPending,
  isUploading,
  uploadPercent,
  errorMessage,
  onSend,
  canSubmit,
  onSelectSource,
  onRemoveAttachment,
}: ChatComposerProps) => {
  const { t } = useTranslation('chat');
  const [value, setValue] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const expansion = useSharedValue(0);
  const trimmed = value.trim();
  const canSend = attachment === null ? canSubmit(trimmed) : true;

  const setExpanded = useCallback(
    (next: boolean) => {
      setIsExpanded(next);
      expansion.value = withSpring(next ? 1 : 0, {
        ...MOTION.SLIDE,
        reduceMotion: ReduceMotion.System,
      });
    },
    [expansion],
  );

  const handleToggle = useCallback(() => {
    setExpanded(!isExpanded);
  }, [isExpanded, setExpanded]);

  const handleSelect = useCallback(
    (source: GenerationSource) => {
      setExpanded(false);
      onSelectSource(source);
    },
    [onSelectSource, setExpanded],
  );

  const handleSend = useCallback(() => {
    if (!canSend) {
      return;
    }

    if (onSend(trimmed)) {
      setValue('');
    }
  }, [canSend, onSend, trimmed]);

  const toggleStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${expansion.value * TOGGLE_ROTATION}deg` }],
  }));

  const inputStyle = useAnimatedStyle(() => ({
    opacity: 1 - expansion.value,
    transform: [{ translateX: expansion.value * OPTION_SHIFT }],
  }));

  const optionsStyle = useAnimatedStyle(() => ({
    opacity: expansion.value,
    transform: [{ translateX: (1 - expansion.value) * -OPTION_SHIFT }],
  }));

  if (isPending) {
    return (
      <GlassSurface cornerRadius={COMPOSER_RADIUS} style={{ height: COMPOSER_HEIGHT }}>
        <View className="flex-1 flex-row items-center gap-3 px-5">
          <ActivityIndicator />
          <Text variant="label" muted numberOfLines={1} className="shrink">
            {isUploading ? t('attach.uploading', { percent: uploadPercent }) : t('attach.reading')}
          </Text>
        </View>
      </GlassSurface>
    );
  }

  return (
    <View className="gap-2">
      {attachment === null ? null : (
        <Animated.View
          entering={chipEntering}
          exiting={chipExiting}
          className="flex-row items-center gap-2 self-start rounded-full border border-border bg-surface py-1.5 pl-3 pr-1.5"
        >
          <Icon
            name={ATTACHMENT_ICON_NAME[attachment.sourceKind]}
            size={CHIP_GLYPH_SIZE}
            className="text-primary"
          />

          <Text variant="label" numberOfLines={1} className="max-w-[200px]">
            {attachment.filename}
          </Text>

          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t('composer.removeAttachment')}
            onPress={onRemoveAttachment}
            className="h-7 w-7 items-center justify-center rounded-full bg-neutral"
          >
            <VectorIcon glyph={GLYPH.CLOSE} size={CHIP_CLOSE_SIZE} className="text-foreground" />
          </PressableScale>
        </Animated.View>
      )}

      {errorMessage === null ? null : (
        <Text variant="label" numberOfLines={2} className="px-4 !text-danger">
          {errorMessage}
        </Text>
      )}

      <GlassSurface cornerRadius={COMPOSER_RADIUS} interactive style={{ height: COMPOSER_HEIGHT }}>
        <View className="flex-1 flex-row items-center gap-1 p-1.5">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={isExpanded ? t('attach.close') : t('composer.attach')}
            accessibilityState={{ expanded: isExpanded }}
            onPress={handleToggle}
            className="h-11 w-11 items-center justify-center rounded-full bg-neutral"
          >
            <Animated.View style={toggleStyle}>
              <VectorIcon
                glyph={GLYPH.ADD}
                size={COMPOSER_GLYPH_SIZE}
                className="text-foreground"
              />
            </Animated.View>
          </PressableScale>

          <View className="h-11 flex-1">
            <Animated.View
              pointerEvents={isExpanded ? 'none' : 'auto'}
              style={inputStyle}
              className="absolute inset-0 flex-row items-center gap-1"
            >
              <TextInput
                className="h-11 flex-1 px-1.5 text-input text-foreground"
                placeholderClassName="text-muted"
                accessibilityLabel={t('composer.label')}
                accessibilityElementsHidden={isExpanded}
                placeholder={placeholder}
                value={value}
                onChangeText={setValue}
                onSubmitEditing={handleSend}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="send"
                submitBehavior="submit"
              />

              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t('composer.send')}
                accessibilityState={{ disabled: !canSend }}
                disabled={!canSend}
                onPress={handleSend}
                className={[
                  'h-11 w-11 items-center justify-center rounded-full',
                  canSend ? 'bg-primary' : 'bg-neutral',
                ].join(' ')}
              >
                <VectorIcon
                  glyph={GLYPH.SEND}
                  size={COMPOSER_GLYPH_SIZE}
                  className={canSend ? 'text-white' : 'text-muted'}
                />
              </PressableScale>
            </Animated.View>

            <Animated.View
              pointerEvents={isExpanded ? 'auto' : 'none'}
              style={optionsStyle}
              className="absolute inset-0 flex-row items-center gap-1"
              accessibilityElementsHidden={!isExpanded}
            >
              {SOURCES.map((entry) => (
                <PressableScale
                  key={entry.source}
                  accessibilityRole="button"
                  accessibilityLabel={t(entry.labelKey)}
                  onPress={() => {
                    handleSelect(entry.source);
                  }}
                  containerClassName="flex-1"
                  className="h-11 flex-row items-center justify-center gap-1 rounded-full bg-neutral px-1"
                >
                  <VectorIcon
                    glyph={entry.glyph}
                    size={OPTION_GLYPH_SIZE}
                    className="text-foreground"
                  />
                  <Text variant="label" numberOfLines={1} className="shrink">
                    {t(entry.labelKey)}
                  </Text>
                </PressableScale>
              ))}
            </Animated.View>
          </View>
        </View>
      </GlassSurface>
    </View>
  );
};

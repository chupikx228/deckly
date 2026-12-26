import { useState } from 'react';
import { View } from 'react-native';

import {
  BackHeader,
  Button,
  Card,
  EmptyState,
  GlassSurface,
  IconButton,
  OptionList,
  SegmentedControl,
  TAB_ICON_NAME,
  TabIcon,
  Text,
  TextField,
  type ButtonVariant,
  type TextVariant,
} from '@/shared/ui';

const TEXT_VARIANTS: readonly TextVariant[] = [
  'display',
  'title',
  'heading',
  'subtitle',
  'body',
  'label',
  'caption',
];

const BUTTON_VARIANTS: readonly ButtonVariant[] = [
  'primary',
  'secondary',
  'neutral',
  'ghost',
  'danger',
];

const SWATCHES = [
  ['background', 'bg-background'],
  ['surface', 'bg-surface'],
  ['border', 'bg-border'],
  ['primary', 'bg-primary'],
  ['primary-soft', 'bg-primary-soft'],
  ['accent', 'bg-accent'],
  ['accent-soft', 'bg-accent-soft'],
  ['accent-strong', 'bg-accent-strong'],
  ['neutral', 'bg-neutral'],
  ['neutral-tile', 'bg-neutral-tile'],
  ['success', 'bg-success'],
  ['success-soft', 'bg-success-soft'],
  ['danger', 'bg-danger'],
] as const;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View className="gap-3 pt-6">
    <Text variant="label" muted>
      {title}
    </Text>
    {children}
  </View>
);

export const GalleryScreen = () => {
  const [segment, setSegment] = useState('10');
  const [option, setOption] = useState('basic');
  const [text, setText] = useState('');

  return (
    <View className="flex-1 gap-2">
      <Section title="colour">
        <View className="flex-row flex-wrap gap-2">
          {SWATCHES.map(([name, cls]) => (
            <View key={name} className="w-[30%] gap-1">
              <View className={`h-12 rounded-xl border border-border ${cls}`} />
              <Text variant="caption">{name}</Text>
            </View>
          ))}
        </View>
      </Section>

      <Section title="typography">
        {TEXT_VARIANTS.map((variant) => (
          <Text key={variant} variant={variant}>
            {variant}
          </Text>
        ))}
      </Section>

      <Section title="button">
        {BUTTON_VARIANTS.map((variant) => (
          <Button key={variant} variant={variant} label={variant} onPress={() => undefined} />
        ))}
        <Button label="loading" isLoading onPress={() => undefined} />
        <Button label="disabled" disabled onPress={() => undefined} />
        <View className="flex-row gap-2">
          <Button label="small" size="small" fullWidth={false} onPress={() => undefined} />
          <Button label="medium" size="medium" fullWidth={false} onPress={() => undefined} />
        </View>
      </Section>

      <Section title="card">
        <Card>
          <Text variant="heading">Card</Text>
          <Text variant="caption">Static surface</Text>
        </Card>
        <Card onPress={() => undefined}>
          <Text variant="heading">Pressable card</Text>
        </Card>
      </Section>

      <Section title="back header">
        <BackHeader title="Centred title" accessibilityLabel="back" onBack={() => undefined} />
      </Section>

      <Section title="icon button">
        <View className="flex-row items-center gap-3">
          <IconButton name="search" accessibilityLabel="search" onPress={() => undefined} />
          <IconButton
            name="search"
            surface="neutral"
            accessibilityLabel="search neutral"
            onPress={() => undefined}
          />
          <IconButton
            name="search"
            surface="glass"
            accessibilityLabel="search glass"
            onPress={() => undefined}
          />
          <IconButton
            name="add"
            tone="primary"
            accessibilityLabel="add"
            onPress={() => undefined}
          />
          <IconButton
            name="trash"
            tone="danger"
            accessibilityLabel="delete"
            onPress={() => undefined}
          />
        </View>
      </Section>

      <Section title="tab icon">
        <View className="flex-row gap-5">
          <TabIcon name={TAB_ICON_NAME.HOME} color="#5B4BF7" />
          <TabIcon name={TAB_ICON_NAME.CREATE} color="#5B4BF7" />
          <TabIcon name={TAB_ICON_NAME.DECKS} color="#5B4BF7" />
          <TabIcon name={TAB_ICON_NAME.PROGRESS} color="#5B4BF7" />
        </View>
      </Section>

      <Section title="glass surface">
        <View className="h-20 items-center justify-center rounded-card bg-primary-soft">
          <GlassSurface cornerRadius={24} style={{ height: 48, width: 200 }}>
            <View className="flex-1 items-center justify-center">
              <Text variant="label">glass</Text>
            </View>
          </GlassSurface>
        </View>
      </Section>

      <Section title="segmented control">
        <SegmentedControl
          options={[
            { value: '10', label: '10' },
            { value: '20', label: '20' },
            { value: '30', label: '30' },
          ]}
          value={segment}
          onChange={setSegment}
        />
      </Section>

      <Section title="text field">
        <TextField label="Label" placeholder="Placeholder" value={text} onChangeText={setText} />
        <TextField label="With error" error="Something is wrong" value="" />
      </Section>

      <Section title="option list">
        <OptionList
          options={[
            { value: 'basic', label: 'Basic', description: 'Front and back' },
            { value: 'cloze', label: 'Cloze', description: 'Fill in the blank' },
          ]}
          value={option}
          onChange={setOption}
        />
      </Section>

      <Section title="empty state">
        <EmptyState
          title="Nothing here"
          description="This is what an empty list looks like."
          actionLabel="Action"
          onAction={() => undefined}
        />
      </Section>
    </View>
  );
};

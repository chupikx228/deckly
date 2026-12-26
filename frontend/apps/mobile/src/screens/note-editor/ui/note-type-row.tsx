import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { DisclosureRow, GLYPH, OptionSheet, Text, type OptionItem } from '@/shared/ui';

import type { EditableNoteType } from '../model/note-form-values';

const SECTION_GAP = 8;

export interface NoteTypeRowProps {
  label: string;
  hint: string;
  value: EditableNoteType;
  valueLabel: string;
  options: readonly OptionItem<EditableNoteType>[];
  closeLabel: string;
  onChange: (noteType: EditableNoteType) => void;
}

export const NoteTypeRow = ({
  label,
  hint,
  value,
  valueLabel,
  options,
  closeLabel,
  onChange,
}: NoteTypeRowProps) => {
  const [isOpen, setIsOpen] = useState(false);

  const handleOpen = useCallback(() => {
    setIsOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    setIsOpen(false);
  }, []);

  const handleSelect = useCallback(
    (noteType: EditableNoteType) => {
      onChange(noteType);
      setIsOpen(false);
    },
    [onChange],
  );

  return (
    <View style={{ gap: SECTION_GAP }}>
      <View className="overflow-hidden rounded-card border border-border bg-surface">
        <DisclosureRow
          label={label}
          value={valueLabel}
          glyph={GLYPH.CHEVRON_EXPAND}
          expanded={isOpen}
          onPress={handleOpen}
        />
      </View>

      <Text muted className="mx-[16px] text-[13px] leading-[18px]">
        {hint}
      </Text>

      <OptionSheet
        visible={isOpen}
        title={label}
        closeLabel={closeLabel}
        options={options}
        value={value}
        onSelect={handleSelect}
        onClose={handleClose}
      />
    </View>
  );
};

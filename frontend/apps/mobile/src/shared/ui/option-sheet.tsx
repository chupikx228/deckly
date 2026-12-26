import { BottomSheet } from './bottom-sheet';
import { OptionList, type OptionItem } from './option-list';

export interface OptionSheetProps<Value extends string> {
  visible: boolean;
  title: string;
  closeLabel: string;
  options: readonly OptionItem<Value>[];
  value: Value;
  onSelect: (value: Value) => void;
  onClose: () => void;
}

export const OptionSheet = <Value extends string>({
  visible,
  title,
  closeLabel,
  options,
  value,
  onSelect,
  onClose,
}: OptionSheetProps<Value>) => (
  <BottomSheet visible={visible} title={title} closeLabel={closeLabel} onClose={onClose}>
    <OptionList options={options} value={value} onChange={onSelect} />
  </BottomSheet>
);

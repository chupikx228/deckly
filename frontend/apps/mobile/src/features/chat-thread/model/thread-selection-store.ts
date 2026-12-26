import { create } from 'zustand';

interface ThreadSelectionState {
  readonly chosenId: string | null;
  readonly hasChosen: boolean;
  readonly isHistoryOpen: boolean;
  selectThread: (threadId: string) => void;
  startNewChat: () => void;
  openHistory: () => void;
  closeHistory: () => void;
}

export const useThreadSelectionStore = create<ThreadSelectionState>((set) => ({
  chosenId: null,
  hasChosen: false,
  isHistoryOpen: false,
  selectThread: (threadId) => {
    set({ chosenId: threadId, hasChosen: true, isHistoryOpen: false });
  },
  startNewChat: () => {
    set({ chosenId: null, hasChosen: true, isHistoryOpen: false });
  },
  openHistory: () => {
    set({ isHistoryOpen: true });
  },
  closeHistory: () => {
    set({ isHistoryOpen: false });
  },
}));

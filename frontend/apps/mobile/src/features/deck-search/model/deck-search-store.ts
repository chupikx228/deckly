import { create } from 'zustand';

interface DeckSearchState {
  readonly isOpen: boolean;
  readonly query: string;
  openSearch: () => void;
  closeSearch: () => void;
  setQuery: (value: string) => void;
}

export const useDeckSearchStore = create<DeckSearchState>((set) => ({
  isOpen: false,
  query: '',
  openSearch: () => {
    set({ isOpen: true, query: '' });
  },
  closeSearch: () => {
    set({ isOpen: false, query: '' });
  },
  setQuery: (query) => {
    set({ query });
  },
}));

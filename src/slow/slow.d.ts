export declare const SLOW: {
  builtIn(name: string): boolean;
  windows(): boolean;
  plain(name: string): string;
  show(box: HTMLElement, o: { card: string; weak: boolean; touch: boolean; english: boolean; tip?: string; less?: { text: string; on: () => void }; done?: () => void }): void;
};

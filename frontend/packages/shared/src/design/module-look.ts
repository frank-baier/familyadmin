import type { ChipColor } from '../foundation/Design';

/** Icon and data colour of each module in the design system's icon set. */
export const MODULE_LOOK: Record<string, { icon: string; color: ChipColor; hint: string }> = {
  tasks: { icon: 'checkCircle', color: 1, hint: 'Wer macht was bis wann' },
  recipes: { icon: 'chefHat', color: 4, hint: 'Rezepte und Mahlzeitenplan' },
  travel: { icon: 'plane', color: 6, hint: 'Reisen, Packlisten, Dokumente' },
  notes: { icon: 'pencil', color: 2, hint: 'Personen, Ideen und mehr' },
  documents: { icon: 'folder', color: 5, hint: 'Archiv, Eingang, KI fragen' },
  finance: { icon: 'trending', color: 7, hint: 'Depots und Analysen' },
  sport: { icon: 'bike', color: 3, hint: 'Umfang, Fitness, Strecken' },
};

/** Fetching and keeping the recording recipe (recordRecipe.ts). */
import { getText } from './github.ts';
import { readSettings, storage } from './host.ts';
import { DEFAULT_RECIPE, defaultRecipeSource, parseRecipeSource, validateRecordRecipe, type RecordRecipe } from './recordRecipe.ts';
import { GitHubError } from './github.ts';

export interface KeptRecipe { recipe: RecordRecipe; source: string; at: string }

export const recipeSource = (slug: string) => { const s = readSettings(); return s.recipe.trim() || defaultRecipeSource(s.repo, slug); };

/** The last good recipe kept on this device, else the built-in one. */
export function currentRecipe(slug: string): KeptRecipe {
  const kept = storage()?.get<KeptRecipe | null>('recipeKept', null);
  const valid = kept ? validateRecordRecipe(kept.recipe) : null;
  return valid && kept ? { ...kept, recipe: valid } : { recipe: DEFAULT_RECIPE, source: 'built in', at: '' };
}

export type FetchResult = { ok: true; kept: KeptRecipe; changed: boolean } | { ok: false; message: string; kept: KeptRecipe };

/** Reads the recipe from its file and keeps it. A missing file means the built-in recipe; any other problem keeps the last good one. */
export async function updateRecipe(slug: string): Promise<FetchResult> {
  const from = recipeSource(slug);
  const before = currentRecipe(slug);
  const src = parseRecipeSource(from);
  if (!src) return { ok: false, message: `"${from}" is not Owner/Repo/path.json.`, kept: before };
  try {
    const f = await getText(src.owner, src.repo, src.path, readSettings().token || undefined);
    const recipe = validateRecordRecipe(JSON.parse(f.text));
    if (!recipe) return { ok: false, message: `The recipe in ${from} is not usable (it needs at least "version"). The last good one is kept.`, kept: before };
    const kept: KeptRecipe = { recipe, source: from, at: new Date().toISOString() };
    storage()?.set('recipeKept', kept);
    return { ok: true, kept, changed: JSON.stringify(recipe) !== JSON.stringify(before.recipe) };
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) {
      storage()?.set('recipeKept', null);
      return { ok: true, kept: { recipe: DEFAULT_RECIPE, source: 'built in', at: '' }, changed: before.source !== 'built in' };
    }
    return { ok: false, message: `${(e as Error).message} The last good recipe is kept.`, kept: before };
  }
}

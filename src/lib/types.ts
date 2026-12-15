import type { Aisle, Unit } from './ingredients';

export type SourceType = 'manual' | 'photo' | 'web' | 'instagram' | 'tiktok' | 'text';
export type OvenMode = 'fan' | 'conventional' | 'grill' | 'top_bottom' | 'bottom';
export type ResourceType = 'list' | 'collection' | 'recipe';
export type Role = 'editor' | 'viewer';

export interface Ingredient {
  raw: string;
  quantity: number | null;
  unit: Unit | null;
  name: string;
  normalized_name: string;
  section?: string | null;
  /** Set by AI import when it was unsure about the amount. */
  uncertain?: boolean;
}

export interface Step {
  text: string;
  timer_minutes: number | null;
}

export interface Recipe {
  id: string;
  owner_id: string;
  collection_id: string | null;
  title: string;
  description: string | null;
  servings: number;
  total_minutes: number | null;
  oven_temp_c: number | null;
  oven_mode: OvenMode | null;
  oven_minutes: number | null;
  source_url: string | null;
  source_type: SourceType;
  ingredients: Ingredient[];
  steps: Step[];
  notes: string | null;
  tags: string[];
  cover_path: string | null;
  created_at: string;
  updated_at: string;
}

export type RecipeDraft = Omit<Recipe, 'id' | 'owner_id' | 'created_at' | 'updated_at' | 'cover_path' | 'collection_id'> & {
  id?: string;
  collection_id?: string | null;
  cover_path?: string | null;
  /** Local or storage photo paths waiting to be saved. */
  photos?: string[];
};

export interface RecipePhoto {
  id: string;
  recipe_id: string;
  storage_path: string;
  position: number;
}

export interface ShoppingList {
  id: string;
  owner_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface ListItem {
  id: string;
  list_id: string;
  name: string;
  normalized_name: string;
  quantity: number | null;
  unit: Unit | null;
  aisle: Aisle;
  checked: boolean;
  note: string | null;
  added_by: string | null;
  from_recipe_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Member {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  role: Role | 'owner';
  is_owner: boolean;
}

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  language: 'bg' | 'en';
}

export interface ImportJob {
  id: string;
  source: Exclude<SourceType, 'manual'>;
  status: 'pending' | 'running' | 'done' | 'failed';
  result: RecipeDraft | null;
  error: string | null;
  created_at: string;
}

/** One line of the "Send to eBag" review. */
export interface EbagMatch {
  item_id: string;
  item_name: string;
  normalized_name: string;
  remembered: boolean;
  product: EbagProduct | null;
  alternatives: EbagProduct[];
  quantity: number;
}

export interface EbagProduct {
  id: string;
  name: string;
  price: number | null;
  unit_label: string | null;
  image_url: string | null;
}

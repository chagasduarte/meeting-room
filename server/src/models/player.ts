export type Gender = 'female' | 'male';

export type BodyPartKey = 'base' | 'head' | 'eyes' | 'hair' | 'torso' | 'legs' | 'feet' | 'shoes';

export type PlayerAppearance = Record<BodyPartKey, string | null>;

export const BODY_PART_KEYS: BodyPartKey[] = [
    'base',
    'head',
    'eyes',
    'hair',
    'torso',
    'legs',
    'feet',
    'shoes'
];

export function createDefaultAppearance(gender: Gender = 'male'): PlayerAppearance {
    return {
        base: gender === 'female' ? 'femalebase' : 'malebase',
        head: null,
        eyes: null,
        hair: null,
        torso: null,
        legs: null,
        feet: null,
        shoes: null
    };
}

export function normalizeAppearance(rawAppearance: unknown, gender: Gender = 'male'): PlayerAppearance {
    const appearance = createDefaultAppearance(gender);
    if (!rawAppearance || typeof rawAppearance !== 'object') {
        return appearance;
    }
    const raw = rawAppearance as Record<string, unknown>;
    for (const key of BODY_PART_KEYS) {
        if (key in raw) {
            const val = raw[key];
            if (typeof val === 'string' && val.trim().length > 0 && val !== 'none' && val !== 'null') {
                appearance[key] = val.trim();
            } else {
                appearance[key] = null;
            }
        }
    }
    // Handle alias mappings if needed
    if (!appearance.torso && typeof raw.shirt === 'string' && raw.shirt.trim() && raw.shirt !== 'none') {
        appearance.torso = raw.shirt.trim();
    }
    if (!appearance.legs && typeof raw.pants === 'string' && raw.pants.trim() && raw.pants !== 'none') {
        appearance.legs = raw.pants.trim();
    }
    if (!appearance.feet && appearance.shoes) {
        appearance.feet = appearance.shoes;
    } else if (!appearance.shoes && appearance.feet) {
        appearance.shoes = appearance.feet;
    }
    if (!appearance.base) {
        appearance.base = gender === 'female' ? 'femalebase' : 'malebase';
    }
    return appearance;
}

export interface Player {
    x: number;
    y: number;
    /** Compatibility alias for playerId. */
    id: string;
    playerId: string;
    color: number;
    spriteKey: string;
    folder: string;
    name: string;
    anim: string;
    flipX: boolean;
    hp: number;
    maxHp: number;
    room: string;
    gender: Gender;
    appearance: PlayerAppearance;
}

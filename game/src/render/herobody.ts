/** What the bodycam code gets from the cast: his untouched skinned meshes and a switch. */
import * as THREE from 'three';

export interface HeroBody {
  /** everything below the neck: skin (whole, with the head), clothes, shoes. mesh.name = 'skin' | 'jacket' | 'suit' | 'shoes' | ... ('base' etc. at Low) */
  meshes: THREE.SkinnedMesh[];
  /** head, hair, hat, tie, medal: already hidden by the cast in bodycam */
  headParts: THREE.Object3D[];
  /** bone name by skinIndex. 'half_x' (Medium and High) turns halfway between bone x and its parent */
  names: string[];
  bones: THREE.Bone[];
  /** rest height of a bone, m; the geometry is in this rest pose, facing +Z */
  restY(bone: string): number;
}
export interface FirstPerson { on(bodycam: boolean): void; dispose(): void }
/** ./firstperson.ts exports `firstPerson(body: HeroBody): FirstPerson`; it is called once per loaded hero. Without that file only the head is hidden. */
const files = import.meta.glob('./firstperson.ts');
let factory: ((b: HeroBody) => FirstPerson) | null = null;
export async function loadFirstPerson(): Promise<void> { try { factory = ((await files['./firstperson.ts']?.()) as { firstPerson?: typeof factory } | undefined)?.firstPerson ?? null; } catch (e) { console.warn('cast: firstperson', e); } }
export function firstPersonFor(b: HeroBody): FirstPerson | null { try { return factory?.(b) ?? null; } catch (e) { console.warn('cast: firstperson', e); return null; } }

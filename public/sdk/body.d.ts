// The types of the contract of a 3D body (body.js). The guide: docs/bodies.md.

export type Bone =
  | 'hips' | 'spine' | 'head'
  | 'leftUpperArm' | 'leftLowerArm' | 'leftHand' | 'rightUpperArm' | 'rightLowerArm' | 'rightHand'
  | 'leftUpperLeg' | 'leftLowerLeg' | 'leftFoot' | 'rightUpperLeg' | 'rightLowerLeg' | 'rightFoot';
export type OtherBone = 'chest' | 'upperChest' | 'neck' | 'leftShoulder' | 'rightShoulder' | 'leftToes' | 'rightToes' | 'leftEye' | 'rightEye';
export type Face = 'blink' | 'talk' | 'happy' | 'sad';
export type Weight = 'bytes' | 'triangles' | 'texture' | 'materials' | 'joints';

/** What is said of a body: JSON, the same whatever its file was. */
export interface BodyAbout {
  sdk: 1;
  kind: 'vrm1' | 'vrm0' | 'glb';
  name: string | null;
  author: string | null;
  /** The address of its license, or its name. */
  license: string | null;
  /** Who may use it, as the file says: its author only, whoever they allowed, or everyone. null: it does not say. */
  use: 'author' | 'allowed' | 'everyone' | null;
  /** Whether the file may be passed on. null: it does not say. */
  share: boolean | null;
  /** Which way it looks: 1, to +z; -1, to -z. */
  front: 1 | -1;
  /** Its height and the one of its hips over its feet, in its own units. */
  tall: number; hips: number;
  /** Which node of the file is each bone. */
  bones: Record<Bone, number> & Partial<Record<OtherBone, number>>;
  /** Which shapes of which meshes make each face (`weight`: 0 to 1). */
  faces: Partial<Record<Face, { mesh: number; target: number; weight: number }[]>>;
  weight: Record<Weight, number>;
}

export interface BodyProblem { code: string; is?: number; most?: number; light?: number; missing?: Bone[]; bone?: Bone; of?: Bone; name?: string; what?: string; n?: number }
export interface BodyCheck { ok: boolean; errors: BodyProblem[]; warnings: BodyProblem[]; about: BodyAbout | null }
export interface BodyFile extends BodyCheck {
  /** Only when `ok`: the file's glTF, its numbers and its pictures. */
  gltf?: any;
  read?(accessor: number): { array: ArrayLike<number> & ArrayBufferView; size: number; count: number; normalized: boolean };
  image?(index: number): { bytes: Uint8Array; type: string };
}

export const BODY_SDK: 1;
export const BONES: readonly Bone[];
export const MORE_BONES: readonly OtherBone[];
export const FACES: readonly Face[];
export const LIMITS: Readonly<Record<Weight, { light: number; most: number }>>;
export function readBody(bytes: Uint8Array | ArrayBuffer): BodyFile;
export function checkBody(bytes: Uint8Array | ArrayBuffer): BodyCheck;
export function pictureSize(bytes: Uint8Array): { w: number; h: number } | null;

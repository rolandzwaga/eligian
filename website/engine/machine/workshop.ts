/** Makes the parts of the machine: toon-coloured meshes that also exist for the ink lines. */
import {
  BufferAttribute,
  type BufferGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  NoBlending,
  type Object3D,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LINES_FRAGMENT, LINES_VERTEX, textureOf } from './look';

export const box = (w: number, h: number, d: number, round = 0.06) =>
  new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.25 ? 1 : 3, Math.min(round, w / 2.1, h / 2.1, d / 2.1));
export const tube = (top: number, bottom: number, height: number, sides = 24, open = false) =>
  new CylinderGeometry(top, bottom, height, sides, 1, open);
export const ball = (radius: number) => new SphereGeometry(radius, 20, 14);

export class Workshop {
  readonly scene = new Scene();
  /** Every mesh with the material of the picture and the one of the lines */
  readonly inked: [Mesh, Material, Material][] = [];
  /** What gets no lines */
  readonly plain: Object3D[] = [];
  private readonly steps: DataTexture;
  private readonly lines = this.lineMaterial();

  constructor() {
    this.steps = new DataTexture(new Uint8Array([150, 215, 255]), 3, 1, RedFormat);
    this.steps.minFilter = NearestFilter;
    this.steps.magFilter = NearestFilter;
    this.steps.needsUpdate = true;
  }

  private lineMaterial(map: Texture | null = null) {
    return new ShaderMaterial({
      vertexShader: LINES_VERTEX,
      fragmentShader: LINES_FRAGMENT,
      uniforms: { map: { value: map }, cut: { value: map ? 1 : 0 } },
      blending: NoBlending,
      side: DoubleSide,
    });
  }

  group(parent: Object3D = this.scene, x = 0, y = 0, z = 0): Group {
    const group = new Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  }

  toon(color: string, map?: Texture): MeshToonMaterial {
    return new MeshToonMaterial({ color, gradientMap: this.steps, ...(map ? { map } : {}) });
  }

  mesh(geometry: BufferGeometry, color: string | Material, parent: Object3D, x = 0, y = 0, z = 0): Mesh {
    const material = typeof color === 'string' ? this.toon(color) : color;
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.inked.push([mesh, material, this.lines]);
    return mesh;
  }

  /** The same shape many times */
  many(geometry: BufferGeometry, color: string, parent: Object3D, count: number): InstancedMesh {
    const material = this.toon(color);
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.castShadow = true;
    parent.add(mesh);
    this.inked.push([mesh, material, this.lines]);
    return mesh;
  }

  /** A flat picture, cut out along its edge */
  paper(canvas: HTMLCanvasElement, width: number, parent: Object3D, x = 0, y = 0, z = 0): Mesh {
    const map = textureOf(canvas);
    const material = new MeshBasicMaterial({ map, alphaTest: 0.5, side: DoubleSide });
    const height = (width * canvas.height) / canvas.width;
    const paper = this.mesh(new PlaneGeometry(width, height), material, parent, x, y, z);
    this.inked[this.inked.length - 1][2] = this.lineMaterial(map);
    return paper;
  }

  /** Something that is only light or shade */
  bare(mesh: Mesh, parent: Object3D = this.scene): Mesh {
    parent.add(mesh);
    this.plain.push(mesh);
    return mesh;
  }

  /** Makes one mesh of all the plain ones in a group: a machine of 300 parts is slow to draw */
  bake(group: Group): Group {
    const parts = group.children.filter(
      (part): part is Mesh =>
        part instanceof Mesh && !(part instanceof InstancedMesh) && part.material instanceof MeshToonMaterial && !part.material.map
    );
    const geometries = parts.map(part => {
      part.updateMatrix();
      const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      geometry.applyMatrix4(part.matrix);
      const { r, g, b } = (part.material as MeshToonMaterial).color;
      const colors = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
      return geometry;
    });
    group.remove(...parts);
    for (const part of parts) {
      this.inked.splice(this.inked.findIndex(([mesh]) => mesh === part), 1);
      part.geometry.dispose();
      (part.material as Material).dispose();
    }
    const material = new MeshToonMaterial({ gradientMap: this.steps, vertexColors: true, side: DoubleSide });
    this.mesh(mergeGeometries(geometries), material, group);
    return group;
  }

  dispose(): void {
    this.scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      const material = object.material as Material & { map?: Texture | null };
      material.map?.dispose();
      material.dispose();
    });
    for (const [, , line] of this.inked) line.dispose();
    this.steps.dispose();
  }
}


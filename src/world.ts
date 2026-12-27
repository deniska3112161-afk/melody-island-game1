import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CreatureData, DecorationData, CreatureKind } from './types';

interface CreatureVisual {
  root: THREE.Group;
  ring: THREE.Mesh;
  phase: number;
}

const CREATURE_COLORS: Record<CreatureKind, number> = {
  bell: 0xffc65c,
  hum: 0x7bc7a3,
  pluck: 0x8db8f5,
  drum: 0xed8d91,
  sprout: 0x9aca70
};

function standard(color: THREE.ColorRepresentation, roughness = 0.78): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, cast = true): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = cast;
  result.receiveShadow = true;
  return result;
}

export class IslandWorld {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly clock = new THREE.Clock();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly creatures = new Map<string, CreatureVisual>();
  private readonly container: HTMLElement;
  private readonly onSelect: (id: string) => void;
  private resizeObserver: ResizeObserver | null = null;
  private pointerStart: { x: number; y: number } | null = null;
  private disposed = false;

  constructor(container: HTMLElement, onSelect: (id: string) => void) {
    this.container = container;
    this.onSelect = onSelect;
    container.innerHTML = '';

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.setSize(container.clientWidth || 900, container.clientHeight || 560);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.className = 'island-canvas';
    this.renderer.domElement.setAttribute('aria-label', 'Трёхмерный музыкальный остров');
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      100
    );
    this.camera.position.set(7.5, 7.2, 9.5);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 16;
    this.controls.maxPolarAngle = 1.38;
    this.controls.target.set(0, 0.7, 0);
    this.controls.update();

    this.scene.background = new THREE.Color(0xa6dff0);
    this.scene.fog = new THREE.Fog(0xa6dff0, 18, 38);
    this.buildLighting();
    this.buildEnvironment();

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.renderer.setAnimationLoop(this.renderFrame);
  }

  addCreature(data: CreatureData): void {
    this.removeCreature(data.id);
    const visual = this.createCreature(data);
    this.creatures.set(data.id, visual);
    this.scene.add(visual.root);
  }

  addDecoration(data: DecorationData): void {
    const group = new THREE.Group();
    group.position.set(data.x, 0.75, data.z);
    const stem = standard(0x548c5e);
    const petal = standard(data.type === 'flower' ? 0xf6a7c3 : data.type === 'mushroom' ? 0xf4a4a0 : 0xf3cb72);
    const center = standard(0xffdf75);
    if (data.type === 'flower') {
      const stalk = mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.46, 7), stem);
      stalk.position.y = 0.23;
      group.add(stalk);
      const flowerCenter = mesh(new THREE.SphereGeometry(0.105, 12, 10), center);
      flowerCenter.position.y = 0.51;
      group.add(flowerCenter);
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const petalMesh = mesh(new THREE.SphereGeometry(0.12, 10, 8), petal);
        petalMesh.scale.set(0.78, 0.62, 1);
        petalMesh.position.set(Math.cos(angle) * 0.16, 0.52, Math.sin(angle) * 0.16);
        group.add(petalMesh);
      }
    } else if (data.type === 'mushroom') {
      const stalkMesh = mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.42, 9), standard(0xffe6c6));
      stalkMesh.position.y = 0.21;
      group.add(stalkMesh);
      const cap = mesh(new THREE.SphereGeometry(0.31, 16, 12), petal);
      cap.scale.y = 0.58;
      cap.position.y = 0.47;
      group.add(cap);
      for (let i = 0; i < 4; i++) {
        const spot = mesh(new THREE.SphereGeometry(0.035, 8, 8), standard(0xffffff));
        const angle = (i / 4) * Math.PI * 2;
        spot.position.set(Math.cos(angle) * 0.19, 0.53, Math.sin(angle) * 0.19);
        group.add(spot);
      }
    } else {
      const base = mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.52, 8), standard(0x8e9b91));
      base.position.y = 0.26;
      group.add(base);
      const glass = mesh(new THREE.SphereGeometry(0.2, 12, 10), standard(0xffdf83, 0.22));
      glass.position.y = 0.62;
      group.add(glass);
      const glow = new THREE.PointLight(0xffd77e, 0.75, 2.2);
      glow.position.y = 0.65;
      group.add(glow);
    }
    this.scene.add(group);
  }

  selectCreature(id: string | null): void {
    for (const [creatureId, visual] of this.creatures) {
      visual.ring.visible = creatureId === id;
    }
  }

  private buildLighting(): void {
    const hemisphere = new THREE.HemisphereLight(0xe8f8ff, 0x67855f, 2.05);
    this.scene.add(hemisphere);

    const sun = new THREE.DirectionalLight(0xfff0cc, 2.35);
    sun.position.set(-5, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -10;
    sun.shadow.camera.right = 10;
    sun.shadow.camera.top = 10;
    sun.shadow.camera.bottom = -10;
    sun.shadow.bias = -0.0003;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0xc5eaff, 0.8);
    fill.position.set(7, 5, -6);
    this.scene.add(fill);
  }

  private buildEnvironment(): void {
    const rockTexture = this.makeSpeckleTexture('#9a7863', '#b08b70', 110);
    const rockMaterial = new THREE.MeshStandardMaterial({ map: rockTexture, roughness: 1 });
    const island = mesh(new THREE.CylinderGeometry(5.15, 4.12, 1.45, 18, 2), rockMaterial);
    island.position.y = -0.02;
    island.castShadow = true;
    this.scene.add(island);

    const underside = mesh(new THREE.ConeGeometry(3.35, 2.5, 10, 2), standard(0x806a60));
    underside.position.set(0, -1.78, 0);
    underside.rotation.y = 0.2;
    this.scene.add(underside);

    const grassTexture = this.makeSpeckleTexture('#82bd78', '#a0d18a', 250);
    grassTexture.wrapS = THREE.RepeatWrapping;
    grassTexture.wrapT = THREE.RepeatWrapping;
    grassTexture.repeat.set(1.7, 1.7);
    const grassMaterial = new THREE.MeshStandardMaterial({ map: grassTexture, roughness: 1 });
    const grass = mesh(new THREE.CircleGeometry(5.08, 96), grassMaterial, false);
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = 0.715;
    this.scene.add(grass);

    const rim = mesh(new THREE.TorusGeometry(5.05, 0.075, 8, 96), standard(0x6da96c), false);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.73;
    this.scene.add(rim);

    this.addPath();
    this.addCastle();
    this.addStage();
    [
      [-3.9, -2.6, 0.9], [-4.0, 1.25, 0.78], [-2.7, 3.25, 0.88],
      [3.7, -2.65, 0.85], [4.1, 1.55, 0.82], [2.8, 3.2, 0.72],
      [-1.4, -4.15, 0.7], [1.35, -4.15, 0.73]
    ].forEach(([x, z, scale]) => this.addTree(x, z, scale));

    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const radius = 4.1 + (i % 3) * 0.24;
      this.addFlower(Math.cos(angle) * radius, Math.sin(angle) * radius, i % 4 === 0);
    }
    this.addCloud(-7, 4.8, -3, 1.15);
    this.addCloud(7, 5.2, 1.5, 1.25);
    this.addCloud(0, 6.7, -8, 1.1);

    const smallRock = standard(0xa9907a);
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4;
      const radius = 4.45 + (i % 2) * 0.15;
      const stone = mesh(new THREE.DodecahedronGeometry(0.18 + (i % 3) * 0.045, 0), smallRock);
      stone.position.set(Math.cos(angle) * radius, 0.83, Math.sin(angle) * radius);
      stone.rotation.set(angle, angle * 0.8, 0.2);
      this.scene.add(stone);
    }
  }

  private makeSpeckleTexture(base: string, speckle: string, count: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) return new THREE.CanvasTexture(canvas);
    context.fillStyle = base;
    context.fillRect(0, 0, 256, 256);
    for (let i = 0; i < count; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const radius = 0.6 + Math.random() * 2.1;
      context.globalAlpha = 0.12 + Math.random() * 0.24;
      context.fillStyle = speckle;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private addPath(): void {
    const points = [
      new THREE.Vector3(-2.2, 0.735, 2.55),
      new THREE.Vector3(-1.5, 0.74, 2.1),
      new THREE.Vector3(-0.2, 0.742, 1.55),
      new THREE.Vector3(1.0, 0.742, 0.9),
      new THREE.Vector3(2.5, 0.74, 0.35)
    ];
    const curve = new THREE.CatmullRomCurve3(points);
    const path = mesh(new THREE.TubeGeometry(curve, 42, 0.12, 8, false), standard(0xdac99b), false);
    this.scene.add(path);
    for (let i = 0; i < 14; i++) {
      const t = i / 14;
      const point = curve.getPoint(t);
      const pebble = mesh(new THREE.SphereGeometry(0.045, 7, 6), standard(0xb39c79), false);
      pebble.scale.set(1.3, 0.35, 0.9);
      pebble.position.set(point.x + Math.sin(i * 3) * 0.14, 0.78, point.z + Math.cos(i * 2) * 0.12);
      this.scene.add(pebble);
    }
  }

  private addTree(x: number, z: number, scale: number): void {
    const tree = new THREE.Group();
    tree.position.set(x, 0.72, z);
    tree.scale.setScalar(scale);
    const trunk = mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.82, 8), standard(0x8c6247));
    trunk.position.y = 0.4;
    tree.add(trunk);
    const leaves = [0x4f9b72, 0x68ad7d, 0x79b982];
    for (let i = 0; i < 3; i++) {
      const crown = mesh(new THREE.ConeGeometry(0.68 - i * 0.09, 1.05, 8), standard(leaves[i]));
      crown.position.y = 0.92 + i * 0.48;
      crown.rotation.y = i * 0.25;
      tree.add(crown);
    }
    const fruit = mesh(new THREE.SphereGeometry(0.11, 10, 8), standard(0xf2bd69));
    fruit.position.set(0.32, 1.45, 0.12);
    tree.add(fruit);
    this.scene.add(tree);
  }

  private addFlower(x: number, z: number, tall: boolean): void {
    const flower = new THREE.Group();
    flower.position.set(x, 0.735, z);
    const stem = mesh(new THREE.CylinderGeometry(0.018, 0.025, tall ? 0.38 : 0.25, 6), standard(0x4e9966), false);
    stem.position.y = tall ? 0.19 : 0.12;
    flower.add(stem);
    const center = mesh(new THREE.SphereGeometry(0.065, 9, 8), standard(0xffd86d), false);
    center.position.y = tall ? 0.4 : 0.27;
    flower.add(center);
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * 0.4;
      const petal = mesh(new THREE.SphereGeometry(0.075, 8, 7), standard(i % 2 ? 0xf8a8b8 : 0xf5c1dc), false);
      petal.scale.set(0.8, 0.75, 1);
      petal.position.set(Math.cos(angle) * 0.09, tall ? 0.4 : 0.27, Math.sin(angle) * 0.09);
      flower.add(petal);
    }
    this.scene.add(flower);
  }

  private addCastle(): void {
    const castle = new THREE.Group();
    castle.position.set(-3.05, 0.72, -1.55);
    const stone = standard(0xe6d7bd);
    const base = mesh(new THREE.BoxGeometry(1.45, 0.96, 1.1), stone);
    base.position.y = 0.48;
    castle.add(base);
    const roofMaterial = standard(0x87a9a0);
    const roof = mesh(new THREE.ConeGeometry(0.86, 0.78, 4), roofMaterial);
    roof.position.set(0, 1.35, 0);
    roof.rotation.y = Math.PI / 4;
    castle.add(roof);
    const towerPositions = [[-0.58, -0.4], [0.58, -0.4], [-0.58, 0.4], [0.58, 0.4]];
    for (const [x, z] of towerPositions) {
      const tower = mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.28, 8), stone);
      tower.position.set(x, 0.68, z);
      castle.add(tower);
      const cap = mesh(new THREE.ConeGeometry(0.27, 0.48, 8), standard(0xd78f7c));
      cap.position.set(x, 1.54, z);
      castle.add(cap);
    }
    const door = mesh(new THREE.BoxGeometry(0.28, 0.48, 0.035), standard(0x805c49));
    door.position.set(0, 0.24, 0.57);
    castle.add(door);
    this.scene.add(castle);
  }

  private addStage(): void {
    const stage = new THREE.Group();
    stage.position.set(2.85, 0.73, -2.35);
    const platform = mesh(new THREE.CylinderGeometry(0.9, 0.98, 0.22, 32), standard(0xd5a66f));
    platform.position.y = 0.11;
    stage.add(platform);
    const trim = mesh(new THREE.TorusGeometry(0.89, 0.045, 8, 40), standard(0xffe0a1), false);
    trim.rotation.x = -Math.PI / 2;
    trim.position.y = 0.23;
    stage.add(trim);
    for (let i = 0; i < 3; i++) {
      const note = mesh(new THREE.SphereGeometry(0.09, 10, 8), standard([0xf19aa9, 0x89b7e5, 0xf3ce71][i]));
      note.position.set((i - 1) * 0.36, 0.42 + (i % 2) * 0.08, 0);
      stage.add(note);
    }
    this.scene.add(stage);
  }

  private addCloud(x: number, y: number, z: number, scale: number): void {
    const cloud = new THREE.Group();
    cloud.position.set(x, y, z);
    cloud.scale.setScalar(scale);
    const cloudMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.86 });
    const parts = [[0, 0, 0, 0.7], [0.58, 0.1, 0, 0.55], [-0.55, 0.05, 0.04, 0.52], [0.1, 0.28, 0.02, 0.48]];
    for (const [px, py, pz, radius] of parts) {
      const puff = mesh(new THREE.SphereGeometry(radius, 12, 10), cloudMaterial, false);
      puff.position.set(px, py, pz);
      cloud.add(puff);
    }
    this.scene.add(cloud);
  }

  private createCreature(data: CreatureData): CreatureVisual {
    const root = new THREE.Group();
    root.position.set(data.x, 0.74, data.z);
    root.userData.creatureId = data.id;
    const bodyMaterial = standard(CREATURE_COLORS[data.kind], 0.55);
    const lightMaterial = standard(0xfff0d7, 0.58);
    const darkMaterial = standard(0x38495a, 0.45);
    const body = mesh(new THREE.SphereGeometry(0.43, 24, 18), bodyMaterial);
    body.scale.set(1.0, 1.1, 0.86);
    body.position.y = 0.48;
    root.add(body);

    const belly = mesh(new THREE.SphereGeometry(0.25, 18, 14), lightMaterial, false);
    belly.scale.set(1.08, 0.82, 0.42);
    belly.position.set(0, 0.38, 0.34);
    root.add(belly);

    for (const x of [-0.16, 0.16]) {
      const eye = mesh(new THREE.SphereGeometry(0.092, 12, 10), standard(0xffffff, 0.3), false);
      eye.position.set(x, 0.64, 0.345);
      root.add(eye);
      const pupil = mesh(new THREE.SphereGeometry(0.043, 10, 8), darkMaterial, false);
      pupil.position.set(x + 0.015, 0.635, 0.42);
      root.add(pupil);
      const shine = mesh(new THREE.SphereGeometry(0.018, 8, 7), standard(0xffffff, 0.2), false);
      shine.position.set(x + 0.027, 0.655, 0.453);
      root.add(shine);
    }

    const mouth = mesh(new THREE.SphereGeometry(0.045, 10, 8), standard(0x805c54), false);
    mouth.scale.set(1.35, 0.55, 0.5);
    mouth.position.set(0, 0.34, 0.455);
    root.add(mouth);

    for (const x of [-0.23, 0.23]) {
      const foot = mesh(new THREE.SphereGeometry(0.13, 12, 9), bodyMaterial);
      foot.scale.set(1.0, 0.65, 1.15);
      foot.position.set(x, 0.08, 0.04);
      root.add(foot);
    }

    const accessoryMaterial = standard(
      data.kind === 'bell' ? 0xffe58b :
      data.kind === 'hum' ? 0x4f9b78 :
      data.kind === 'pluck' ? 0x597fc1 :
      data.kind === 'drum' ? 0xb85e76 : 0x6d9d4e
    );
    if (data.kind === 'bell') {
      for (const x of [-0.22, 0.22]) {
        const stalk = mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.3, 7), accessoryMaterial);
        stalk.position.set(x, 0.99, 0);
        stalk.rotation.z = x * 0.75;
        root.add(stalk);
        const bell = mesh(new THREE.SphereGeometry(0.12, 12, 10), standard(0xffe58b));
        bell.position.set(x * 1.2, 1.14, 0);
        root.add(bell);
      }
    } else if (data.kind === 'hum' || data.kind === 'sprout') {
      for (const side of [-1, 1]) {
        const leaf = mesh(new THREE.SphereGeometry(0.22, 12, 10), accessoryMaterial);
        leaf.scale.set(0.48, 1.45, 0.38);
        leaf.position.set(side * 0.4, 0.95, 0);
        leaf.rotation.z = side * -0.55;
        root.add(leaf);
      }
      const topLeaf = mesh(new THREE.SphereGeometry(0.2, 12, 10), accessoryMaterial);
      topLeaf.scale.set(0.42, 1.2, 0.35);
      topLeaf.position.set(0, 1.12, -0.02);
      topLeaf.rotation.z = -0.35;
      root.add(topLeaf);
    } else if (data.kind === 'pluck') {
      for (const side of [-1, 1]) {
        const fin = mesh(new THREE.ConeGeometry(0.18, 0.5, 5), accessoryMaterial);
        fin.position.set(side * 0.39, 0.73, -0.02);
        fin.rotation.z = side * -0.85;
        root.add(fin);
      }
      const crest = mesh(new THREE.ConeGeometry(0.14, 0.42, 5), accessoryMaterial);
      crest.position.set(0, 1.0, -0.02);
      crest.rotation.z = 0.1;
      root.add(crest);
    } else {
      for (const side of [-1, 1]) {
        const drumSide = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 16), accessoryMaterial);
        drumSide.rotation.z = Math.PI / 2;
        drumSide.position.set(side * 0.48, 0.48, 0);
        root.add(drumSide);
      }
      const tuft = mesh(new THREE.SphereGeometry(0.12, 10, 8), accessoryMaterial);
      tuft.position.set(0, 1.02, 0);
      root.add(tuft);
    }

    const ring = mesh(new THREE.TorusGeometry(0.58, 0.035, 8, 44), standard(0xfff1a8), false);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.035;
    ring.visible = false;
    root.add(ring);

    root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData.creatureId = data.id;
      }
    });
    return { root, ring, phase: Math.random() * Math.PI * 2 };
  }

  private removeCreature(id: string): void {
    const existing = this.creatures.get(id);
    if (!existing) return;
    this.scene.remove(existing.root);
    this.creatures.delete(id);
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerStart = { x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (!this.pointerStart) return;
    const distance = Math.hypot(event.clientX - this.pointerStart.x, event.clientY - this.pointerStart.y);
    this.pointerStart = null;
    if (distance > 8) return;

    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const roots = Array.from(this.creatures.values()).map((visual) => visual.root);
    const intersections = this.raycaster.intersectObjects(roots, true);
    for (const hit of intersections) {
      const id = hit.object.userData.creatureId as string | undefined;
      if (id) {
        this.onSelect(id);
        return;
      }
    }
  };

  private resize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
  }

  private renderFrame = (): void => {
    const time = this.clock.getElapsedTime();
    for (const visual of this.creatures.values()) {
      visual.root.position.y = 0.74 + Math.sin(time * 2.1 + visual.phase) * 0.055;
      visual.root.rotation.y = Math.sin(time * 0.72 + visual.phase) * 0.13;
      visual.ring.rotation.z += 0.004;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.dispose();
    this.container.innerHTML = '';
  }
}

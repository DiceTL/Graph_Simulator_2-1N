import * as THREE from 'three';
import type { RoutedRoad } from '../core/routing/index.ts';
import { RENDERER_PALETTE } from './config.ts';

const ROAD_WIDTH = 1.16;
const CURB_WIDTH = 1.52;
const ASPHALT_COLOR = RENDERER_PALETTE.roadAsphalt;
const CURB_COLOR = RENDERER_PALETTE.roadCurb;
const MARKING_COLOR = RENDERER_PALETTE.roadMarking;

/** Build physical asphalt, stone curbs, and dashed centerlines for a routed 2D road. */
export function createRoadGroup(road: RoutedRoad): THREE.Group {
  const group = new THREE.Group();
  group.name = `edge_${road.edgeId}`;

  const curbMat = new THREE.MeshStandardMaterial({ color: CURB_COLOR, roughness: 0.85, metalness: 0.02 });
  const asphaltMat = new THREE.MeshStandardMaterial({ color: ASPHALT_COLOR, roughness: 0.9, metalness: 0.02 });
  const markingMat = new THREE.MeshBasicMaterial({ color: MARKING_COLOR });

  for (let i = 0; i < road.points.length - 1; i++) {
    const p0 = road.points[i];
    const p1 = road.points[i + 1];
    if (!p0 || !p1) continue;

    const dx = p1.x - p0.x;
    const dz = p1.y - p0.y;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;

    const angle = Math.atan2(dx, dz);
    const midX = (p0.x + p1.x) / 2;
    const midZ = (p0.y + p1.y) / 2;

    // Curb slab (slightly longer at joints so bends meet cleanly)
    const curb = new THREE.Mesh(new THREE.BoxGeometry(CURB_WIDTH, 0.08, len + CURB_WIDTH * 0.5), curbMat);
    curb.position.set(midX, 0.04, midZ);
    curb.rotation.y = angle;
    curb.receiveShadow = true;
    group.add(curb);

    // Asphalt top surface
    const asphalt = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH, 0.09, len + ROAD_WIDTH * 0.5), asphaltMat);
    asphalt.position.set(midX, 0.055, midZ);
    asphalt.rotation.y = angle;
    asphalt.receiveShadow = true;
    group.add(asphalt);

    // Dashed centerline markings
    const dashLen = 0.55;
    const dashStep = 1.15;
    const dashCount = Math.floor(len / dashStep);
    for (let d = 0; d < dashCount; d++) {
      const t = (d + 0.5) / dashCount;
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, dashLen), markingMat);
      dash.position.set(p0.x + dx * t, 0.11, p0.y + dz * t);
      dash.rotation.y = angle;
      group.add(dash);
    }
  }

  return group;
}

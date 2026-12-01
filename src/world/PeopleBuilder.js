import * as THREE from 'three';

/**
 * Adds understated, naturally proportioned human figures on footpaths and the front plaza
 * to give authentic human architectural scale without blocking the hero facade or gates.
 */
export class PeopleBuilder {
  constructor(coords, materials) {
    this.coords = coords;
    this.materials = materials;
  }

  build() {
    const group = new THREE.Group();
    group.name = 'NeighborhoodPeople';

    const eastEdgeZ = this.coords.toWorldZ(0);
    const roadCenterZ = eastEdgeZ + 6.4;
    const farFootZ = roadCenterZ + 5.3;

    const peopleSpecs = [
      // Two residents conversing gently along North footpath
      { x: 7.4, z: eastEdgeZ + 1.05, rotY: 2.35, shirt: 0xd8dfd8, pants: 0x2c3440, skin: 0x8d6346, height: 1.72, walking: false },
      { x: 8.1, z: eastEdgeZ + 0.95, rotY: -0.95, shirt: 0xb86f52, pants: 0x383430, skin: 0x7b5239, height: 1.63, walking: false },
      // Resident strolling along footpath to the North of entry steps (leaves plaque & gate unobstructed)
      { x: 6.1, z: eastEdgeZ + 1.15, rotY: -0.45, shirt: 0x45627b, pants: 0x242830, skin: 0x855c42, height: 1.74, walking: true },
      // Pedestrian strolling on across-street footpath
      { x: -7.5, z: farFootZ, rotY: Math.PI * 0.5, shirt: 0xd8c6a8, pants: 0x31363f, skin: 0x91674a, height: 1.66, walking: true },
      // Neighbor on South footpath
      { x: -12.8, z: eastEdgeZ + 1.12, rotY: -Math.PI * 0.45, shirt: 0x5d6e58, pants: 0x26292e, skin: 0x764f38, height: 1.70, walking: true }
    ];

    for (const p of peopleSpecs) {
      const figure = this._buildPerson(p);
      figure.position.set(p.x, 0.0, p.z);
      figure.rotation.y = p.rotY;
      group.add(figure);
    }

    return group;
  }

  _buildPerson({ shirt, pants, skin, height, walking }) {
    const person = new THREE.Group();
    const scale = height / 1.72;

    const shirtMat = new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.85 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: pants, roughness: 0.88 });
    const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.82 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x232220, roughness: 0.72 });

    const stride = walking ? 0.22 : 0.03;

    // Legs & Shoes
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.095, 0.86, 0);
      hip.rotation.x = side * stride;

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.052, 0.80, 10), pantsMat);
      leg.position.y = -0.40;
      leg.castShadow = true;
      hip.add(leg);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 0.21), shoeMat);
      shoe.position.set(0, -0.83, 0.04);
      shoe.castShadow = true;
      hip.add(shoe);

      person.add(hip);
    }

    // Torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.145, 0.54, 12), shirtMat);
    torso.scale.set(1.0, 1.0, 0.62);
    torso.position.y = 1.13;
    torso.castShadow = true;
    person.add(torso);

    // Arms
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.20, 1.36, 0);
      shoulder.rotation.x = -side * stride * 0.85;
      shoulder.rotation.z = side * 0.07;

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.34, 8), shirtMat);
      sleeve.position.y = -0.17;
      sleeve.castShadow = true;
      shoulder.add(sleeve);

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.24, 8), skinMat);
      forearm.position.y = -0.43;
      forearm.castShadow = true;
      shoulder.add(forearm);

      person.add(shoulder);
    }

    // Neck + Head + Hair
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 8), skinMat);
    neck.position.y = 1.43;
    person.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.102, 12, 10), skinMat);
    head.scale.set(0.92, 1.08, 0.96);
    head.position.y = 1.56;
    head.castShadow = true;
    person.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.106, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hair.position.set(0, 1.57, -0.012);
    hair.rotation.x = -0.22;
    person.add(hair);

    person.scale.setScalar(scale);
    return person;
  }
}

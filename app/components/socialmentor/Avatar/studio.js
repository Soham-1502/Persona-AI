import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The mentor's studio, built from simple shapes at real size (metres). The mentor stands at the
// middle, the visitor starts in front (+z) and the window is behind the mentor (-z).

export const ROOM = { half: 3.5, height: 3.2, corner: 0.8 };
const { half: HALF, height: HEIGHT, corner: CORNER } = ROOM;
const FLAT = HALF - CORNER;

// Every surface takes one of these colours: [night, morning]
const COLOURS = {
    wall: ["#3f3b3f", "#e6e1da"],
    wallSide: ["#59534f", "#d9d3ca"],
    skirting: ["#262325", "#c4bcb2"],
    wood: ["#6b4636", "#d2a679"],
    woodDark: ["#3f2a24", "#a87d58"],
    slatBack: ["#1d1b1d", "#c0b5a8"],
    frame: ["#171619", "#f7f5f2"],
    fabric: ["#6c6663", "#a59e97"],
    fabricSoft: ["#888078", "#bfb8b0"],
    cushion: ["#c4825f", "#dfa482"],
    rug: ["#4b4749", "#cdc6be"],
    rugRim: ["#6d6668", "#b0a89f"],
    pot: ["#cbc3b8", "#968b80"],
    leaf: ["#2f6b55", "#4c9a74"],
    metal: ["#27252a", "#6f6b6f"],
    paper: ["#cdc5b8", "#ffffff"],
    door: ["#6f6259", "#bcae9f"],
};
// Things that give their own light are not shaded
const GLOWS = {
    ceiling: ["#2c2a2c", "#dedad4"], // it faces down, where little light would reach
    towerFar: ["#252b45", "#bcc5d6"],
    towerNear: ["#141828", "#9da7bc"],
    litWindow: ["#ffd9a0", "#e9f1ff"],
    litViolet: ["#c4a6ff", "#cfd8ff"],
    art: ["#e39a72", "#e8a583"],
    artSoft: ["#6f86a0", "#93a9c0"],
};
const STRIP = ["#a978ff", "#c9b4f2"];
const SKY = [
    ["#0a0f1f", "#1c2a4a", "#5b5470"],
    ["#9cc3ff", "#d4e4f7", "#ffe8d6"],
];
const FOG = ["#2c292b", "#dcd7d0"];
const FLOOR = ["#8a7a5c", "#f1dfc4"];

const blank = () => document.createElement("canvas");

function canvasTexture(width, height, draw) {
    const canvas = blank();
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    draw(context);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { texture, context };
}

const mix = (pair, t) => `#${new THREE.Color(pair[0]).lerp(new THREE.Color(pair[1]), t).getHexString()}`;

/** A row of colour squares. Changing the theme only repaints this small picture. */
function palette(colours) {
    const names = Object.keys(colours);
    const made = canvasTexture(names.length * 4, 4, () => {});
    made.texture.magFilter = made.texture.minFilter = THREE.NearestFilter;
    made.texture.generateMipmaps = false;
    return {
        texture: made.texture,
        u: (name) => (names.indexOf(name) + 0.5) / names.length,
        paint(t) {
            names.forEach((name, i) => {
                made.context.fillStyle = mix(colours[name], t);
                made.context.fillRect(i * 4, 0, 4, 4);
            });
            made.texture.needsUpdate = true;
        },
    };
}

/** Gives every point of a shape the same place in the palette. */
function tinted(geometry, u) {
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u, 0.5);
    return geometry;
}

const place = (geometry, x = 0, y = 0, z = 0, turnY = 0, turnX = 0, turnZ = 0) => {
    const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(turnX, turnY, turnZ, "YXZ")),
        new THREE.Vector3(1, 1, 1),
    );
    return geometry.applyMatrix4(matrix);
};

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const soft = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, r);
const rod = (radius, length, sides = 8) => new THREE.CylinderGeometry(radius, radius, length, sides);
const plane = (w, h) => new THREE.PlaneGeometry(w, h);

function roundedSquare(half, radius) {
    const shape = new THREE.Shape();
    const f = half - radius;
    shape.absarc(f, f, radius, 0, Math.PI / 2);
    shape.absarc(-f, f, radius, Math.PI / 2, Math.PI);
    shape.absarc(-f, -f, radius, Math.PI, Math.PI * 1.5);
    shape.absarc(f, -f, radius, Math.PI * 1.5, Math.PI * 2);
    return new THREE.ShapeGeometry(shape, 8);
}

/** The rounded corner between two walls, visible from inside the room only. */
function cornerWall(x, z, from, height) {
    const geometry = new THREE.CylinderGeometry(CORNER, CORNER, height, 10, 1, true, from, Math.PI / 2);
    const index = geometry.index.array;
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    const normals = geometry.attributes.normal.array;
    for (let i = 0; i < normals.length; i++) normals[i] *= -1;
    return place(geometry, x, height / 2, z);
}

// Gives the same "random" numbers every time, so the city looks the same on every visit
function seeded(seed) {
    return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

export function createStudio() {
    const group = new THREE.Group();
    const made = []; // everything that has to be freed
    const keep = (thing) => (made.push(thing), thing);

    const solids = palette(COLOURS);
    const lights = palette(GLOWS);
    const solid = keep(new THREE.MeshLambertMaterial({ map: keep(solids.texture) }));
    const glow = keep(new THREE.MeshBasicMaterial({ map: keep(lights.texture), toneMapped: false }));
    const strip = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));

    const radial = keep(
        canvasTexture(64, 64, (c) => {
            const fade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
            fade.addColorStop(0, "rgba(255,255,255,1)");
            fade.addColorStop(0.55, "rgba(255,255,255,0.45)");
            fade.addColorStop(1, "rgba(255,255,255,0)");
            c.fillStyle = fade;
            c.fillRect(0, 0, 64, 64);
        }).texture,
    );
    const halo = keep(new THREE.MeshBasicMaterial({ map: radial, color: "#8a5cf6", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const shade = keep(new THREE.MeshBasicMaterial({ map: radial, color: "#05030c", transparent: true, depthWrite: false }));

    const add = (parent, geometry, material) => {
        const mesh = new THREE.Mesh(keep(geometry), material);
        parent.add(mesh);
        return mesh;
    };
    /** One mesh for all the shapes of a part, each in its palette colour. */
    const part = (parent, shapes, material = solid, colours = solids) => {
        const geometries = shapes.map(([colour, geometry]) => {
            const flat = geometry.index ? geometry.toNonIndexed() : geometry;
            if (flat !== geometry) geometry.dispose();
            return colour ? tinted(flat, colours.u(colour)) : flat;
        });
        const mesh = add(parent, mergeGeometries(geometries), material);
        geometries.forEach((g) => g.dispose());
        return mesh;
    };
    const glowing = (parent, shapes) => part(parent, shapes, glow, lights);
    /** The same shape at many places, as shapes for part(), so that they add no draw calls. */
    const repeated = (geometry, colour, spots) => {
        const dummy = new THREE.Object3D();
        const shapes = spots.map(([x, y, z, sx = 1, sy = 1, sz = 1, turnY = 0, turnZ = 0]) => {
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, turnY, turnZ);
            dummy.scale.set(sx, sy, sz);
            dummy.updateMatrix();
            return [colour, geometry.clone().applyMatrix4(dummy.matrix)];
        });
        geometry.dispose();
        return shapes;
    };
    const section = () => {
        const object = new THREE.Group();
        group.add(object);
        return object;
    };

    /* Floor, rug and ceiling */
    const wood = keep(
        canvasTexture(512, 512, (c) => {
            const next = seeded(7);
            const boards = 14;
            const w = 512 / boards;
            for (let i = 0; i < boards; i++) {
                for (let y = -next() * 300; y < 512; ) {
                    const length = 140 + next() * 220;
                    const light = 34 + next() * 14;
                    c.fillStyle = `hsl(30 32% ${light}%)`;
                    c.fillRect(i * w, y, w, length);
                    c.fillStyle = "rgba(0,0,0,0.45)";
                    c.fillRect(i * w, y, w, 1.5);
                    y += length;
                }
                c.fillStyle = "rgba(0,0,0,0.35)";
                c.fillRect(i * w, 0, 1.2, 512);
            }
        }).texture,
    );
    wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
    wood.repeat.set(1 / 2.6, 1 / 2.6); // the shape's own measures are in metres
    wood.anisotropy = 4;
    const boards = keep(new THREE.MeshStandardMaterial({ map: wood, roughness: 0.56, metalness: 0 }));
    const floor = add(group, roundedSquare(HALF, CORNER).rotateX(-Math.PI / 2), boards);
    floor.receiveShadow = true;

    const rug = part(group, [
        ["rug", place(new THREE.CircleGeometry(1.25, 48).rotateX(-Math.PI / 2), 0, 0.006, 0)],
        ["rugRim", place(new THREE.RingGeometry(1.08, 1.14, 48).rotateX(-Math.PI / 2), 0, 0.008, 0)],
    ]);
    rug.receiveShadow = true;
    const spot = add(group, plane(0.85, 0.6).rotateX(-Math.PI / 2), shade);
    spot.position.set(0, 0.012, 0.02);

    glowing(group, [["ceiling", place(roundedSquare(HALF, CORNER), 0, HEIGHT, 0, 0, Math.PI / 2)]]);

    /* The four walls and their rounded corners. One-sided, so they are never in the way. */
    const span = FLAT * 2;
    const skirt = (x, z, turn, width = span) => ["skirting", place(plane(width, 0.12), x, 0.06, z, turn)];
    const win = { left: -1.2, right: 0.62, bottom: 0.22, top: 2.88 };
    const piece = (x1, x2, y1, y2) => ["wall", place(plane(x2 - x1, y2 - y1), (x1 + x2) / 2, (y1 + y2) / 2, -HALF)];
    part(group, [
        piece(-FLAT, win.left, 0, HEIGHT),
        piece(win.right, FLAT, 0, HEIGHT),
        piece(win.left, win.right, win.top, HEIGHT),
        piece(win.left, win.right, 0, win.bottom),
        ["wallSide", place(plane(span, HEIGHT), -HALF, HEIGHT / 2, 0, Math.PI / 2)],
        ["wallSide", place(plane(span, HEIGHT), HALF, HEIGHT / 2, 0, -Math.PI / 2)],
        ["wallSide", place(plane(span, HEIGHT), 0, HEIGHT / 2, HALF, Math.PI)],
        ["wallSide", cornerWall(-FLAT, -FLAT, Math.PI, HEIGHT)],
        ["wallSide", cornerWall(FLAT, -FLAT, Math.PI / 2, HEIGHT)],
        ["wallSide", cornerWall(FLAT, FLAT, 0, HEIGHT)],
        ["wallSide", cornerWall(-FLAT, FLAT, -Math.PI / 2, HEIGHT)],
    ]);

    /* Behind the mentor: the window, the slats and the light strips */
    const back = section();
    const z = -HALF;
    const wide = win.right - win.left;
    const high = win.top - win.bottom;
    const middle = (win.left + win.right) / 2;
    const bar = (w, h, x, y, d = 0.08) => ["frame", place(box(w, h, d), x, y, z + 0.01)];
    const slatAreas = [
        [win.right + 0.16, 2.3],
        [-2.55, win.left - 0.14],
    ];
    const slats = slatAreas.flatMap(([a, b]) => {
        const count = Math.floor((b - a) / 0.11);
        return Array.from({ length: count }, (_, i) => [a + 0.055 + i * ((b - a) / count), HEIGHT / 2, z + 0.035]);
    });
    part(back, [
        ...repeated(box(0.05, HEIGHT, 0.045), "wood", slats),
        bar(wide + 0.1, 0.07, middle, win.top),
        bar(wide + 0.1, 0.07, middle, win.bottom, 0.16),
        bar(0.07, high, win.left, (win.bottom + win.top) / 2),
        bar(0.07, high, win.right, (win.bottom + win.top) / 2),
        bar(0.035, high, win.left + wide / 3, (win.bottom + win.top) / 2, 0.04),
        bar(0.035, high, win.left + (wide * 2) / 3, (win.bottom + win.top) / 2, 0.04),
        bar(wide, 0.035, middle, 2.25, 0.04),
        ...slatAreas.map(([a, b]) => ["slatBack", place(plane(b - a, HEIGHT - 0.12), (a + b) / 2, HEIGHT / 2 + 0.06, z + 0.008)]),
        skirt((-FLAT + win.left) / 2, z + 0.055, 0, win.left + FLAT),
        skirt((FLAT + win.right) / 2, z + 0.055, 0, FLAT - win.right),
    ]);
    const strips = [win.right + 0.11, win.left - 0.1, 2.34];

    // Pip's speech bubble as a glowing sign
    const bubble = new THREE.Shape();
    bubble.moveTo(0, 0.19);
    bubble.bezierCurveTo(0.17, 0.19, 0.23, 0.11, 0.23, 0.02);
    bubble.bezierCurveTo(0.23, -0.09, 0.16, -0.16, 0.01, -0.16);
    bubble.lineTo(-0.03, -0.16);
    bubble.bezierCurveTo(-0.05, -0.2, -0.1, -0.23, -0.15, -0.235);
    bubble.bezierCurveTo(-0.13, -0.21, -0.12, -0.18, -0.125, -0.145);
    bubble.bezierCurveTo(-0.2, -0.11, -0.23, -0.05, -0.23, 0.02);
    bubble.bezierCurveTo(-0.23, 0.12, -0.16, 0.19, 0, 0.19);
    const signAt = [win.right + 0.36, 1.98, z + 0.08];
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bubble.getPoints(12).map((p) => new THREE.Vector3(p.x, p.y, 0)), true), 80, 0.012, 6, true);
    part(back, [
        ...strips.map((x) => [null, place(box(0.028, HEIGHT - 0.4, 0.03), x, HEIGHT / 2 + 0.05, z + 0.05)]),
        [null, place(tube, ...signAt)],
        ...[-0.08, 0, 0.08].map((x) => [null, place(new THREE.SphereGeometry(0.022, 8, 6), signAt[0] + x, signAt[1] + 0.02, signAt[2])]),
    ], strip);
    part(back, [
        ...strips.map((x) => [null, place(plane(0.55, HEIGHT), x, HEIGHT / 2, z + 0.075)]),
        [null, place(plane(0.95, 0.85), signAt[0], signAt[1], signAt[2] - 0.004)],
    ], halo);

    /* The city outside, at two depths */
    const city = section();
    const sky = canvasTexture(4, 128, () => {});
    keep(sky.texture);
    const skyMesh = add(city, plane(3.4, 3.8), keep(new THREE.MeshBasicMaterial({ map: sky.texture, toneMapped: false, fog: false })));
    skyMesh.position.set(middle, 1.7, z - 1.25);
    const next = seeded(42);
    const towers = { towerFar: [], towerNear: [] };
    const lit = { litWindow: [], litViolet: [] };
    for (const [colour, depth, lowest, rise, step] of [["towerFar", -0.95, 1.15, 1.25, 0.24], ["towerNear", -0.5, 0.55, 0.95, 0.34]]) {
        for (let x = win.left - 0.45; x < win.right + 0.45; x += step) {
            const width = step * (0.7 + next() * 0.25);
            const height = lowest + next() * rise;
            towers[colour].push([x, height / 2, z + depth, width, height, 0.1]);
            for (let y = 0.3; y < height - 0.08; y += 0.11) {
                for (let across = -width / 2 + 0.045; across < width / 2 - 0.02; across += 0.065) {
                    if (next() < 0.22) lit[next() < 0.75 ? "litWindow" : "litViolet"].push([x + across, y, z + depth + 0.056]);
                }
            }
        }
    }
    glowing(city, [
        ...Object.entries(towers).flatMap(([colour, spots]) => repeated(box(1, 1, 1), colour, spots)),
        ...Object.entries(lit).flatMap(([colour, spots]) => repeated(plane(0.028, 0.045), colour, spots)),
    ]);

    /* Left wall: a shelf with books and a picture */
    const left = section();
    const lx = -HALF;
    const shelves = [0.75, 1.3, 1.85];
    part(left, [
        ...shelves.map((y) => ["wood", place(box(0.26, 0.035, 1.7), lx + 0.14, y, -0.9)]),
        ...[-1.77, -0.03].map((at) => ["woodDark", place(box(0.26, 1.5, 0.035), lx + 0.14, 1.25, at)]),
        ["frame", place(box(0.04, 0.9, 0.72), lx + 0.03, 1.72, 1.1)],
        skirt(lx + 0.004, 0, Math.PI / 2),
    ]);
    glowing(left, [
        ["artSoft", place(plane(0.62, 0.8), lx + 0.052, 1.72, 1.1, Math.PI / 2)],
        ["art", place(new THREE.CircleGeometry(0.17, 24), lx + 0.055, 1.82, 1.02, Math.PI / 2)],
    ]);
    const bookColours = ["#8d6ad6", "#c4825f", "#e0b866", "#5f9a92", "#d8d0c4", "#4f6079"];
    const books = [];
    for (const y of shelves) {
        for (let at = -1.7; at < -0.12; ) {
            const thick = 0.035 + next() * 0.035;
            const tall = 0.22 + next() * 0.14;
            if (next() > 0.14) books.push([lx + 0.13, y + 0.018 + tall / 2, at + thick / 2, 0.17, tall, thick * 0.92, bookColours[Math.floor(next() * bookColours.length)]]);
            at += thick;
        }
    }
    const shelved = keep(new THREE.InstancedMesh(keep(box(1, 1, 1)), keep(new THREE.MeshLambertMaterial()), books.length));
    const book = new THREE.Object3D();
    books.forEach(([x, y, at, width, height, depth, colour], i) => {
        book.position.set(x, y, at);
        book.scale.set(width, height, depth);
        book.updateMatrix();
        shelved.setMatrixAt(i, book.matrix);
        shelved.setColorAt(i, new THREE.Color(colour));
    });
    left.add(shelved);

    /* Right wall: slats and a light strip */
    const right = section();
    const rx = HALF;
    part(right, [
        ["slatBack", place(plane(2.2, HEIGHT - 0.12), rx - 0.006, HEIGHT / 2 + 0.06, -0.6, -Math.PI / 2)],
        skirt(rx - 0.004, 1.6, -Math.PI / 2, 2),
        ...repeated(box(0.045, HEIGHT, 0.05), "wood", Array.from({ length: 19 }, (_, i) => [rx - 0.03, HEIGHT / 2, -1.64 + i * 0.116])),
    ]);
    part(right, [-1.78, 0.56].map((at) => [null, place(box(0.03, HEIGHT - 0.4, 0.028), rx - 0.04, HEIGHT / 2 + 0.05, at)]), strip);
    part(right, [-1.78, 0.56].map((at) => [null, place(plane(0.5, HEIGHT), rx - 0.06, HEIGHT / 2, at, -Math.PI / 2)]), halo);

    /* Behind the visitor: a door and two pictures */
    const front = section();
    const fz = HALF;
    part(front, [
        ["door", place(box(0.95, 2.2, 0.05), -1.4, 1.1, fz - 0.025)],
        ["metal", place(rod(0.022, 0.12), -1.05, 1.05, fz - 0.08, 0, 0, Math.PI / 2)],
        ["frame", place(box(0.66, 0.84, 0.04), 0.55, 1.65, fz - 0.02)],
        ["frame", place(box(0.5, 0.5, 0.04), 1.4, 1.5, fz - 0.02)],
        ["wood", place(box(1.6, 0.05, 0.32), 0.9, 0.62, fz - 0.17)],
        skirt(0, fz - 0.004, Math.PI),
    ]);
    part(front, [-2.45, 2.45].map((at) => [null, place(box(0.028, HEIGHT - 0.4, 0.03), at, HEIGHT / 2 + 0.05, fz - 0.03)]), strip);
    part(front, [-2.45, 2.45].map((at) => [null, place(plane(0.55, HEIGHT), at, HEIGHT / 2, fz - 0.05, Math.PI)]), halo);
    glowing(front, [
        ["artSoft", place(plane(0.56, 0.74), 0.55, 1.65, fz - 0.042, Math.PI)],
        ["art", place(plane(0.4, 0.4), 1.4, 1.5, fz - 0.042, Math.PI)],
    ]);

    /* Furniture, hidden when it would stand between the camera and the mentor */
    const furniture = [];
    const piecesAt = (x, atZ, radius) => {
        const object = section();
        object.position.set(x, 0, atZ);
        furniture.push({ object, x, z: atZ, radius });
        return object;
    };
    const armchair = (x, atZ) => {
        const chair = piecesAt(x, atZ, 0.55);
        chair.rotation.y = Math.atan2(-x, -atZ); // faces the mentor
        part(chair, [
            ["fabric", place(soft(0.78, 0.26, 0.72, 0.09), 0, 0.3, 0)],
            ["fabricSoft", place(soft(0.6, 0.12, 0.58, 0.05), 0, 0.47, 0.05)],
            ["fabric", place(soft(0.78, 0.66, 0.2, 0.09), 0, 0.68, -0.31, 0, -0.14)],
            ["fabric", place(soft(0.17, 0.36, 0.72, 0.07), -0.39, 0.46, 0)],
            ["fabric", place(soft(0.17, 0.36, 0.72, 0.07), 0.39, 0.46, 0)],
            ["cushion", place(soft(0.36, 0.3, 0.12, 0.055), 0.08, 0.66, -0.16, 0.2, -0.22)],
            ...[-0.3, 0.3].flatMap((lx2) => [-0.27, 0.27].map((lz) => ["woodDark", place(rod(0.025, 0.18), lx2, 0.09, lz)])),
        ]);
    };
    armchair(-1.35, -2.35);
    armchair(1.6, -1.75);

    const table = piecesAt(0.98, -2.5, 0.45);
    part(table, [
        ["wood", place(rod(0.32, 0.04, 28), 0, 0.46, 0)],
        ["metal", place(rod(0.03, 0.44), 0, 0.23, 0)],
        ["metal", place(rod(0.18, 0.025, 20), 0, 0.013, 0)],
        ["paper", place(box(0.2, 0.035, 0.15), -0.09, 0.5, 0.06, 0.4)],
        // The microphone on its arm
        ["metal", place(rod(0.012, 0.46), 0.14, 0.7, -0.05, 0, 0, -0.18)],
        ["metal", place(rod(0.012, 0.34), 0.04, 0.99, -0.05, 0, 0, 1.15)],
        ["metal", place(new THREE.CapsuleGeometry(0.045, 0.09, 4, 10), -0.14, 1.04, -0.05, 0, 0, 1.3)],
    ]);

    const leaf = () => {
        const shape = new THREE.SphereGeometry(1, 7, 5);
        shape.scale(0.05, 0.16, 0.018);
        return shape.translate(0, 0.14, 0);
    };
    const plant = (x, atZ, size) => {
        const object = piecesAt(x, atZ, 0.3 * size);
        object.scale.setScalar(size);
        const leaves = Array.from({ length: 34 }, (_, i) => {
            const turn = i * 2.4;
            const up = 0.45 + (i / 34) * 0.55;
            const lean = 1.15 - (i / 34) * 0.95;
            const scale = 0.8 + next() * 0.6;
            return [Math.sin(turn) * 0.03, up, Math.cos(turn) * 0.03, scale, scale, scale, turn, lean];
        });
        part(object, [
            ["pot", place(new THREE.CylinderGeometry(0.19, 0.14, 0.36, 18), 0, 0.18, 0)],
            ["leaf", place(rod(0.014, 0.6), 0, 0.6, 0)],
            ...repeated(leaf(), "leaf", leaves),
        ]);
    };
    plant(-0.78, -3.08, 1.1);
    plant(-2.55, 1.9, 1.35);

    const lamp = piecesAt(0.78, -3.14, 0.25);
    part(lamp, [
        ["metal", place(rod(0.16, 0.03, 20), 0, 0.015, 0)],
        ["metal", place(rod(0.012, 1.3), 0, 0.66, 0)],
    ]);
    // Brightest where one looks at it, darker round the sides, so that it looks round
    const cloth = canvasTexture(128, 32, (c) => {
        for (let x = 0; x < 128; x++) {
            const facing = 0.5 + 0.5 * Math.cos((x / 128) * Math.PI * 2);
            c.fillStyle = `hsl(32 100% ${62 + facing * 24}%)`;
            c.fillRect(x, 0, 1, 32);
        }
        c.fillStyle = "rgba(120,70,40,0.45)";
        c.fillRect(0, 0, 128, 2);
        c.fillRect(0, 30, 128, 2);
    }).texture;
    const shadeCloth = keep(new THREE.MeshBasicMaterial({ map: keep(cloth), toneMapped: false }));
    add(lamp, new THREE.CylinderGeometry(0.1, 0.17, 0.24, 24, 1, true), shadeCloth).position.y = 1.4;
    const lampLight = keep(halo.clone());
    lampLight.color.set("#ffb56b");
    add(lamp, plane(0.9, 0.9), lampLight).position.set(0, 1.4, 0.02);

    /* Behaviour */
    const fog = new THREE.Fog(FOG[0], 7.5, 19);
    const background = new THREE.Color(FOG[0]);
    let light = -1; // 0 night, 1 morning
    let boost = 1;

    function paint() {
        solids.paint(light);
        lights.paint(light);
        const [top, centre, bottom] = SKY[0].map((colour, i) => mix([colour, SKY[1][i]], light));
        const fade = sky.context.createLinearGradient(0, 0, 0, 128);
        fade.addColorStop(0, top);
        fade.addColorStop(0.6, centre);
        fade.addColorStop(1, bottom);
        sky.context.fillStyle = fade;
        sky.context.fillRect(0, 0, 4, 128);
        sky.texture.needsUpdate = true;
        fog.color.set(mix(FOG, light));
        background.copy(fog.color);
        boards.color.set(mix(FLOOR, light));
        halo.opacity = 0.32 * (1 - light) + 0.03;
        lampLight.opacity = 0.55 * (1 - light) + 0.03;
        shade.opacity = 0.55 - 0.25 * light;
    }

    return {
        group,
        fog,
        background,
        get light() {
            return light;
        },
        /** Moves towards the wanted theme and strip brightness. Does nothing once there. */
        update(delta, wantedLight, talking) {
            const towards = (from, to, speed) => (Math.abs(to - from) <= delta * speed ? to : from + Math.sign(to - from) * delta * speed);
            const nextLight = light < 0 ? wantedLight : towards(light, wantedLight, 1.8);
            const nextBoost = towards(boost, talking ? 1.45 : 1, 1.6);
            if (nextLight === light && nextBoost === boost) return;
            if (nextLight !== light) {
                light = nextLight;
                paint();
            }
            boost = nextBoost;
            strip.color.set(mix(STRIP, light)).multiplyScalar(boost);
        },
        /** Hides what would be in the way of this camera. Called when the camera moves. */
        arrange(camera) {
            const { x, z: cz } = camera.position;
            back.visible = cz > -HALF + 0.1;
            city.visible = back.visible && Math.abs(x) < HALF;
            front.visible = cz < HALF - 0.1;
            left.visible = x > -HALF + 0.3;
            right.visible = x < HALF - 0.1;
            const far = Math.hypot(x, cz) || 1;
            const ux = x / far;
            const uz = cz / far;
            for (const item of furniture) {
                const along = item.x * ux + item.z * uz;
                const across = Math.abs(item.x * uz - item.z * ux);
                const between = along > 0.2 && along < far + item.radius + 0.3 && across < item.radius + 0.5;
                const atCamera = Math.hypot(item.x - x, item.z - cz) < item.radius + 0.7;
                item.object.visible = !between && !atCamera;
            }
        },
        dispose() {
            made.forEach((thing) => thing.dispose());
        },
    };
}

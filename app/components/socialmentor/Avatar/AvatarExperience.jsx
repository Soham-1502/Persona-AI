"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Html, OrbitControls, useGLTF } from "@react-three/drei";
import { Suspense, Component, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import * as THREE from "three";

import { AVATARS, AvatarRig } from "./avatarRig";

const LIGHT_MAP = "/avatars/room-light.hdr";

// The models don't use Draco, so its decoder is never requested
const loadModel = (type) => useGLTF.preload(AVATARS[type].url, false);

/* =========================
AVATAR
========================= */

// The creases of the shirt are too deep at full strength
const NORMAL_STRENGTH = { Business_Shirt: 0.55, Slacks: 0.7 };

// Shadows, sharper textures at an angle, and softer hair edges
function prepareModel(scene, sharpness) {
    scene.traverse((mesh) => {
        if (!mesh.isMesh) return;
        // The bones move the points away from where three.js expects them
        mesh.frustumCulled = false;
        const { material } = mesh;
        mesh.castShadow = !material.transparent;
        // Thin strands of hair would shade each other in spots
        mesh.receiveShadow = material.alphaTest === 0;
        for (const map of [material.map, material.normalMap, material.roughnessMap]) {
            if (map && map.anisotropy !== sharpness) {
                map.anisotropy = sharpness;
                map.needsUpdate = true;
            }
        }
        if (material.normalMap) material.normalScale.setScalar(NORMAL_STRENGTH[material.name] ?? 1);
        if (material.alphaTest > 0) material.alphaToCoverage = true;
        if (material.transparent) material.depthWrite = false;
    });
}

const fits = new WeakMap();

/** Real size in metres, standing on the floor. Measured only once per model: when a model comes back after
 *  switching, it still has its last position and size, and measuring that would make it grow every time. */
function fit(scene, height) {
    if (!fits.has(scene)) {
        scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(scene, true);
        const scale = height / (box.max.y - box.min.y);
        fits.set(scene, { scale, floor: -box.min.y * scale });
    }
    return fits.get(scene);
}

function Avatar({ type, state }) {
    const config = AVATARS[type];
    const { scene, animations } = useGLTF(config.url, false);
    const gl = useThree((three) => three.gl);
    const rig = useRef(null);
    const latest = useRef(state);

    const { scale, floor } = fit(scene, config.height);

    useEffect(() => {
        prepareModel(scene, Math.min(8, gl.capabilities.getMaxAnisotropy()));
    }, [scene, gl]);

    useEffect(() => {
        const created = new AvatarRig(scene, animations, config);
        created.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        created.setState(latest.current);
        rig.current = created;
        const hello = setTimeout(() => created.greet(), 700);
        return () => {
            clearTimeout(hello);
            rig.current = null;
            created.dispose();
        };
    }, [scene, animations, config]);

    useEffect(() => {
        latest.current = state;
        rig.current?.setState(state);
    }, [state]);

    useFrame(({ camera }, delta) => rig.current?.update(delta, camera));

    return (
        <group position={[config.side, floor, 0]} scale={scale}>
            <primitive object={scene} />
        </group>
    );
}

/* =========================
CAMERA, LIGHT AND FLOOR
========================= */

const VIEW_ANGLE = 24; // a long lens keeps the face in proportion
const HEAD_ROOM = 0.2;
const CLOSEST = 1.8; // metres between the camera and the avatar

/** Shows the avatar as large as the panel allows: head to knees when it is tall, head and chest when it is wide. */
function Framing({ height, width, view }) {
    const camera = useThree((three) => three.camera);
    const get = useThree((three) => three.get);
    const ready = useThree((three) => three.controls !== null);
    const size = useThree((three) => three.size);
    const invalidate = useThree((three) => three.invalidate);
    const start = useRef(null); // the view from which the visitor began

    useEffect(() => {
        if (!size.width || !size.height) return;
        const visible = THREE.MathUtils.clamp(width / (size.width / size.height), 0.95, 1.95);
        const middle = height + HEAD_ROOM * Math.min(1, visible / 1.4) - visible / 2;
        const distance = visible / 2 / Math.tan(THREE.MathUtils.degToRad(VIEW_ANGLE / 2));
        const target = new THREE.Vector3(0, middle, 0);
        const { controls } = get();
        if (controls) {
            // Use up any turning that is still running out, so it isn't added afterwards
            controls.enableDamping = false;
            controls.update();
        }
        // Always start from the front: on switching, on a new panel size and with the reset button
        camera.position.set(0, middle + distance * 0.02, distance);
        camera.lookAt(target);
        if (controls) {
            controls.target.copy(target);
            controls.update();
            controls.enableDamping = true;
        }
        start.current = { middle, distance };
        invalidate();
    }, [camera, get, ready, size.width, size.height, height, width, view, invalidate]);

    // Coming closer leads to the face, not to the belt
    useFrame((three) => {
        const { controls } = three;
        if (!controls || !start.current) return;
        const { middle, distance } = start.current;
        const face = height - 0.2;
        const close = THREE.MathUtils.clamp((distance - controls.getDistance()) / (distance - CLOSEST), 0, 1);
        const move = middle + Math.max(0, face - middle) * close - controls.target.y;
        if (Math.abs(move) < 1e-4) return;
        controls.target.y += move;
        three.camera.position.y += move;
    });

    return null;
}

function Lights() {
    const target = useMemo(() => {
        const object = new THREE.Object3D();
        object.position.set(0, 1, 0);
        return object;
    }, []);

    return (
        <>
            <primitive object={target} />
            {/* Window light from the left, the only one with a shadow */}
            <directionalLight
                target={target}
                position={[-1.3, 4.2, 2.9]}
                intensity={1.7}
                color="#fff4e6"
                castShadow
                shadow-mapSize={[1024, 1024]}
                shadow-radius={6}
                shadow-bias={-0.0004}
                shadow-normalBias={0.02}
            >
                <orthographicCamera attach="shadow-camera" args={[-1.1, 1.1, 1.2, -1.2, 1, 8]} />
            </directionalLight>
            {/* Soft light on the shadow side */}
            <directionalLight position={[3, 1.6, 2.4]} intensity={0.8} color="#eef0ff" />
            {/* Light from behind, so hair and shoulders stand out from the room */}
            <directionalLight position={[1.6, 3, -3]} intensity={1.5} color="#ffffff" />
            {/* Its own Suspense: without it, loading this file takes the whole Canvas away */}
            <Suspense fallback={null}>
                <Environment files={LIGHT_MAP} environmentIntensity={0.85} />
            </Suspense>
        </>
    );
}

function Floor() {
    return (
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[6, 6]} />
            <shadowMaterial transparent opacity={0.2} />
        </mesh>
    );
}

/** Asks for a new picture 60 times a second while talking and 30 times otherwise, to save battery. */
function Pace({ state, paused }) {
    const invalidate = useThree((three) => three.invalidate);

    useEffect(() => {
        if (paused) return;
        const gap = state === "talking" ? 0 : 1000 / 30 - 4;
        let last = 0;
        let frame = requestAnimationFrame(function tick(time) {
            frame = requestAnimationFrame(tick);
            if (time - last < gap) return;
            last = time;
            invalidate();
        });
        return () => cancelAnimationFrame(frame);
    }, [state, paused, invalidate]);

    return null;
}

/* =========================
ERROR BOUNDARY
========================= */

class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error) {
        console.error("The 3D mentor stopped:", error);
    }

    render() {
        if (!this.state.hasError) return this.props.children;
        return (
            <div className="relative flex h-full w-full items-center justify-center p-6">
                <p className="max-w-xs rounded-xl bg-white/90 p-4 text-center text-sm text-slate-700 shadow-sm dark:bg-slate-900/90 dark:text-slate-200">
                    The 3D mentor can&apos;t be shown on this device. The chat still works.
                </p>
            </div>
        );
    }
}

/* =========================
MAIN EXPERIENCE
========================= */

/** `state` is "idle", "listening", "thinking" or "talking". `paused` stops drawing while the panel is covered. */
export function AvatarExperience({ state = "idle", avatarType = "male", paused = false }) {
    const type = AVATARS[avatarType] ? avatarType : "male";
    const [view, setView] = useState(0); // goes up by one to put the camera back

    // Get the other mentor ready once this one is shown, so switching is quick
    useEffect(() => {
        const timer = setTimeout(() => loadModel(type === "male" ? "female" : "male"), 6000);
        return () => clearTimeout(timer);
    }, [type]);

    return (
        <div
            className="w-full h-full relative group overflow-hidden"
            style={{
                backgroundImage: 'url("/avatars/room.webp")',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
            }}
        >
            <ErrorBoundary>
                <Canvas
                    shadows="percentage"
                    dpr={[1.5, 2]}
                    frameloop="demand"
                    camera={{ position: [0, 1.2, 4], fov: VIEW_ANGLE, near: 0.5, far: 15 }}
                    gl={{ antialias: true, alpha: true, toneMapping: THREE.NeutralToneMapping, toneMappingExposure: 1 }}
                    className="w-full h-full"
                >
                    <Lights />
                    <Floor />
                    <Framing height={AVATARS[type].height} width={AVATARS[type].width} view={view} />
                    <Pace state={state} paused={paused} />

                    <Suspense fallback={
                        <Html center position={[0, 1.2, 0]}>
                            <div className="flex w-40 flex-col items-center gap-3">
                                <Loader2 className="w-8 h-8 text-primary animate-spin" />
                                <span className="text-xs font-medium text-slate-600">Loading your mentor…</span>
                            </div>
                        </Html>
                    }>
                        <Avatar key={type} type={type} state={state} />
                    </Suspense>

                    <OrbitControls
                        makeDefault
                        enablePan={false}
                        // From a portrait to the whole body
                        minDistance={CLOSEST}
                        maxDistance={6.5}
                        minPolarAngle={Math.PI / 3.2}
                        maxPolarAngle={Math.PI / 1.95}
                    />
                </Canvas>
            </ErrorBoundary>

            <button
                type="button"
                onClick={() => setView((count) => count + 1)}
                title="Reset view"
                aria-label="Reset the mentor's position"
                className="absolute bottom-3 right-3 z-10 flex h-9 items-center gap-1.5 rounded-lg border border-black/10 bg-white/85 px-3 text-xs font-semibold text-slate-700 shadow-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:border-white/10 dark:bg-slate-900/80 dark:text-slate-100 dark:hover:bg-slate-900"
            >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
            </button>

            {/* Subtle Overlay Fade */}
            <div className="absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-white/70 dark:from-[#0f1115]/80 to-transparent pointer-events-none" />
        </div>
    );
}

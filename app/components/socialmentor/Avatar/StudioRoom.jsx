"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

import { createStudio } from "./studio";

// The same lights fall on the room and the mentor: [night, morning]
const LAMPS = {
    main: ["#ffe4ca", "#fff1e0", 2.3, 2.0],
    fill: ["#fff7ee", "#ffffff", 0.75, 0.6],
    violet: ["#cdb8ff", "#e4dbff", 0.9, 0.4],
    window: ["#b4c6ff", "#dce8ff", 0.7, 1.2],
    sky: ["#e9e3dc", "#ffffff", 1.5, 1.5],
    ground: ["#6f6256", "#c9b9a6"],
};

/** The studio around the mentor, with its light. `light` picks the morning look. */
export function StudioRoom({ light, talking }) {
    const [studio, setStudio] = useState(null);
    const get = useThree((three) => three.get);
    const camera = useThree((three) => three.camera);
    const controls = useThree((three) => three.controls);
    const size = useThree((three) => three.size);
    const invalidate = useThree((three) => three.invalidate);
    const calm = useRef(false);

    useEffect(() => {
        const made = createStudio();
        calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        setStudio(made); // eslint-disable-line react-hooks/set-state-in-effect -- built in the browser, and freed below
        return () => made.dispose();
    }, []);

    // Only when the camera has moved, never on every frame
    useEffect(() => {
        if (!studio) return;
        const arrange = () => studio.arrange(camera);
        arrange();
        controls?.addEventListener("change", arrange);
        invalidate();
        return () => controls?.removeEventListener("change", arrange);
    }, [studio, camera, controls, size, invalidate]);

    useEffect(() => invalidate(), [light, talking, studio, invalidate]);

    useFrame((_, delta) => {
        if (!studio) return;
        const before = studio.light;
        // After a pause the first step is large, so it is capped
        studio.update(Math.min(delta, 0.1), light ? 1 : 0, talking && !calm.current);
        if (studio.light === before) return;
        const t = studio.light;
        for (const [name, [night, morning, weak, strong]] of Object.entries(LAMPS)) {
            const lamp = get().scene.getObjectByName(`studio-${name}`);
            if (!lamp) continue;
            lamp.color.set(night).lerp(new THREE.Color(morning), t);
            if (weak !== undefined) lamp.intensity = THREE.MathUtils.lerp(weak, strong, t);
        }
        get().scene.getObjectByName("studio-sky")?.groundColor.set(LAMPS.ground[0]).lerp(new THREE.Color(LAMPS.ground[1]), t);
        get().scene.environmentIntensity = THREE.MathUtils.lerp(0.55, 0.7, t);
    });

    const target = useMemo(() => {
        const object = new THREE.Object3D();
        object.position.set(0, 1, 0);
        return object;
    }, []);

    return (
        <>
            {studio && (
                <>
                    <primitive object={studio.group} />
                    <primitive attach="fog" object={studio.fog} />
                    <primitive attach="background" object={studio.background} />
                </>
            )}
            <primitive object={target} />
            {/* The warm main light from the front left, the only one with a shadow */}
            <directionalLight
                name="studio-main"
                target={target}
                position={[-1.8, 3.1, 2.5]}
                castShadow
                shadow-mapSize={[1024, 1024]}
                shadow-radius={6}
                shadow-bias={-0.0004}
                shadow-normalBias={0.02}
            >
                <orthographicCamera attach="shadow-camera" args={[-1.3, 1.3, 1.4, -1.4, 0.5, 8]} />
            </directionalLight>
            <directionalLight name="studio-fill" position={[2.6, 1.6, 2.6]} />
            {/* The strips, on hair and shoulders */}
            <directionalLight name="studio-violet" position={[2.2, 2.4, -2.6]} />
            <directionalLight name="studio-window" position={[-1.6, 2.2, -3]} />
            <hemisphereLight name="studio-sky" />
            {/* Reflections, made once from the room's own lights */}
            <Suspense fallback={null}>
                <Environment key={light ? "morning" : "night"} frames={1} resolution={64}>
                    <color attach="background" args={[light ? "#d5d0c9" : "#262326"]} />
                    <Lightformer form="rect" intensity={light ? 1.6 : 1.3} color="#ffeeda" position={[-2.5, 2.5, 2.5]} scale={[3, 2, 1]} target={[0, 1.2, 0]} />
                    <Lightformer form="rect" intensity={light ? 0.9 : 0.6} color="#ffffff" position={[3, 1.6, 2]} scale={[2, 2, 1]} target={[0, 1.2, 0]} />
                    <Lightformer form="rect" intensity={light ? 1.2 : 0.9} color={light ? "#d8e6ff" : "#6f8fe8"} position={[-0.3, 1.7, -3.4]} scale={[1.8, 2.6, 1]} target={[0, 1.2, 0]} />
                    <Lightformer form="rect" intensity={light ? 0.3 : 1} color="#9d6bff" position={[3.4, 1.6, -0.6]} scale={[0.15, 2.8, 1]} target={[0, 1.6, -0.6]} />
                    <Lightformer form="rect" intensity={light ? 0.3 : 1} color="#9d6bff" position={[0.8, 1.6, -3.4]} scale={[0.15, 2.8, 1]} target={[0.8, 1.6, 0]} />
                    <Lightformer form="rect" intensity={light ? 0.9 : 0.35} color="#fff6ea" position={[0, 3.1, 0]} scale={[4, 4, 1]} target={[0, 0, 0]} />
                </Environment>
            </Suspense>
        </>
    );
}

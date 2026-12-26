import * as THREE from "three";
import { avatarSpeech } from "@/lib/avatar-speech";

// Moves one avatar. The recorded movements (idle, talk) are blended first, and then small
// live movements are added on top: breathing, looking, blinking, nodding and the mouth.

const { damp, clamp, degToRad, smoothstep, randFloat: random } = THREE.MathUtils;
const RIGHT = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

export const AVATARS = {
    male: {
        url: "/avatars/male.glb",
        height: 1.84,
        width: 0.92, // hands on the hips
        side: 0, // centered in frame
        idleSpeed: 0.6,
        restPose: {
            idleClips: ["idle", "idle2", "idle3"],
            lean: 0.4, // natural, grounded forward presence
            tilt: 0, // level head
            shoulderDrop: 3.5, // relax clavicles downward
            armsDown: 8, // tuck splayed arms closer to the sides while resting
            straightLegs: true, // keep both legs straight instead of one stepping forward
            straightTorso: true, // level the sideways lean in the resting pelvis/torso
            smile: -0.15,
            brows: 0,
            breath: -0.03,
            follow: 0,
            wander: -0.5,
        },
        bones: {
            pelvis: "Pelvis_03", chest: "Spine02_035", neck: "NeckTwist01_036", head: "Head_038", jaw: "JawRoot_040",
            eyes: ["L_Eye_046", "R_Eye_045"], shoulders: ["L_Clavicle_049", "R_Clavicle_077"],
            arms: ["L_Upperarm_050", "R_Upperarm_078"],
            legs: [
                ["L_Thigh_04", "L_Calf_05", "L_Foot_06"],
                ["R_Thigh_018", "R_Calf_019", "R_Foot_021"],
            ],
        },
        jawAngle: 9,
        // Which face shapes make each mouth position, and how strongly
        face: {
            open: { Open: 0.35, Lip_Open: 0.2 },
            wide: { Wide: 0.4 },
            round: { "Tight-O": 0.6 },
            press: { Explosive: 0.8 },
            teeth: { Dental_Lip: 0.8 },
            smile: { Mouth_Smile: 0.45 },
            blink: { Eye_Blink: 1 },
            brows: { Brow_Raise_L: 0.7, Brow_Raise_R: 0.7 },
            squint: { Eye_Squint_L: 0.6, Eye_Squint_R: 0.6 },
        },
    },
    female: {
        url: "/avatars/female.glb",
        height: 1.68,
        width: 0.84,
        side: 0,
        idleSpeed: 1,
        restPose: {
            idleClips: ["idle", "idle2", "idle3"],
            lean: 1.0, // warmer, relaxed baseline
            tilt: 1.8,
            shoulderDrop: 1.0,
            smile: 0.1,
            brows: 0.05,
            breath: 0.0,
            follow: 0.05,
            wander: -0.3,
        },
        bones: {
            chest: "Spine2", neck: "Neck", head: "Head", jaw: null,
            eyes: ["LeftEye", "RightEye"], shoulders: ["LeftShoulder", "RightShoulder"],
        },
        jawAngle: 0,
        // This head has fewer face shapes, so opening and smiling do most of the work
        face: {
            open: { mouthOpen: 0.75 },
            wide: { mouthSmile: 0.3 },
            round: { mouthOpen: 0.12 },
            press: {},
            teeth: { mouthOpen: 0.08 },
            smile: { mouthSmile: 0.5 },
            blink: { eyesClosed: 1 },
            brows: {},
            squint: {},
        },
    },
};

// How the avatar behaves in each state. Angles are in degrees.
const MOODS = {
    idle: { follow: 0.75, wander: 4, pause: [1.4, 3.8], blink: [2.6, 5.6], breath: 0.24, tilt: 0, lean: 0, smile: 0.6, brows: 0 },
    listening: { follow: 0.95, wander: 1.5, pause: [1.2, 3], blink: [2.8, 6], breath: 0.24, tilt: 4, lean: 2.5, smile: 0.7, brows: 0.3 },
    thinking: { follow: 0.7, wander: 3, pause: [0.9, 2.2], blink: [2, 4.5], breath: 0.24, tilt: -3, lean: 0, smile: 0.15, brows: 0.35, away: [13, 9] },
    talking: { follow: 0.7, wander: 5, pause: [0.8, 2.6], blink: [1.8, 4.6], breath: 0.32, tilt: 0, lean: 1, smile: 0.45, brows: 0.1 },
};

/** Combines a state mood with the avatar's gender-based resting pose. */
export function resolveProfile(config, state = "idle") {
    const base = MOODS[state] ?? MOODS.idle;
    const gender = config?.restPose ?? {};
    return {
        ...base,
        follow: clamp(base.follow + (gender.follow ?? 0), 0.3, 1),
        wander: clamp(base.wander + (gender.wander ?? 0), 0.5, 8),
        breath: clamp(base.breath + (gender.breath ?? 0), 0.12, 0.42),
        tilt: base.tilt + (gender.tilt ?? 0),
        lean: base.lean + (gender.lean ?? 0),
        shoulderDrop: gender.shoulderDrop ?? 0,
        armsDown: gender.armsDown ?? 0,
        smile: clamp(base.smile + (gender.smile ?? 0), 0, 1),
        brows: clamp(base.brows + (gender.brows ?? 0), 0, 1),
        idleClips: gender.idleClips ?? ["idle", "idle2", "idle3"],
    };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Slow movement that never repeats exactly
const drift = (time, seed) =>
    (Math.sin(time * 0.53 + seed) + Math.sin(time * 0.31 + seed * 2.1) * 0.7 + Math.sin(time * 0.87 + seed * 3.7) * 0.35) / 2.05;

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const q3 = new THREE.Quaternion();
const NONE = new THREE.Quaternion();

/** Turns a bone by a rotation given in world directions. */
function turn(bone, rotation) {
    bone.parent.getWorldQuaternion(q1);
    q2.copy(q1).invert().multiply(rotation).multiply(q1);
    bone.quaternion.premultiply(q2);
}

export class AvatarRig {
    constructor(scene, animations, config) {
        this.config = config;
        this.state = "idle";
        this.mood = { ...resolveProfile(config, "idle") };
        this.calm = false; // true when the visitor asked for less movement
        this.time = random(0, 100);
        this.mouth = {};
        this.shape = { open: 0, wide: 0, round: 0, press: 0, teeth: 0, smile: 0, blink: 0, brows: 0, squint: 0 };
        this.gaze = { yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, headYaw: 0, headPitch: 0, next: 1 };
        this.blink = { at: -1, next: 1.5 };
        this.nod = { at: -1, next: 2, size: 1 };
        this.energy = 0;

        const bone = (name) => (name ? scene.getObjectByName(name) : null);
        const names = config.bones;
        this.pelvis = bone(names.pelvis);
        this.chest = bone(names.chest);
        this.neck = bone(names.neck);
        this.head = bone(names.head);
        this.jaw = bone(names.jaw);
        this.eyes = names.eyes.map(bone).filter(Boolean);
        this.shoulders = names.shoulders.map(bone).filter(Boolean);
        this.arms = (names.arms ?? []).map(bone).filter(Boolean);
        this.legs = (names.legs ?? [])
            .map((triplet) => triplet.map(bone))
            .filter((triplet) => triplet.every(Boolean));

        // The mixer only writes a bone when its value changes, so what is added here
        // has to be taken away again before the next frame
        const legBones = this.legs.flatMap(([thigh, calf]) => [thigh, calf]);
        this.moved = [this.pelvis, this.chest, this.neck, this.head, this.jaw, ...this.eyes, ...this.shoulders, ...this.arms, ...legBones]
            .filter(Boolean)
            .map((object) => ({ object, base: object.quaternion.clone() }));

        // In the resting position both models look straight ahead
        scene.updateWorldMatrix(true, true);
        this.forward = new Map([this.head, ...this.eyes].filter(Boolean).map((object) => (
            [object, FORWARD.clone().applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion()).invert())]
        )));

        this.faces = [];
        scene.traverse((mesh) => {
            if (mesh.morphTargetDictionary) this.faces.push(mesh);
        });

        this.mixer = new THREE.AnimationMixer(scene);
        this.rests = [];
        this.talks = [];
        this.wave = null;
        for (const clip of animations) {
            const action = this.mixer.clipAction(clip);
            if (clip.name.startsWith("idle")) {
                action.timeScale = config.idleSpeed;
                this.rests.push(action);
            } else {
                action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
                if (clip.name === "wave") this.wave = action;
                else this.talks.push(action);
            }
        }
        this.recent = []; // talking movements that were used last
        const preferred = this.preferredRests();
        this.rest = preferred[0] ?? this.rests[0];
        this.nextRest = random(7, 12);
        this.current = this.rest.play();
        this.mixer.update(0);
        for (const item of this.moved) item.base.copy(item.object.quaternion);
    }

    dispose() {
        for (const item of this.moved) item.object.quaternion.copy(item.base);
        for (const mesh of this.faces) mesh.morphTargetInfluences.fill(0);
        this.mixer.stopAllAction();
        this.mixer.uncacheRoot(this.mixer.getRoot());
    }

    setState(state) {
        if (state === this.state) return;
        const was = this.state;
        this.state = state;
        if (state === "talking") this.play(this.nextTalk(), 0.6);
        else if (was === "talking") this.relax(0.9);
        // People often look somewhere else or blink when something changes
        this.gaze.next = Math.min(this.gaze.next, 0.15);
        this.blink.next = Math.min(this.blink.next, random(0.1, 0.5));
        this.nod.next = random(0.8, 1.8);
    }

    preferredRests() {
        const names = resolveProfile(this.config, this.state).idleClips;
        const matched = this.rests.filter((action) => names.includes(action.getClip().name));
        return matched.length ? matched : this.rests;
    }

    /** A talking movement that wasn't used recently. */
    nextTalk() {
        const options = this.talks.filter((action) => !this.recent.includes(action) && !action.isRunning());
        const action = pick(options.length ? options : this.talks);
        this.recent = [...this.recent, action].slice(-Math.floor(this.talks.length / 2));
        return action;
    }

    /** Go to a way of standing: another one than last time. */
    relax(seconds) {
        const pool = this.preferredRests();
        const others = pool.filter((action) => action !== this.rest);
        this.rest = pick(others.length ? others : pool) ?? this.rest;
        this.nextRest = random(9, 18);
        this.play(this.rest, seconds);
    }

    /** Say hello with the hand, if the avatar isn't busy. */
    greet() {
        if (this.wave && !this.calm && this.state === "idle") this.play(this.wave, 0.5);
    }

    /** Start the next movement before the present one ends or gets boring. */
    updateMovement(dt) {
        const { current } = this;
        if (!this.rests.includes(current)) {
            if (current.time < current.getClip().duration - 0.6) return;
            if (this.state === "talking") this.play(this.nextTalk(), 0.6);
            else this.relax(0.8);
            return;
        }
        this.nextRest -= dt;
        if (this.nextRest <= 0 && !this.calm) this.relax(1.4);
    }

    play(action, seconds) {
        if (!action || action === this.current) return;
        // Coming back to a movement that is still fading out: go on from its present strength, without a jump
        const strength = action.isRunning() ? action.getEffectiveWeight() : 0;
        if (!strength) {
            action.reset();
        }
        action.enabled = true;
        action.paused = false;
        action.play();
        action.stopFading().setEffectiveWeight(1);
        this.fades = [
            ...(this.fades ?? []).filter((fade) => fade.action !== action && fade.action !== this.current),
            { action: this.current, from: this.current.getEffectiveWeight(), to: 0, passed: 0, seconds },
            { action, from: strength, to: 1, passed: 0, seconds },
        ];
        action.setEffectiveWeight(strength);
        this.current = action;
    }

    updateFades(delta) {
        if (!this.fades?.length) return;
        for (const fade of this.fades) {
            fade.passed += delta;
            const t = smoothstep(fade.passed / fade.seconds, 0, 1);
            fade.action.setEffectiveWeight(fade.from + (fade.to - fade.from) * t);
            if (t === 1 && fade.to === 0) fade.action.stop();
        }
        this.fades = this.fades.filter((fade) => fade.passed < fade.seconds);
    }

    update(delta, camera) {
        const dt = Math.min(delta, 0.1);
        this.time += dt;
        const goal = resolveProfile(this.config, this.state);
        const { mood } = this;
        const armTarget = this.rests.includes(this.current) ? goal.armsDown : 0;
        mood.armsDown = damp(mood.armsDown ?? 0, armTarget, 3.5, dt);
        for (const key of ["follow", "breath", "tilt", "lean", "shoulderDrop", "smile", "brows"]) mood[key] = damp(mood[key], goal[key], 3.5, dt);

        for (const item of this.moved) item.object.quaternion.copy(item.base);
        this.updateFades(dt);
        this.updateMovement(dt);
        this.mixer.update(dt);
        for (const item of this.moved) item.base.copy(item.object.quaternion);

        this.updateMouth(dt);
        this.updateBody(dt);
        this.updateGaze(dt, goal, camera);
        this.updateBlink(dt, goal);
        this.updateFace(dt);
    }

    updateMouth(dt) {
        const target = avatarSpeech.sample(this.mouth);
        const { shape } = this;
        for (const key of ["open", "wide", "round", "press", "teeth"]) {
            // Lips close a little slower than they open
            shape[key] = damp(shape[key], target[key], target[key] > shape[key] ? 26 : 17, dt);
        }
        this.energy = damp(this.energy, target.open, 5, dt);
    }

    updateBody(dt) {
        const move = this.calm ? 0.35 : 1;
        const { mood, time, nod } = this;
        this.breath = (this.breath ?? 0) + dt * mood.breath * Math.PI * 2;
        // Breathing in is quicker than breathing out
        const air = Math.sin(this.breath + 0.45 * Math.sin(this.breath));

        // Level the pelvis (belt/hip line) horizontally, then center the torso above it
        if (this.pelvis && this.neck && this.config.restPose?.straightTorso) {
            this.pelvis.updateWorldMatrix(true, true);
            if (this.legs.length >= 2) {
                this.legs[0][0].getWorldPosition(v1); // L_Thigh
                this.legs[1][0].getWorldPosition(v2); // R_Thigh
                v3.subVectors(v1, v2);
                const hipRoll = -Math.atan2(v3.y, v3.x);
                q3.setFromAxisAngle(FORWARD, hipRoll);
                turn(this.pelvis, q3);
                this.pelvis.updateWorldMatrix(true, true);
            }
            if (this.chest) {
                this.pelvis.getWorldPosition(v1);
                this.neck.getWorldPosition(v2);
                v3.subVectors(v2, v1);
                const torsoLean = Math.atan2(v3.x, v3.y);
                q3.setFromAxisAngle(FORWARD, torsoLean);
                turn(this.chest, q3);
                this.chest.updateWorldMatrix(true, true);
            }
        }

        q3.setFromAxisAngle(RIGHT, degToRad(-0.9 * air + mood.lean * move));
        turn(this.chest, q3);
        this.chest.updateWorldMatrix(true, false);
        this.shoulders.forEach((shoulder, i) => {
            q3.setFromAxisAngle(FORWARD, degToRad((i ? -1 : 1) * (1.1 * air - mood.shoulderDrop * move)));
            turn(shoulder, q3);
        });
        // Pull splayed upper arms naturally closer to the torso while resting
        if (this.arms.length && mood.armsDown) {
            this.arms.forEach((arm, i) => {
                q3.setFromAxisAngle(FORWARD, degToRad((i ? 1 : -1) * mood.armsDown));
                turn(arm, q3);
            });
        }
        // Remove forward/back lean on legs so both legs stand straight
        if (this.legs.length && this.config.restPose?.straightLegs) {
            for (const [thigh, calf, foot] of this.legs) {
                thigh.updateWorldMatrix(true, true);
                thigh.getWorldPosition(v1);
                calf.getWorldPosition(v2);
                v3.subVectors(v2, v1);
                const thighLean = Math.atan2(v3.z, -v3.y);
                q3.setFromAxisAngle(RIGHT, thighLean);
                turn(thigh, q3);

                thigh.updateWorldMatrix(true, true);
                calf.getWorldPosition(v1);
                foot.getWorldPosition(v2);
                v3.subVectors(v2, v1);
                const calfLean = Math.atan2(v3.z, -v3.y);
                q3.setFromAxisAngle(RIGHT, calfLean);
                turn(calf, q3);
                calf.updateWorldMatrix(true, true);
            }
        }

        // Nodding: small beats while listening and on loud words while talking
        nod.next -= dt;
        if (nod.next <= 0 && nod.at < 0 && (this.state === "listening" || (this.state === "talking" && this.energy > 0.35))) {
            nod.at = 0;
            nod.size = this.state === "listening" ? random(3.5, 6) : random(1.5, 3.5);
            nod.next = this.state === "listening" ? random(2.4, 5) : random(0.9, 2.4);
        }
        let dip = 0;
        if (nod.at >= 0) {
            nod.at += dt / 0.75;
            if (nod.at >= 1) nod.at = -1;
            else dip = Math.sin(nod.at * Math.PI) ** 2 * nod.size;
        }
        const pitch = (drift(time, 1) * 1.2 + dip + 0.45 * air) * move;
        const yaw = drift(time, 5) * 2 * move;
        const roll = (drift(time, 9) * 1.1 + mood.tilt) * move;
        this.sway = { pitch, yaw, roll };
    }

    updateGaze(dt, goal, camera) {
        const { gaze, mood, head, neck, sway } = this;
        const move = this.calm ? 0.35 : 1;
        gaze.next -= dt;
        if (gaze.next <= 0) {
            gaze.next = random(...goal.pause);
            const [awayYaw, awayPitch] = goal.away ?? [0, 0];
            // While talking, people look away for a moment now and then
            const glance = this.state === "talking" && Math.random() < 0.22 ? random(8, 13) * (Math.random() < 0.5 ? -1 : 1) : 0;
            gaze.toYaw = (awayYaw + glance + random(-1, 1) * goal.wander) * move;
            gaze.toPitch = (-awayPitch + random(-0.6, 0.6) * goal.wander) * move;
            if (Math.abs(gaze.toYaw - gaze.yaw) > 9 && Math.random() < 0.6) this.blink.next = Math.min(this.blink.next, 0.02);
        }
        // Eyes jump to a new point, the head follows slowly
        gaze.yaw = damp(gaze.yaw, gaze.toYaw, 28, dt);
        gaze.pitch = damp(gaze.pitch, gaze.toPitch, 28, dt);
        gaze.headYaw = damp(gaze.headYaw, gaze.toYaw * 0.45, 3, dt);
        gaze.headPitch = damp(gaze.headPitch, gaze.toPitch * 0.45, 3, dt);

        // Head: bring the recorded direction closer to the visitor, shared between neck and head
        head.updateWorldMatrix(true, false);
        const toCamera = v1.copy(camera.position).sub(head.getWorldPosition(v2)).normalize();
        const facing = v2.copy(this.forward.get(head)).applyQuaternion(head.getWorldQuaternion(q1));
        q3.setFromUnitVectors(facing, toCamera);
        const angle = 2 * Math.acos(clamp(Math.abs(q3.w), 0, 1));
        // Someone standing far to the side or behind is not followed any more
        const reach = 1 - smoothstep(angle, degToRad(65), degToRad(110));
        const share = angle > 1e-4 ? Math.min(mood.follow, degToRad(38) / angle) * reach : 0;
        const aim = NONE.clone().slerp(q3, share);
        for (const [axis, degrees] of [[UP, gaze.headYaw + sway.yaw], [RIGHT, gaze.headPitch + sway.pitch], [FORWARD, sway.roll]]) {
            aim.premultiply(q1.setFromAxisAngle(axis, degToRad(degrees)));
        }
        const half = NONE.clone().slerp(aim, 0.4);
        turn(neck, half);
        neck.updateWorldMatrix(true, true);
        turn(head, aim.multiply(half.invert()));
        head.updateWorldMatrix(true, true);

        // Eyes: look at the visitor, but never further than eyes can turn
        const front = v3.copy(this.forward.get(head)).applyQuaternion(head.getWorldQuaternion(q1));
        for (const eye of this.eyes) {
            const wish = v1.copy(camera.position).sub(eye.getWorldPosition(v2)).normalize();
            wish.applyAxisAngle(UP, degToRad(gaze.yaw)).applyAxisAngle(RIGHT, degToRad(gaze.pitch));
            const away = front.angleTo(wish);
            const limit = degToRad(20);
            if (away > limit) wish.lerpVectors(front, wish, (limit / away) * reach).normalize();
            const looking = v2.copy(this.forward.get(eye)).applyQuaternion(eye.getWorldQuaternion(q1));
            turn(eye, q3.setFromUnitVectors(looking, wish));
        }

        if (this.jaw) {
            const right = v2.crossVectors(UP, front).normalize();
            q3.setFromAxisAngle(right, degToRad(this.shape.open * this.config.jawAngle));
            turn(this.jaw, q3);
        }
    }

    updateBlink(dt, goal) {
        const { blink, shape } = this;
        blink.next -= dt;
        if (blink.next <= 0 && blink.at < 0) {
            blink.at = 0;
            blink.next = Math.random() < 0.12 ? 0.28 : random(...goal.blink); // sometimes twice in a row
        }
        shape.blink = 0;
        if (blink.at >= 0) {
            blink.at += dt;
            // Closes in 0.07 s, opens in 0.13 s
            shape.blink = blink.at < 0.07 ? smoothstep(blink.at, 0, 0.07) : 1 - smoothstep(blink.at, 0.09, 0.22);
            if (blink.at > 0.22) blink.at = -1;
        }
    }

    updateFace(dt) {
        const { shape, mood } = this;
        // A smile makes room for the words
        shape.smile = damp(shape.smile, mood.smile * (1 - 0.6 * this.energy), 6, dt);
        shape.brows = damp(shape.brows, mood.brows + (this.nod.at >= 0 && this.state === "talking" ? 0.35 : 0), 8, dt);
        shape.squint = shape.smile * 0.4;

        const values = {};
        for (const [part, targets] of Object.entries(this.config.face)) {
            for (const [name, strength] of Object.entries(targets)) {
                values[name] = (values[name] ?? 0) + shape[part] * strength;
            }
        }
        for (const mesh of this.faces) {
            for (const [name, value] of Object.entries(values)) {
                const index = mesh.morphTargetDictionary[name];
                if (index !== undefined) mesh.morphTargetInfluences[index] = clamp(value, 0, 1);
            }
        }
    }
}

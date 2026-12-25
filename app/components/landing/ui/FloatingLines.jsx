'use client';

import { useEffect, useRef } from 'react';

// Animated lines behind the landing and login pages, drawn on the graphics card.
// The lines are soft, so they look the same at a low resolution. If a computer still
// can't keep up, the resolution goes down a step at a time.
const SCALES = [1, 0.75, 0.5, 0.35];
const SLOW_FRAME_MS = 24;
const FRAMES_TO_JUDGE = 40;
const TOP_LINES = 4;
const MAX_LINES = 6;

const vertexShader = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const fragmentShader = `
precision highp float;

uniform float time;
uniform vec2 resolution;
uniform vec2 mouse;
uniform float bendRadius;
uniform float bendStrength;
uniform vec3 topColors[${MAX_LINES}];
uniform vec3 colors[${MAX_LINES}];
uniform int topCount;
uniform int lineCount;

mat2 rotate(float r) {
  return mat2(cos(r), sin(r), -sin(r), cos(r));
}

float wave(vec2 uv, float offset, float bend) {
  float amp = sin(offset + time * 0.2) * 0.3;
  float m = uv.y - sin(uv.x + offset + time * 0.1) * amp - bend;
  return 0.0175 / (abs(m) + 0.01) + 0.01;
}

void main() {
  vec2 uv = (2.0 * gl_FragCoord.xy - resolution) / resolution.y;
  uv.y *= -1.0;

  vec2 d = uv - mouse;
  float bend = -d.y * exp(-dot(d, d) * bendRadius) * bendStrength;
  float swirl = log(length(uv) + 1.0);

  vec2 low = uv * rotate(-swirl) + vec2(2.0, -0.7);
  vec2 middle = uv * rotate(0.2 * swirl) + vec2(5.0, 0.0);
  vec2 high = uv * rotate(-0.4 * swirl) * vec2(-1.0, 1.0) + vec2(10.0, 0.5);

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < ${MAX_LINES}; ++i) {
    float n = float(i);
    if (i < lineCount) {
      float w = wave(low + vec2(0.001 * n, 0.0), 1.5 + 0.2 * n, bend) * 0.2
        + wave(middle + vec2(0.001 * n, 0.0), 2.0 + 0.15 * n, bend);
      col += colors[i] * w;
      alpha += w;
    }
    if (i < topCount) {
      float w = wave(high + vec2(0.05 * n, 0.0), 1.0 + 0.2 * n, bend) * 0.1;
      col += topColors[i] * w;
      alpha += w;
    }
  }

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// The colour of every line, spread evenly over the given colours
function lineColors(hexColors, count) {
  const stops = hexColors.map(toRgb);
  return Array.from({ length: MAX_LINES }, (_, i) => {
    const place = Math.min(i / Math.max(count - 1, 1), 0.9999) * (stops.length - 1);
    const from = stops[Math.floor(place)];
    const to = stops[Math.min(Math.floor(place) + 1, stops.length - 1)];
    return from.map((value, c) => (value + (to[c] - value) * (place % 1)) * 0.5);
  }).flat();
}

function createProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export default function FloatingLines({
  linesGradient,
  lineCount = 6,
  animationSpeed = 1,
  bendRadius = 5,
  bendStrength = -0.5,
  mouseDamping = 0.05,
}) {
  const canvasRef = useRef(null);
  // A string, so the same colours in a new array don't start everything again
  const gradient = linesGradient.join();

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas.getContext('webgl', { antialias: false, depth: false, powerPreference: 'low-power' });
    const program = gl && createProgram(gl);
    if (!program) return; // No graphics support: the page simply has a plain background

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    // One triangle that covers the whole canvas
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const at = (name) => gl.getUniformLocation(program, name);
    const timeAt = at('time');
    const mouseAt = at('mouse');
    const bendAt = at('bendStrength');
    const resolutionAt = at('resolution');
    gl.uniform1f(at('bendRadius'), bendRadius);
    gl.uniform1i(at('lineCount'), lineCount);
    gl.uniform1i(at('topCount'), TOP_LINES);
    gl.uniform3fv(at('colors'), lineColors(gradient.split(','), lineCount));
    gl.uniform3fv(at('topColors'), lineColors(gradient.split(','), TOP_LINES));

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouse = { x: -2, y: -2, targetX: -2, targetY: -2, bend: 0, targetBend: 0 };
    let quality = 0;
    let frame = 0;
    let seconds = 0;
    let last = 0;
    let frames = 0;
    let slowFrames = 0;

    const draw = () => {
      gl.uniform1f(timeAt, seconds * animationSpeed);
      gl.uniform2f(mouseAt, mouse.x, mouse.y);
      gl.uniform1f(bendAt, bendStrength * mouse.bend);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const resize = () => {
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * SCALES[quality]));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * SCALES[quality]));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(resolutionAt, canvas.width, canvas.height);
      draw();
    };

    const loop = (now) => {
      frame = requestAnimationFrame(loop);
      const elapsed = last ? now - last : 0;
      last = now;
      // After a pause, go on from where the lines were
      seconds += Math.min(elapsed, 100) / 1000;

      if (elapsed && elapsed < 500) {
        if (elapsed > SLOW_FRAME_MS) slowFrames++;
        if (++frames === FRAMES_TO_JUDGE) {
          if (slowFrames > frames / 2 && quality < SCALES.length - 1) {
            quality++;
            resize();
          }
          frames = 0;
          slowFrames = 0;
        }
      }

      mouse.x += (mouse.targetX - mouse.x) * mouseDamping;
      mouse.y += (mouse.targetY - mouse.y) * mouseDamping;
      mouse.bend += (mouse.targetBend - mouse.bend) * mouseDamping;
      draw();
    };

    const start = () => {
      if (frame || still) return;
      last = 0;
      frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const onPointerMove = (event) => {
      if (!frame) return;
      const rect = canvas.getBoundingClientRect();
      mouse.targetX = (2 * (event.clientX - rect.left) - rect.width) / rect.height;
      mouse.targetY = (2 * (event.clientY - rect.top) - rect.height) / rect.height;
      mouse.targetBend = 1;
    };
    const onPointerLeave = () => {
      mouse.targetBend = 0;
    };
    const onContextLost = () => stop();

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    // Nothing is drawn while the lines are scrolled out of view
    const viewObserver = new IntersectionObserver(([entry]) => (entry.isIntersecting ? start() : stop()));
    viewObserver.observe(canvas);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('webglcontextlost', onContextLost);

    return () => {
      stop();
      resizeObserver.disconnect();
      viewObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.deleteProgram(program);
    };
  }, [gradient, lineCount, animationSpeed, bendRadius, bendStrength, mouseDamping]);

  return <canvas ref={canvasRef} className="block w-full h-full" />;
}

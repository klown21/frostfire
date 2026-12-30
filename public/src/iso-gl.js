// iso-gl.js - small original WebGL2 3D renderer for Frostfire.
// Instanced meshes, one directional shadow map, soft hemisphere light and one warm point light.
// No dependencies, no network, no textures: every colour comes from vertex colours.
// A mesh is a geometry (positions, normals, colours, indices) plus a per-instance buffer.

const STRIDE = 13; // x y z rot, sx sy sz, r g b, emissive pad pad

const MAT = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
      }
    return o;
  },
  ortho(l, r, b, t, n, f) {
    const o = new Float32Array(16);
    o[0] = 2 / (r - l);
    o[5] = 2 / (t - b);
    o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l);
    o[13] = -(t + b) / (t - b);
    o[14] = -(f + n) / (f - n);
    o[15] = 1;
    return o;
  },
  // view from eye toward target
  lookAt(e, t, u) {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    let l = Math.hypot(zx, zy, zz) || 1;
    zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1;
    xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const o = new Float32Array(16);
    o[0] = xx; o[1] = yx; o[2] = zx;
    o[4] = xy; o[5] = yy; o[6] = zy;
    o[8] = xz; o[9] = yz; o[10] = zz;
    o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    o[15] = 1;
    return o;
  },
};

const MAIN_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec3 aCol;
layout(location=3) in vec4 aOff;
layout(location=4) in vec3 aScale;
layout(location=5) in vec3 aTint;
layout(location=6) in vec3 aExtra;
uniform mat4 uVP, uSVP;
out vec3 vWorld; out vec3 vNor; out vec3 vCol; out float vEmis; out vec4 vSC;
void main(){
  float c = cos(aOff.w), s = sin(aOff.w);
  vec3 p = aPos * aScale;
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + aOff.xyz;
  vec3 n = aNor / aScale;
  n = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  vNor = normalize(n);
  vWorld = p;
  vCol = aCol * aTint;
  vEmis = aExtra.x;
  vSC = uSVP * vec4(p, 1.0);
  gl_Position = uVP * vec4(p, 1.0);
}`;

const MAIN_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNor; in vec3 vCol; in float vEmis; in vec4 vSC;
uniform vec3 uLightDir, uLightCol, uSky, uGround, uPointPos, uPointCol, uHaze;
uniform sampler2D uShadow;
out vec4 outColor;
void main(){
  vec3 n = normalize(vNor);
  vec3 L = normalize(uLightDir);
  float ndl = max(dot(n, L), 0.0);
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5);
  float sh = 1.0;
  vec3 sc = vSC.xyz / vSC.w * 0.5 + 0.5;
  if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) {
    float bias = 0.0025;
    vec2 tx = vec2(1.15 / 1024.0);
    float lit = 0.0;
    for (int i = -1; i <= 1; i++) {
      for (int j = -1; j <= 1; j++) {
        float d = texture(uShadow, sc.xy + vec2(float(i), float(j)) * tx).r;
        lit += (sc.z - bias > d) ? 0.0 : 1.0;
      }
    }
    sh = lit / 9.0;
  }
  vec3 col = vCol * (amb * 0.82 + uLightCol * ndl * (0.2 + 0.8 * sh));
  vec3 pd = uPointPos - vWorld;
  float att = clamp(1.0 - length(pd) / 9.0, 0.0, 1.0);
  col += vCol * uPointCol * att * att * 1.05;
  col = mix(col, vCol * 1.2, clamp(vEmis, 0.0, 1.0));
  float hz = clamp((abs(vWorld.x - 1.0) - 8.0) / 22.0, 0.0, 0.35);
  col = mix(col, uHaze, hz);
  outColor = vec4(col, 1.0);
}`;

const DEPTH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=3) in vec4 aOff;
layout(location=4) in vec3 aScale;
uniform mat4 uSVP;
void main(){
  float c = cos(aOff.w), s = sin(aOff.w);
  vec3 p = aPos * aScale;
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + aOff.xyz;
  gl_Position = uSVP * vec4(p, 1.0);
}`;

const DEPTH_FS = `#version 300 es
precision mediump float;
out vec4 o;
void main(){ o = vec4(1.0); }`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  return p;
}

export function createIsoGL(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    gl = null;
  }
  if (!gl) return null;

  const main = program(gl, MAIN_VS, MAIN_FS);
  const depth = program(gl, DEPTH_VS, DEPTH_FS);
  const loc = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const uM = loc(main, ['uVP', 'uSVP', 'uLightDir', 'uLightCol', 'uSky', 'uGround', 'uPointPos', 'uPointCol', 'uHaze', 'uShadow']);
  const uD = loc(depth, ['uSVP']);

  // shadow map
  const SHADOW = 1024;
  const shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);

  // camera state: fixed isometric angle (45 degrees down), light pan/zoom
  const EL = Math.PI / 4;
  const f = [0, -Math.sin(EL), -Math.cos(EL)]; // forward (camera looks this way)
  const right = [1, 0, 0];
  const up = [0, Math.cos(EL), -Math.sin(EL)];
  const cam = { tx: 3.0, tz: 0.4, zoom: 1, halfW: 9.2 };
  const lightDir = [0.42, 1.0, 0.38];
  let vp = new Float32Array(16);
  let svp = new Float32Array(16);
  let halfH = 1;
  let cssW = 1, cssH = 1;
  let pointPos = [0, 1.2, 0];
  let pointCol = [0.5, 0.22, 0.05];

  // shadow camera from above the camp
  const ll = Math.hypot(...lightDir);
  const L = lightDir.map((v) => v / ll);
  const lTarget = [0, 0, 0];
  const lEye = [L[0] * 34, L[1] * 34, L[2] * 34];
  const sView = MAT.lookAt(lEye, lTarget, [0, 1, 0]);
  const sProj = MAT.ortho(-19, 19, -19, 19, 2, 75);

  function updateCam() {
    const hw = cam.halfW / cam.zoom;
    halfH = hw * (cssH / Math.max(1, cssW));
    const t = [cam.tx, 0, cam.tz];
    const eye = [t[0] - f[0] * 40, t[1] - f[1] * 40, t[2] - f[2] * 40];
    const view = MAT.lookAt(eye, t, up);
    const proj = MAT.ortho(-hw, hw, -halfH, halfH, 1, 90);
    vp = MAT.mul(proj, view);
    svp = MAT.mul(sProj, sView);
  }

  const api = {
    gl,
    cam,
    get ok() {
      return true;
    },
    setView(tx, tz, zoom) {
      cam.tx = Math.max(-7, Math.min(11, tx));
      cam.tz = Math.max(-7, Math.min(7, tz));
      cam.zoom = Math.max(0.6, Math.min(2.6, zoom));
    },
    resize(w, h, dpr) {
      cssW = Math.max(1, w);
      cssH = Math.max(1, h);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
      updateCam();
    },
    setPoint(x, y, z, r, g, b, k) {
      pointPos = [x, y, z];
      pointCol = [r * k, g * k, b * k];
    },
    addMesh(geo, maxInstances = 1) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = (data, size, location, divisor) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        if (divisor === undefined) {
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
        } else {
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRIDE * 4, divisor * 4);
          gl.vertexAttribDivisor(location, 1);
        }
        return b;
      };
      buf(geo.pos, 3, 0);
      buf(geo.nor, 3, 1);
      buf(geo.col, 3, 2);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
      const inst = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, maxInstances * STRIDE * 4, gl.DYNAMIC_DRAW);
      for (const [l, size, off] of [[3, 4, 0], [4, 3, 16], [5, 3, 28], [6, 3, 40]]) {
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, size, gl.FLOAT, false, STRIDE * 4, off);
        gl.vertexAttribDivisor(l, 1);
      }
      gl.bindVertexArray(null);
      return { vao, inst, count: geo.idx.length, max: maxInstances };
    },
    // data: Float32Array of STRIDE floats per instance; count: number of instances
    render(draws, sun = 1) {
      updateCam();
      // shadow pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, SHADOW, SHADOW);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(depth);
      gl.uniformMatrix4fv(uD.uSVP, false, svp);
      gl.disable(gl.CULL_FACE);
      for (const d of draws) {
        if (!d.count) continue;
        gl.bindVertexArray(d.mesh.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, d.mesh.inst);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.data, 0, d.count * STRIDE);
        gl.drawElementsInstanced(gl.TRIANGLES, d.mesh.count, gl.UNSIGNED_SHORT, 0, d.count);
      }
      gl.enable(gl.CULL_FACE);
      // main pass
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.48 * sun, 0.72 * sun, 0.9 * sun, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(main);
      gl.uniformMatrix4fv(uM.uVP, false, vp);
      gl.uniformMatrix4fv(uM.uSVP, false, svp);
      gl.uniform3fv(uM.uLightDir, L);
      gl.uniform3f(uM.uLightCol, 0.92 * sun, 0.88 * sun, 0.8 * sun);
      gl.uniform3f(uM.uSky, 0.62, 0.74, 0.92);
      gl.uniform3f(uM.uGround, 0.5, 0.54, 0.66);
      gl.uniform3fv(uM.uPointPos, pointPos);
      gl.uniform3fv(uM.uPointCol, pointCol);
      gl.uniform3f(uM.uHaze, 0.66, 0.82, 0.94);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      gl.uniform1i(uM.uShadow, 0);
      for (const d of draws) {
        if (!d.count) continue;
        gl.bindVertexArray(d.mesh.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, d.mesh.inst);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.data, 0, d.count * STRIDE);
        gl.drawElementsInstanced(gl.TRIANGLES, d.mesh.count, gl.UNSIGNED_SHORT, 0, d.count);
      }
      gl.bindVertexArray(null);
    },
    // world point -> CSS pixel position on the canvas (for HUD tags)
    project(x, y, z) {
      const v = [x - cam.tx, y, z - cam.tz];
      const hw = cam.halfW / cam.zoom;
      const nx = (v[0] * right[0] + v[1] * right[1] + v[2] * right[2]) / hw;
      const ny = (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / halfH;
      return { x: (nx * 0.5 + 0.5) * cssW, y: (1 - (ny * 0.5 + 0.5)) * cssH };
    },
    // CSS pixel -> point on the y = 0 ground plane
    ground(px, py) {
      const hw = cam.halfW / cam.zoom;
      const nx = (px / cssW) * 2 - 1;
      const ny = 1 - (py / cssH) * 2;
      const p0 = [
        cam.tx + right[0] * nx * hw + up[0] * ny * halfH,
        right[1] * nx * hw + up[1] * ny * halfH,
        cam.tz + right[2] * nx * hw + up[2] * ny * halfH,
      ];
      const t = -p0[1] / f[1];
      return { x: p0[0] + f[0] * t, z: p0[2] + f[2] * t };
    },
  };
  return api;
}

export const ISO_STRIDE = STRIDE;

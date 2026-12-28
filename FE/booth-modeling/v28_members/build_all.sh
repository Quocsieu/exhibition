#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
OUT_DIR="$REPO_ROOT/FE/public/models/booths"
BOB_BIN="${BOB_BIN:-/home/quoctinh/.local/bin/bob}"
RAW_DIR="$(mktemp -d /tmp/v28_members_raw.XXXXXX)"
trap 'rm -rf "$RAW_DIR"' EXIT

mkdir -p "$OUT_DIR"

SLUGS=(
  "hung_thinh"
  "nnt_food"
  "mekong_herbals"
  "linh_dan"
  "pico_agriviet"
)

for slug in "${SLUGS[@]}"; do
  pipe_file="$SCRIPT_DIR/${slug}_booth.pipe"
  raw_glb="$RAW_DIR/${slug}_booth.raw.glb"
  out_glb="$OUT_DIR/${slug}_booth.glb"

  echo "=== [1/4] bob eval --json: ${slug}_booth.pipe ==="
  eval_json="$("$BOB_BIN" eval --json "$pipe_file")"
  node -e '
    const data = JSON.parse(process.argv[1]);
    if (!data.ok) {
      console.error("bob eval failed:", data.error || data);
      process.exit(1);
    }
    const warnings = data.warnings || [];
    if (warnings.length > 0) {
      console.error("bob eval warnings:", warnings);
      process.exit(1);
    }
    const parts = Object.entries(data.parts || {});
    if (parts.length === 0) {
      console.error("No parts emitted");
      process.exit(1);
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const [name, p] of parts) {
      if (!p.watertight) {
        console.error(`Non-watertight part: ${name}`, p);
        process.exit(1);
      }
      minX = Math.min(minX, p.bbox_min[0]);
      minY = Math.min(minY, p.bbox_min[1]);
      minZ = Math.min(minZ, p.bbox_min[2]);
      maxX = Math.max(maxX, p.bbox_max[0]);
      maxY = Math.max(maxY, p.bbox_max[1]);
      maxZ = Math.max(maxZ, p.bbox_max[2]);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    console.log(`  parts=${parts.length} (100% watertight, 0 warnings)`);
    console.log(`  bob bbox: x=[${minX.toFixed(4)}, ${maxX.toFixed(4)}] y=[${minY.toFixed(4)}, ${maxY.toFixed(4)}] z=[${minZ.toFixed(4)}, ${maxZ.toFixed(4)}]`);
    if (Math.abs(cx) > 0.005 || Math.abs(cy) > 0.005 || Math.abs(minZ) > 0.001) {
      console.error(`Symmetry/floor assertion failed: cx=${cx}, cy=${cy}, minZ=${minZ}`);
      process.exit(1);
    }
  ' "$eval_json"

  echo "=== [2/4] Export raw GLB: ${slug}_booth ==="
  "$BOB_BIN" eval -q --scene --out "$raw_glb" "$pipe_file"

  echo "=== [3/4] Draco + WebP optimize: ${slug}_booth.glb ==="
  npx --yes @gltf-transform/cli optimize "$raw_glb" "$out_glb" \
    --compress draco \
    --texture-compress webp \
    --texture-size 1024 \
    --simplify false \
    --join false \
    --flatten false \
    --palette false

  echo "=== [4/4] Verify GLB size, bounds & PBR materials: ${slug}_booth.glb ==="
  node -e '
    const fs = require("fs");
    const file = process.argv[1];
    const buf = fs.readFileSync(file);
    const sizeBytes = buf.length;
    const sizeKB = (sizeBytes / 1024).toFixed(1);
    if (sizeBytes > 1048576) {
      console.error(`GLB exceeds 1.0 MB limit: ${sizeBytes} bytes`);
      process.exit(1);
    }
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString("utf8"));

    // Verify PBR materials
    for (const mat of gltf.materials || []) {
      const pbr = mat.pbrMetallicRoughness || {};
      const m = typeof pbr.metallicFactor === "number" ? pbr.metallicFactor : 1;
      const r = typeof pbr.roughnessFactor === "number" ? pbr.roughnessFactor : 1;
      if (m > 0.55) {
        console.error(`Material ${mat.name} exceeds metalness <= 0.55: ${m}`);
        process.exit(1);
      }
      if (m > 0.1 && r < 0.28) {
        console.error(`Metallic material ${mat.name} violates roughness >= 0.28: ${r}`);
        process.exit(1);
      }
    }

    // Compute scene-level bounding box from node tree + mesh POSITION accessors
    function mat4Mul(a, b) {
      const out = new Array(16).fill(0);
      for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 4; row++) {
          out[col * 4 + row] =
            a[0 * 4 + row] * b[col * 4 + 0] +
            a[1 * 4 + row] * b[col * 4 + 1] +
            a[2 * 4 + row] * b[col * 4 + 2] +
            a[3 * 4 + row] * b[col * 4 + 3];
        }
      }
      return out;
    }
    function nodeMat(node) {
      if (node.matrix) return node.matrix;
      const t = node.translation || [0, 0, 0];
      const q = node.rotation || [0, 0, 0, 1];
      const s = node.scale || [1, 1, 1];
      const [x, y, z, w] = q;
      const x2 = x + x, y2 = y + y, z2 = z + z;
      const xx = x * x2, xy = x * y2, xz = x * z2;
      const yy = y * y2, yz = y * z2, zz = z * z2;
      const wx = w * x2, wy = w * y2, wz = w * z2;
      return [
        (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
        (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
        (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
        t[0], t[1], t[2], 1,
      ];
    }
    function xformPt(m, p) {
      return [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
      ];
    }

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];

    function walk(idx, parentM) {
      const node = gltf.nodes[idx];
      const m = mat4Mul(parentM, nodeMat(node));
      if (typeof node.mesh === "number") {
        const mesh = gltf.meshes[node.mesh];
        for (const prim of mesh.primitives || []) {
          const posIdx = prim.attributes && prim.attributes.POSITION;
          if (typeof posIdx !== "number") continue;
          const acc = gltf.accessors[posIdx];
          if (!acc.min || !acc.max) continue;
          for (const ix of [acc.min[0], acc.max[0]]) {
            for (const iy of [acc.min[1], acc.max[1]]) {
              for (const iz of [acc.min[2], acc.max[2]]) {
                const [px, py, pz] = xformPt(m, [ix, iy, iz]);
                minX = Math.min(minX, px); maxX = Math.max(maxX, px);
                minY = Math.min(minY, py); maxY = Math.max(maxY, py);
                minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz);
              }
            }
          }
        }
      }
      for (const c of node.children || []) walk(c, m);
    }

    const scene = gltf.scenes[gltf.scene || 0];
    for (const rootIdx of scene.nodes || []) walk(rootIdx, identity);

    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    console.log(`  size=${sizeKB} KB (${sizeBytes} bytes)`);
    console.log(`  GLB bbox (Y-up): x=[${minX.toFixed(4)}, ${maxX.toFixed(4)}] y=[${minY.toFixed(4)}, ${maxY.toFixed(4)}] z=[${minZ.toFixed(4)}, ${maxZ.toFixed(4)}]`);
    console.log(`  center=(${cx.toFixed(4)}, ${cz.toFixed(4)})`);
    if (Math.abs(cx) > 0.005 || Math.abs(cz) > 0.005 || Math.abs(minY) > 0.001) {
      console.error(`GLB symmetry/floor assertion failed: cx=${cx}, cz=${cz}, minY=${minY}`);
      process.exit(1);
    }
    if (minX < -4.235 || maxX > 4.235 || minZ < -3.035 || maxZ > 3.035 || maxY > 3.85) {
      console.error("GLB outer bounds exceeded 8.46 x 6.06 x 3.85m!");
      process.exit(1);
    }
  ' "$out_glb"
done

echo "ALL 5 V28 MEMBER BOOTHS BUILT & VERIFIED SUCCESSFULLY."

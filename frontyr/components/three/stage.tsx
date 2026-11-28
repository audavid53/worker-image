"use client";
import { Grid } from "@react-three/drei";
import type { Environment } from "@/lib/types";
import { PrimitiveMesh } from "./primitive";

const DEG = Math.PI / 180;

/** Lights + floor + set objects of an environment. */
export function Stage({ env, ghost = false, showGrid = true, selectedId, onSelectObject, hideIds }: { env?: Environment; ghost?: boolean; showGrid?: boolean; selectedId?: string | null; onSelectObject?: (id: string) => void; hideIds?: Set<string> }) {
  const [w, d] = env?.size ?? [10, 10];
  return (
    <>
      <color attach="background" args={[env?.skyColor ?? "#f4f8ee"]} />
      <fog attach="fog" args={[env?.skyColor ?? "#f4f8ee", Math.max(w, d) * 1.4, Math.max(w, d) * 3.5]} />
      <hemisphereLight args={["#ffffff", "#c9d9b8", 1.1]} />
      <directionalLight position={[4, 8, 6]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-12} shadow-camera-right={12} shadow-camera-top={12} shadow-camera-bottom={-12} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.001, 0]}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color={env?.floorColor ?? "#eef2e6"} roughness={0.85} />
      </mesh>
      {showGrid ? <Grid args={[w, d]} position={[0, 0.002, 0]} cellSize={0.5} cellThickness={0.6} cellColor="#b9cfa0" sectionSize={2} sectionThickness={1} sectionColor="#93cb45" fadeDistance={40} infiniteGrid={false} /> : null}
      {env?.objects
        .filter((o) => !hideIds?.has(o.id))
        .map((o) => (
          <PrimitiveMesh
            key={o.id}
            shape={o.shape}
            color={o.color}
            position={o.position}
            rotation={[o.rotation[0] * DEG, o.rotation[1] * DEG, o.rotation[2] * DEG]}
            scale={o.shape === "plane" ? [o.scale[0], o.scale[1], 1] : o.scale}
            opacity={ghost ? 0.25 : o.shape === "plane" && o.animated ? 0.85 : 1}
            emissive={o.shape === "plane" && o.animated ? o.color : undefined}
            selected={selectedId === o.id}
            onClick={
              onSelectObject
                ? (e) => {
                    e.stopPropagation();
                    onSelectObject(o.id);
                  }
                : undefined
            }
          />
        ))}
    </>
  );
}

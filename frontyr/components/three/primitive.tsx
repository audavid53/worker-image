"use client";
import { forwardRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import type { Mesh } from "three";
import type { Primitive as Shape } from "@/lib/types";

// One mesh per primitive, sized by `scale` (full extents in metres).
export const PrimitiveMesh = forwardRef<
  Mesh,
  {
    shape: Shape;
    color: string;
    opacity?: number;
    emissive?: string;
    selected?: boolean;
    onClick?: (e: ThreeEvent<MouseEvent>) => void;
    castShadow?: boolean;
    position?: [number, number, number];
    rotation?: [number, number, number];
    scale?: [number, number, number];
  }
>(function PrimitiveMesh({ shape, color, opacity = 1, emissive, selected, onClick, castShadow = true, position, rotation, scale }, ref) {
  const transparent = opacity < 1;
  if (shape === "car") return <BlockCar ref={ref} color={color} opacity={opacity} selected={selected} onClick={onClick} position={position} rotation={rotation} scale={scale} />;
  return (
    <mesh ref={ref} position={position} rotation={rotation} scale={scale} castShadow={castShadow} receiveShadow onClick={onClick}>
      {shape === "box" && <boxGeometry args={[1, 1, 1]} />}
      {shape === "cylinder" && <cylinderGeometry args={[0.5, 0.5, 1, 28]} />}
      {shape === "sphere" && <sphereGeometry args={[0.5, 28, 20]} />}
      {shape === "cone" && <coneGeometry args={[0.5, 1, 28]} />}
      {shape === "capsule" && <capsuleGeometry args={[0.5, 0.0001, 8, 20]} />}
      {shape === "plane" && <planeGeometry args={[1, 1]} />}
      {shape === "torus" && <torusGeometry args={[0.4, 0.1, 12, 36]} />}
      <meshStandardMaterial
        color={color}
        roughness={0.55}
        metalness={0.05}
        transparent={transparent}
        opacity={opacity}
        emissive={selected ? "#7ab82b" : emissive ?? "#000000"}
        emissiveIntensity={selected ? 0.35 : emissive ? 0.6 : 0}
        side={shape === "plane" ? 2 : 0}
      />
    </mesh>
  );
});

/**
 * A block car, coded front and back like the block bodies: body in its colour, a yellow front
 * bumper with white headlights, red tail lights, black pillars and wheels, a grey roof slab, open
 * windows (so a driver inside is visible). Unit size, scaled to width × height × length; faces +z.
 */
const BlockCar = forwardRef<
  Mesh,
  { color: string; opacity: number; selected?: boolean; onClick?: (e: ThreeEvent<MouseEvent>) => void; position?: [number, number, number]; rotation?: [number, number, number]; scale?: [number, number, number] }
>(function BlockCar({ color, opacity, selected, onClick, position, rotation, scale }, ref) {
  const part = (key: string, c: string, pos: [number, number, number], size: [number, number, number]) => (
    <mesh key={key} position={pos} scale={size} castShadow receiveShadow ref={key === "body" ? ref : undefined}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={c} roughness={0.85} metalness={0.02} transparent={opacity < 1} opacity={opacity} emissive={selected ? "#7ab82b" : "#000000"} emissiveIntensity={selected ? 0.3 : 0} />
    </mesh>
  );
  const pillar = (x: number, z: number) => part(`p${x}${z}`, "#161616", [x * 0.45, 0.2, z], [0.06, 0.42, 0.05]);
  // The roof is set back over the rear seats, so the driver shows through the windscreen from above.
  return (
    <group position={position} rotation={rotation} scale={scale} onClick={onClick}>
      {part("body", color, [0, -0.2, 0], [1, 0.42, 1])}
      {part("bumper", "#d9b62b", [0, -0.27, 0.505], [1.01, 0.16, 0.02])}
      {part("hl", "#f4f1e6", [0.33, -0.12, 0.51], [0.2, 0.07, 0.01])}
      {part("hr", "#f4f1e6", [-0.33, -0.12, 0.51], [0.2, 0.07, 0.01])}
      {part("tl", "#d0202a", [0.33, -0.12, -0.505], [0.22, 0.08, 0.01])}
      {part("tr", "#d0202a", [-0.33, -0.12, -0.505], [0.22, 0.08, 0.01])}
      {pillar(1, 0.1)}
      {pillar(-1, 0.1)}
      {pillar(1, -0.3)}
      {pillar(-1, -0.3)}
      {part("roof", "#9a9da1", [0, 0.43, -0.12], [0.98, 0.05, 0.48])}
      {[
        [1, 0.3],
        [-1, 0.3],
        [1, -0.32],
        [-1, -0.32],
      ].map(([x, z]) => part(`w${x}${z}`, "#121212", [x * 0.47, -0.36, z], [0.1, 0.28, 0.2]))}
    </group>
  );
});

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

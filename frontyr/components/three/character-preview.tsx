"use client";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Mannequin } from "./mannequin";
import type { ActionMotion, Blockout, Pose } from "@/lib/types";

export default function CharacterPreview({ blockout, motion = "idle", pose = "stand" }: { blockout: Blockout; motion?: ActionMotion; pose?: Pose }) {
  const h = blockout.height;
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ position: [h * 1.1, h * 0.75, h * 2.1], fov: 35 }} gl={{ antialias: true }}>
      <color attach="background" args={["#f3fae8"]} />
      <hemisphereLight args={["#ffffff", "#cfe5b4", 1.2]} />
      <directionalLight position={[3, 6, 4]} intensity={1.5} castShadow />
      <Mannequin blockout={blockout} motion={motion} pose={pose} speed={motion === "run" ? 3 : 1.2} />
      <ContactShadows position={[0, 0, 0]} opacity={0.35} scale={4} blur={2.2} far={2} />
      <OrbitControls target={[0, h * 0.55, 0]} enablePan={false} minDistance={h * 1.2} maxDistance={h * 4} />
    </Canvas>
  );
}

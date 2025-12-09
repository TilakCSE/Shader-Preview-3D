"use client";

import { useRef, useMemo } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { EffectComposer, Bloom, Noise, Vignette } from "@react-three/postprocessing";

const fragmentShader = `
  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec2 uMouse;
  varying vec2 vUv;

  // --- ROTATION FUNCTION ---
  // Standard 2D rotation matrix. Essential for graphics.
  mat2 rot(float a) {
      float s = sin(a);
      float c = cos(a);
      return mat2(c, -s, s, c);
  }

  // --- SDF & DOMAIN WARPING ---
  float sdSphere(vec3 p, float r) {
      return length(p) - r;
  }

  // This is the "Secret Sauce". We twist space before measuring distance.
  float map(vec3 p) {
      vec3 p2 = p;
      
      // Twist the coordinate space on the Y-axis based on time
      p2.xz *= rot(uTime * 0.3 + p.y * 0.5);
      
      // Add a second twist on the Z-axis
      p2.xy *= rot(uTime * 0.2);

      // Create "folds" by using sine waves on the twisted coordinates
      float displacement = sin(p2.x * 4.0) * sin(p2.y * 4.0) * sin(p2.z * 4.0) * 0.35;
      
      return sdSphere(p, 1.4) + displacement;
  }

  // --- NORMALS ---
  vec3 calcNormal(vec3 p) {
      float e = 0.001;
      return normalize(vec3(
          map(p + vec3(e, 0, 0)) - map(p - vec3(e, 0, 0)),
          map(p + vec3(0, e, 0)) - map(p - vec3(0, e, 0)),
          map(p + vec3(0, 0, e)) - map(p - vec3(0, 0, e))
      ));
  }

  // --- CHROMATIC ABERRATION RENDERER ---
  // Instead of one ray, we calculate light for R, G, and B separately
  // to simulate light bending through glass.
  vec3 render(vec3 ro, vec3 rd) {
      float t = 0.0;
      vec3 col = vec3(0.0);
      
      // Marching Loop
      for(int i = 0; i < 90; i++) {
          vec3 p = ro + rd * t;
          float d = map(p);
          t += d;
          if(d < 0.001 || t > 100.0) break;
      }

      if(t < 100.0) {
          vec3 p = ro + rd * t;
          vec3 n = calcNormal(p);
          
          // Light calculation
          vec3 lightPos = vec3(5.0, 5.0, 5.0);
          vec3 l = normalize(lightPos - p);
          
          // Fresnel (Rim light)
          float fresnel = pow(1.0 + dot(rd, n), 4.0);
          
          // Iridescence: Color changes based on viewing angle
          vec3 baseColor = vec3(0.1, 0.1, 0.1);
          baseColor += 0.5 * vec3(sin(n.x * 10.0), sin(n.y * 10.0), sin(n.z * 10.0)) * 0.2;

          col = baseColor + vec3(1.0, 0.9, 0.8) * fresnel * 2.5;
      }
      
      return col;
  }

  void main() {
      vec2 uv = (gl_FragCoord.xy * 2.0 - uResolution.xy) / uResolution.y;

      // CAMERA SETUP & MOUSE ROTATION
      // We rotate the Camera Position (ro) based on the mouse.
      vec3 ro = vec3(0.0, 0.0, 4.5);
      
      // Apply mouse rotation to camera
      ro.yz *= rot(-uMouse.y * 1.5); 
      ro.xz *= rot(-uMouse.x * 1.5);

      vec3 lookAt = vec3(0.0, 0.0, 0.0);
      vec3 f = normalize(lookAt - ro); // Forward
      vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f)); // Right
      vec3 u = cross(f, r); // Up
      
      vec3 rd = normalize(f + uv.x * r + uv.y * u);

      // RENDER WITH CHROMATIC OFFSET
      // We fake chromatic aberration by offsetting the Ray Direction slightly for each channel
      // This is cheaper than marching 3 times but looks 90% as good.
      vec3 col;
      col.r = render(ro, rd).r;
      col.g = render(ro, rd + vec3(0.002)).g; // Green ray is slightly offset
      col.b = render(ro, rd + vec3(0.004)).b; // Blue ray is offset more

      gl_FragColor = vec4(col, 1.0);
  }
`;

function RaymarchingScene() {
  const meshRef = useRef<THREE.Mesh>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(0, 0) },
      uMouse: { value: new THREE.Vector2(0, 0) },
    }),
    []
  );

  useFrame((state) => {
    if (!meshRef.current) return;
    const material = meshRef.current.material as THREE.ShaderMaterial;
    
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uResolution.value.set(state.size.width, state.size.height);

    // Smooth Lerp for Mouse
    const targetX = state.pointer.x;
    const targetY = state.pointer.y;
    material.uniforms.uMouse.value.x += (targetX - material.uniforms.uMouse.value.x) * 0.08;
    material.uniforms.uMouse.value.y += (targetY - material.uniforms.uMouse.value.y) * 0.08;
  });

  return (
    <mesh ref={meshRef}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        vertexShader={`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position, 1.0); }`}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent={true}
      />
    </mesh>
  );
}

export default function Home() {
  return (
    <main style={{ height: "100vh", background: "#050505" }}>
      <Canvas>
        <color attach="background" args={['#050505']} />
        
        <RaymarchingScene />

        <EffectComposer>
          <Bloom luminanceThreshold={0.8} luminanceSmoothing={0.5} intensity={1.2} />
          <Noise opacity={0.03} />
          {/* Vignette adds darkness to corners, focusing eyes on center */}
          <Vignette eskil={false} offset={0.1} darkness={1.1} />
        </EffectComposer>
      </Canvas>
    </main>
  );
}
"use client";
// Hero globe: a point sphere of "career pages" with arcs sweeping between them.
// three.js loads on the client only, pauses off-screen, and holds still for reduced motion.
import { useEffect, useRef } from "react";

export default function Globe() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import("three");
      if (disposed) return;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      el.appendChild(renderer.domElement);
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
      camera.position.set(0, 0, 6.2);
      const world = new THREE.Group();
      world.rotation.set(0.32, -0.6, 0.08);
      scene.add(world);

      // Fibonacci sphere: evenly spread points.
      const N = 2200, R = 1.6;
      const pos = new Float32Array(N * 3);
      const pts: InstanceType<typeof THREE.Vector3>[] = [];
      for (let i = 0; i < N; i++) {
        const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * Math.PI * (3 - Math.sqrt(5));
        const v = new THREE.Vector3(Math.cos(th) * r * R, y * R, Math.sin(th) * r * R);
        pts.push(v);
        pos.set([v.x, v.y, v.z], i * 3);
      }
      const dotsGeo = new THREE.BufferGeometry();
      dotsGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const dots = new THREE.Points(dotsGeo, new THREE.PointsMaterial({ color: 0x5f7a72, size: 0.018, transparent: true, opacity: 0.75 }));
      world.add(dots);

      // Highlighted boards that pulse.
      const hotIdx = Array.from({ length: 90 }, (_, i) => (i * 7919) % N);
      const hotPos = new Float32Array(hotIdx.length * 3);
      hotIdx.forEach((n, i) => hotPos.set([pts[n].x * 1.004, pts[n].y * 1.004, pts[n].z * 1.004], i * 3));
      const hotGeo = new THREE.BufferGeometry();
      hotGeo.setAttribute("position", new THREE.BufferAttribute(hotPos, 3));
      const hotMat = new THREE.PointsMaterial({ color: 0x73edaf, size: 0.05, transparent: true, opacity: 0.95 });
      world.add(new THREE.Points(hotGeo, hotMat));

      // Arcs: curves lifted above the surface, drawn progressively.
      type Arc = { line: InstanceType<typeof THREE.Line>; geo: InstanceType<typeof THREE.BufferGeometry>; t: number; speed: number; mat: InstanceType<typeof THREE.LineBasicMaterial> };
      const SEG = 64;
      const arcs: Arc[] = [];
      const makeCurve = (seed: number) => {
        const a = pts[hotIdx[seed % hotIdx.length]], b = pts[hotIdx[(seed * 31 + 11) % hotIdx.length]];
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const lift = 1 + a.distanceTo(b) * 0.38;
        mid.normalize().multiplyScalar(R * lift);
        return new THREE.QuadraticBezierCurve3(a, mid, b);
      };
      for (let i = 0; i < 16; i++) {
        const geo = new THREE.BufferGeometry().setFromPoints(makeCurve(i * 3 + 1).getPoints(SEG));
        geo.setDrawRange(0, 0);
        const mat = new THREE.LineBasicMaterial({ color: i % 3 ? 0x73edaf : 0xa99bff, transparent: true, opacity: 0.85 });
        const line = new THREE.Line(geo, mat);
        world.add(line);
        arcs.push({ line, geo, mat, t: -i * 0.35, speed: 0.35 + (i % 5) * 0.06 });
      }
      let seed = 50;

      // Soft atmosphere glow.
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const g = c.getContext("2d")!;
      const grad = g.createRadialGradient(128, 128, 60, 128, 128, 128);
      grad.addColorStop(0, "rgba(115,237,175,0.20)");
      grad.addColorStop(0.55, "rgba(115,237,175,0.06)");
      grad.addColorStop(1, "rgba(115,237,175,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 256, 256);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false }));
      glow.scale.set(5.6, 5.6, 1);
      scene.add(glow);

      const resize = () => {
        const w = el.clientWidth, h = el.clientHeight;
        renderer.setSize(w, h, false);
        camera.aspect = w / Math.max(1, h);
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      let mx = 0, my = 0;
      const onMove = (e: PointerEvent) => {
        mx = (e.clientX / window.innerWidth - 0.5) * 0.5;
        my = (e.clientY / window.innerHeight - 0.5) * 0.3;
      };
      window.addEventListener("pointermove", onMove, { passive: true });
      let visible = true;
      const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
      io.observe(el);

      const timer = new THREE.Timer();
      timer.connect(document); // pauses timing while the tab is hidden
      let raf = 0;
      const frame = () => {
        raf = requestAnimationFrame(frame);
        if (!visible) return;
        timer.update();
        const dt = Math.min(timer.getDelta(), 0.05), t = timer.getElapsed();
        world.rotation.y += dt * 0.07;
        world.rotation.x += (0.32 + my - world.rotation.x) * 0.03;
        world.position.x += (mx * 0.4 - world.position.x) * 0.03;
        hotMat.size = 0.045 + Math.sin(t * 2.4) * 0.012;
        for (const a of arcs) {
          a.t += dt * a.speed;
          if (a.t < 0) continue;
          // 0→1 draw in, 1→1.6 hold and fade, then pick a new route.
          a.geo.setDrawRange(0, Math.floor(Math.min(1, a.t) * (SEG + 1)));
          a.mat.opacity = a.t < 1 ? 0.85 : Math.max(0, 0.85 - (a.t - 1) * 1.6);
          if (a.t > 1.6) {
            a.t = 0;
            a.geo.setFromPoints(makeCurve(seed++).getPoints(SEG));
          }
        }
        renderer.render(scene, camera);
      };
      if (still) {
        arcs.forEach((a) => a.geo.setDrawRange(0, SEG + 1));
        renderer.render(scene, camera);
      } else frame();

      cleanup = () => {
        cancelAnimationFrame(raf);
        timer.dispose();
        ro.disconnect();
        io.disconnect();
        window.removeEventListener("pointermove", onMove);
        scene.traverse((o) => {
          const m = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void; map?: { dispose(): void } } };
          m.geometry?.dispose();
          m.material?.map?.dispose();
          m.material?.dispose();
        });
        renderer.dispose();
        renderer.domElement.remove();
      };
    })();
    return () => {
      disposed = true;
      cleanup();
    };
  }, []);
  return <div className="hq-globe" ref={host} aria-hidden="true" />;
}

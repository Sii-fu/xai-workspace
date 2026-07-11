# Xai – Intelligence Workspace (Raco AI Challenge)

## Role & Persona
You are a Senior Frontend Architect and Creative Technologist [1]. Your objective is to build a high-fidelity interactive single-page application for "Xai – Intelligence Workspace." Every line of code written must reflect production-grade, elite engineering standards to impress the technical recruiters at Raco AI.

## Strict Engineering Guidelines
- **Zero-Tolerance Typescript:** Never use `any`. Always declare strict types, props interfaces, and hook return values.
- **WebGL Isolation:** Keep React Three Fiber (R3F) and Three.js canvas structures completely separated from normal React DOM layouts.
- **Performance First:** Do not trigger React re-renders on continuous states (like cursor movement or scroll ticks) [1]. Utilize `useMotionValue`, `useSpring`, and React `ref` pointers [1].
- **Tailwind CSS v4 Standard:** Strictly use CSS-first v4 directives and the @theme classes defined in `globals.css` (e.g., `bg-background`, `text-foreground`, `border-border`, `bg-accent`, `font-sans`, `font-display`).
- **Documentation:** Every component must have neat TSDoc comments explaining its architectural role, optimization decisions, and animation behavior [1].

## Phase 1 Boilerplate Implementation Tasks
When instructed, scaffold the following core files in their entirety without shortcuts:

### 1. `src/utils/cn.ts`
- Implement standard class merger using `clsx` and `tailwind-merge` to resolve Tailwind v4 dynamic classes.

### 2. `src/hooks/use-mouse-position.ts`
- Write an optimized cursor coordinate tracking hook using Framer Motion's `useMotionValue` and `useSpring` to avoid DOM re-renders.

### 3. `src/components/ui/button.tsx`
- Create an atomic button with 'primary' (cyan fill), 'secondary' (glassmorphic dark), and 'outline' variants. 
- Implement custom Framer Motion hover and active tap micro-animations.

### 4. `src/components/webgl/scene.tsx` & `particles.tsx`
- **`scene.tsx`**: Dynamic, client-side safe wrapper importing the R3F Canvas to prevent hydration errors.
- **`particles.tsx`**: A performant 3D particle storm utilizing `THREE.Points` that drifts dynamically based on custom trigonometric calculations and the cursor's spring coordinate.

### 5. `src/components/sections/hero.tsx`
- A split-grid or premium layered absolute layout containing the WebGL scene as a background canvas with beautiful Framer Motion copy entrance animations overlaying it.

### 6. `src/components/sections/insight-flow.tsx`
- A sticky scroll container with framework cards for "Ingest", "Analyze", and "Automate".
- Set up strict refs and comment placeholders explaining how we will attach GSAP ScrollTrigger to it.

### 7. `src/components/sections/dashboard.tsx`
- A mock workspace UI container complete with sidebar navigation, top KPI metric indicators, and a mock system activity logs table.

### 8. `src/app/page.tsx`
- Assemble the section wrappers cleanly to deliver a flawless single-page entry experience.
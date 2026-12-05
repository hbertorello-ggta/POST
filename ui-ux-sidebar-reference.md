# Sidebar Navigation UI/UX Reference

## Mejores Prácticas de UX para Sidebar Navigation

### 1. **Accesibilidad**
- [ ] Todos los controles tienen aria-label o aria-labelledby
- [ ] El estado expandido/colapsado se comunica con aria-expanded
- [ ] El foco es visible y no obstruido cuando el sidebar está abierto
- [ ] El sidebar tiene un título descriptivo (aria-label="Main navigation")
- [ ] Los enlaces tienen focus indicator visible
- [ ] Se soporta navegación por teclado completa

### 2. **Diseño Visual**
- [ ] Contraste suficiente en modo oscuro y claro
- [ ] Hover states con feedback claro
- [ ] Animaciones que respetan reduced motion
- [ ] Tamaño táctil mínimo de 44x44px
- [ ] Iconografía reconocible con etiquetas
- [ ] Estado activo claramente identificado

### 3. **Responsive Behavior**
- [ ] En móviles: overlay o off-canvas con overlay de cierre
- [ ] En escritorio: persistente o toggleable
- [ ] Breakpoint claro para colapso automático
- [ ] Preserva preferencia del usuario si está explícita

### 4. **Micro-interacciones**
- [ ] Transición suave al colapsar/expandir
- [ ] Feedback visual al hacer hover
- [ ] Estado activo persiste al recargar
- [ ] Loading states para contenido dinámico

## GSAP Presets Útiles
- `power4.inOut` - Para animaciones de sidebar (0.3-0.6s)
- `back.out(1.7)` - Para entrada de elementos
- `bounce.out` - Para feedback de botones

## Efectos 3D Comunes
- `transform: rotateY()` - Para profundidad
- `perspective: 1000-2000px` - Contexto 3D
- `translateZ()` - Para separación de capas
- `cubic-bezier(0.25, 0.46, 0.45, 0.94)` - Timing natural

## Colors para Glassmorphism
- Background: rgba(255, 255, 255, 0.08-0.12)
- Border: rgba(255, 255, 255, 0.08-0.15)
- Backdrop: blur(10-20px)
- Gradient overlay: radial-gradient(circle at top left, rgba(108, 92, 231, 0.05) 0%, transparent 50%)

## Iconos recomendados
- Tema: fa-palette, fa-theme
- Configuracion: fa-cog, fa-settings
- Usuario: fa-user-circle, fa-user

## Breakpoints sugeridos
- Mobile: < 768px
- Tablet: 768px - 1024px
- Desktop: > 1024px
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { HERO_SLIDES } from '../data/menu';
import { HeroSlide } from '../types';

interface HeroSliderProps {
  activeIndex: number;
  onSlideChange: (index: number) => void;
  onPrimaryAction: (slide: HeroSlide, sourceEl: HTMLElement | null) => void;
}

const AUTOPLAY_MS = 5200;

const K = 2200;
const P = 2.35;
const OLD_COPY_MULT = 1.13;
const A = 210;
const T0 = 0.45;
const TAU = 0.19;
const CAP = 900;
const IN_ART_MULT = 0.47;
const F0 = 0.14;
const F1 = 0.78;
const END_S = 1.45;
const V0 = 720;
const KS = 0.065;

function smoothstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

export const HeroSlider: React.FC<HeroSliderProps> = ({
  activeIndex,
  onSlideChange,
  onPrimaryAction,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const artRefs = useRef<(HTMLDivElement | null)[]>([]);
  const copyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ghostArtRefs = useRef<((HTMLDivElement | null)[])[]>([[], [], []]);
  const ghostCopyRefs = useRef<((HTMLDivElement | null)[])[]>([[], [], []]);
  const plateImgRefs = useRef<(HTMLImageElement | null)[]>([]);

  const curRef = useRef(activeIndex);
  const prevRef = useRef(activeIndex);
  const animRef = useRef<{
    rafId: number | null;
    startTime: number;
    from: number;
    to: number;
    dir: number;
    carry: number;
    lastIx: number;
  }>({
    rafId: null,
    startTime: 0,
    from: 0,
    to: 0,
    dir: 1,
    carry: 0,
    lastIx: 0,
  });

  const [displayIndex, setDisplayIndex] = useState(activeIndex);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const prefersReducedMotion = useRef(false);

  useEffect(() => {
    prefersReducedMotion.current = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
  }, []);

  const clearTransforms = useCallback(() => {
    HERO_SLIDES.forEach((_, idx) => {
      const slideEl = slideRefs.current[idx];
      const artEl = artRefs.current[idx];
      const copyEl = copyRefs.current[idx];
      if (slideEl) {
        slideEl.style.opacity = idx === curRef.current ? '1' : '0';
        slideEl.style.zIndex = idx === curRef.current ? '2' : '0';
        slideEl.style.visibility = idx === curRef.current ? 'visible' : 'hidden';
      }
      if (artEl) artEl.style.transform = '';
      if (copyEl) copyEl.style.transform = '';

      ghostArtRefs.current[idx].forEach((g) => {
        if (g) {
          g.style.opacity = '0';
          g.style.transform = '';
        }
      });
      ghostCopyRefs.current[idx].forEach((g) => {
        if (g) {
          g.style.opacity = '0';
          g.style.transform = '';
        }
      });
    });
  }, []);

  const goToSlide = useCallback(
    (nextIdx: number, directionOverride?: number) => {
      const total = HERO_SLIDES.length;
      const target = ((nextIdx % total) + total) % total;
      const current = curRef.current;
      if (target === current) return;

      const dir =
        directionOverride !== undefined
          ? directionOverride
          : target > current
            ? 1
            : -1;

      if (animRef.current.rafId !== null) {
        cancelAnimationFrame(animRef.current.rafId);
        animRef.current.rafId = null;
      }

      const carry = animRef.current.lastIx * animRef.current.dir;
      prevRef.current = current;
      curRef.current = target;
      onSlideChange(target);

      if (prefersReducedMotion.current) {
        setDisplayIndex(target);
        clearTransforms();
        return;
      }

      const u = Math.min(window.innerWidth / 1440, 1.05);
      const from = current;
      const to = target;

      HERO_SLIDES.forEach((_, idx) => {
        const s = slideRefs.current[idx];
        if (!s) return;
        if (idx === to) {
          s.style.zIndex = '2';
          s.style.visibility = 'visible';
          s.style.opacity = '0.001';
        } else if (idx === from) {
          s.style.zIndex = '1';
          s.style.visibility = 'visible';
          s.style.opacity = '1';
        } else {
          s.style.zIndex = '0';
          s.style.visibility = 'hidden';
          s.style.opacity = '0';
        }
      });

      let switchedDisplay = false;
      animRef.current.from = from;
      animRef.current.to = to;
      animRef.current.dir = dir;
      animRef.current.carry = carry;
      animRef.current.startTime = performance.now();

      const tick = (now: number) => {
        const t = (now - animRef.current.startTime) / 1000;
        const f = smoothstep((t - F0) / (F1 - F0));

        const inSlide = slideRefs.current[to];
        const outSlide = slideRefs.current[from];
        if (inSlide) inSlide.style.opacity = String(Math.max(f, 0.001));
        if (outSlide && f >= 1) {
          outSlide.style.visibility = 'hidden';
        }

        if (f >= 0.48 && !switchedDisplay) {
          switchedDisplay = true;
          setDisplayIndex(to);
        }

        if (f < 1) {
          const outDist = K * Math.pow(t, P);
          const outVel = K * P * Math.pow(Math.max(t, 0.001), P - 1);
          const outArtX = (dir * -outDist + carry * IN_ART_MULT) * u;
          const outCopyX = (dir * -outDist * OLD_COPY_MULT + carry) * u;

          const outArt = artRefs.current[from];
          const outCopy = copyRefs.current[from];
          if (outArt) outArt.style.transform = `translate3d(${outArtX}px, 0, 0)`;
          if (outCopy) outCopy.style.transform = `translate3d(${outCopyX}px, 0, 0)`;

          const Lout = Math.min(200, Math.max(0, outVel - V0) * KS);
          const artGhosts = ghostArtRefs.current[from];
          artGhosts.forEach((g, j) => {
            if (!g) return;
            if (Lout < 1.5) {
              g.style.opacity = '0';
            } else {
              const frac = (j + 1) / (artGhosts.length + 1);
              const gx = outArtX + dir * frac * Lout * u;
              g.style.transform = `translate3d(${gx}px, 0, 0)`;
              g.style.opacity = String((1 / (j + 2.4)) * (1 - f));
            }
          });

          const copyGhosts = ghostCopyRefs.current[from];
          copyGhosts.forEach((g, j) => {
            if (!g) return;
            if (Lout < 1.5) {
              g.style.opacity = '0';
            } else {
              const frac = (j + 1) / (copyGhosts.length + 1);
              const gx = outCopyX + dir * frac * Lout * u;
              g.style.transform = `translate3d(${gx}px, 0, 0)`;
              g.style.opacity = String(0.18 * (1 - f) * (1 - j / (copyGhosts.length + 1)));
            }
          });
        }

        const rawIx = A * Math.exp(-(t - T0) / TAU);
        const ix = Math.min(CAP, rawIx);
        animRef.current.lastIx = ix;
        const inVel = rawIx > CAP ? 0 : ix / TAU;

        const inCopyX = dir * ix * u;
        const inArtX = dir * ix * IN_ART_MULT * u;

        const inArt = artRefs.current[to];
        const inCopy = copyRefs.current[to];
        if (inArt) inArt.style.transform = `translate3d(${inArtX}px, 0, 0)`;
        if (inCopy) inCopy.style.transform = `translate3d(${inCopyX}px, 0, 0)`;

        const Lin = Math.min(180, Math.max(0, inVel - V0) * KS);
        const inArtGhosts = ghostArtRefs.current[to];
        inArtGhosts.forEach((g, j) => {
          if (!g) return;
          if (Lin < 1.5) {
            g.style.opacity = '0';
          } else {
            const frac = (j + 1) / (inArtGhosts.length + 1);
            const gx = inArtX + dir * frac * Lin * u;
            g.style.transform = `translate3d(${gx}px, 0, 0)`;
            g.style.opacity = String((1 / (j + 2.8)) * Math.min(1, f * 1.4));
          }
        });

        const inCopyGhosts = ghostCopyRefs.current[to];
        inCopyGhosts.forEach((g, j) => {
          if (!g) return;
          if (Lin < 1.5) {
            g.style.opacity = '0';
          } else {
            const frac = (j + 1) / (inCopyGhosts.length + 1);
            const gx = inCopyX + dir * frac * Lin * u;
            g.style.transform = `translate3d(${gx}px, 0, 0)`;
            g.style.opacity = String(0.22 * (1 - j / (inCopyGhosts.length + 1)));
          }
        });

        if (t < END_S) {
          animRef.current.rafId = requestAnimationFrame(tick);
        } else {
          animRef.current.rafId = null;
          animRef.current.lastIx = 0;
          setDisplayIndex(to);
          clearTransforms();
        }
      };

      animRef.current.rafId = requestAnimationFrame(tick);
    },
    [clearTransforms, onSlideChange]
  );

  useEffect(() => {
    clearTransforms();
    return () => {
      if (animRef.current.rafId !== null) {
        cancelAnimationFrame(animRef.current.rafId);
      }
    };
  }, [clearTransforms]);

  useEffect(() => {
    if (isPaused || prefersReducedMotion.current) return;
    const timer = window.setInterval(() => {
      if (window.scrollY < window.innerHeight * 0.45 && !document.hidden) {
        goToSlide(curRef.current + 1, 1);
      }
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, goToSlide]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (window.scrollY > window.innerHeight * 0.5) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToSlide(curRef.current + 1, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToSlide(curRef.current - 1, -1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToSlide]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
      goToSlide(curRef.current + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    }
  };

  const currentSlide = HERO_SLIDES[displayIndex];

  return (
    <section
      id="inicio"
      ref={sectionRef}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-roledescription="carrusel"
      aria-label="Velas destacadas de Lumina Velas"
      className="relative w-full min-h-[700px] lg:h-[96svh] max-h-[900px] overflow-hidden select-none"
      style={{ backgroundColor: currentSlide.stageBg }}
    >
      {HERO_SLIDES.map((slide, idx) => {
        const isFirst = idx === 0;
        const HeadingTag = isFirst ? 'h1' : 'h2';

        return (
          <div
            key={slide.id}
            ref={(el) => {
              slideRefs.current[idx] = el;
            }}
            aria-hidden={displayIndex !== idx}
            className="absolute inset-0 flex items-center pt-20 pb-16 sm:pb-20 overflow-hidden"
            style={{
              backgroundColor: slide.stageBg,
              opacity: idx === 0 ? 1 : 0,
              zIndex: idx === 0 ? 2 : 0,
              visibility: idx === 0 ? 'visible' : 'hidden',
            }}
          >
            <div className="mx-auto w-full max-w-[1320px] px-12 sm:px-16 lg:px-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* Editorial Copy Column */}
              <div className="lg:col-span-6 relative z-10 text-center lg:text-left order-2 lg:order-1">
                {[0, 1, 2, 3].map((ghostIdx) => (
                  <div
                    key={ghostIdx}
                    aria-hidden="true"
                    ref={(el) => {
                      ghostCopyRefs.current[idx][ghostIdx] = el;
                    }}
                    className="pointer-events-none absolute inset-x-0 top-0 opacity-0 will-change-transform"
                    style={{ color: slide.inkColor }}
                  >
                    <p
                      className="font-display-tag text-[12px] font-semibold tracking-[0.14em] uppercase"
                      style={{ color: slide.accentColor }}
                    >
                      {slide.kicker}
                    </p>
                    <div className="font-display mt-3 text-[40px] sm:text-[56px] lg:text-[68px] font-bold leading-[0.98] tracking-[-0.02em]">
                      <span className="block">{slide.headlineLine1}</span>
                      <span className="block italic font-semibold">
                        {slide.headlineLine2}
                      </span>
                    </div>
                  </div>
                ))}

                <div
                  ref={(el) => {
                    copyRefs.current[idx] = el;
                  }}
                  className="relative will-change-transform"
                  style={{ color: slide.inkColor }}
                >
                  <p
                    className="font-display-tag text-[11.5px] sm:text-[12.5px] font-semibold tracking-[0.16em] uppercase"
                    style={{ color: slide.accentColor }}
                  >
                    {slide.kicker}
                  </p>

                  <HeadingTag className="font-display mt-3 text-[38px] sm:text-[54px] lg:text-[66px] font-bold leading-[0.98] tracking-[-0.02em] text-balance">
                    <span className="block">{slide.headlineLine1}</span>
                    <span className="block italic font-semibold">
                      {slide.headlineLine2}
                    </span>
                  </HeadingTag>

                  <p
                    className="mx-auto lg:mx-0 mt-4 max-w-[490px] text-[14.5px] sm:text-[16px] leading-[1.6]"
                    style={{ color: slide.mutedColor }}
                  >
                    {slide.bodyLine1} {slide.bodyLine2}
                  </p>

                  <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-3.5">
                    <button
                      type="button"
                      onClick={() =>
                        onPrimaryAction(slide, plateImgRefs.current[idx])
                      }
                      className="inline-flex h-[46px] min-w-[172px] items-center justify-center rounded-full px-6 text-[13.5px] font-semibold transition-transform duration-300 ease-out hover:-translate-y-0.5 active:scale-95 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#cf9e61]"
                      style={{
                        backgroundColor: slide.fillBg,
                        color: slide.fillInk,
                      }}
                    >
                      {slide.primaryCta}
                    </button>
                    <a
                      href={slide.targetSection}
                      className="inline-flex h-[46px] min-w-[162px] items-center justify-center rounded-full px-6 text-[13.5px] font-semibold transition-transform duration-300 ease-out hover:-translate-y-0.5 active:scale-95 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#cf9e61]"
                      style={{
                        border: `1.5px solid ${slide.lineBorder}`,
                        color: slide.lineInk,
                      }}
                    >
                      {slide.secondaryCta}
                    </a>
                  </div>
                </div>
              </div>

              {/* Studio Candle Image Column (preserves full portrait/landscape proportions) */}
              <div className="lg:col-span-6 relative order-1 lg:order-2 flex items-center justify-center">
                <div className="relative h-[250px] sm:h-[340px] lg:h-[490px] w-full flex items-center justify-center">
                  {[0, 1].map((ghostIdx) => (
                    <div
                      key={ghostIdx}
                      aria-hidden="true"
                      ref={(el) => {
                        ghostArtRefs.current[idx][ghostIdx] = el;
                      }}
                      className="absolute inset-0 flex items-center justify-center opacity-0 pointer-events-none will-change-transform"
                    >
                      <img
                        src={slide.image}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="max-h-full max-w-full rounded-2xl object-contain"
                      />
                    </div>
                  ))}

                  <div
                    ref={(el) => {
                      artRefs.current[idx] = el;
                    }}
                    className="relative h-full w-full flex items-center justify-center will-change-transform"
                  >
                    <img
                      ref={(el) => {
                        plateImgRefs.current[idx] = el;
                      }}
                      src={slide.image}
                      alt={slide.imageAlt}
                      referrerPolicy="no-referrer"
                      className={`max-h-full max-w-full rounded-2xl object-contain shadow-[0_24px_60px_rgba(0,0,0,0.28)] ${
                        displayIndex === idx ? 'animate-plate-enter' : ''
                      }`}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Fixed Side Round Arrow Controls */}
      <button
        id="prev"
        type="button"
        aria-label="Vela anterior"
        onClick={() => goToSlide(curRef.current - 1, -1)}
        className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 sm:h-[46px] sm:w-[46px] items-center justify-center rounded-full bg-[#fafafa] text-[#0b0f18] shadow-[0_2px_10px_rgba(0,0,0,0.18)] transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#cf9e61]"
      >
        <ChevronLeft className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
      </button>

      <button
        id="next"
        type="button"
        aria-label="Siguiente vela"
        onClick={() => goToSlide(curRef.current + 1, 1)}
        className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 sm:h-[46px] sm:w-[46px] items-center justify-center rounded-full bg-[#fafafa] text-[#0b0f18] shadow-[0_2px_10px_rgba(0,0,0,0.18)] transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#cf9e61]"
      >
        <ChevronRight className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
      </button>

      {/* Bottom Slide Dashes */}
      <div
        id="dashes"
        role="tablist"
        aria-label="Seleccionar vela destacada"
        className="absolute bottom-4 sm:bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2"
      >
        {HERO_SLIDES.map((slide, idx) => {
          const isActive = displayIndex === idx;
          return (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={`Ver ${slide.headlineLine1} ${slide.headlineLine2}`}
              onClick={() =>
                goToSlide(idx, idx < curRef.current ? -1 : 1)
              }
              className="group py-3 px-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#cf9e61]"
            >
              <span
                className="block h-[3.5px] sm:h-[4px] w-[36px] sm:w-[46px] rounded-full transition-opacity duration-300"
                style={{
                  backgroundColor: currentSlide.navInk,
                  opacity: isActive ? 1 : 0.32,
                }}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
};

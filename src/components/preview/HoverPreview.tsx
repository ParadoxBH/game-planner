import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { CAN_HOVER } from "./canHover";
import { PreviewCard } from "./PreviewCard";
import { cardPosition, previewOf, type PreviewRequest } from "./previewTarget";
import { APP_BASE } from "../../i18n/current";

/** Espera antes de abrir, para o mouse poder atravessar a tela sem disparar consultas. */
const OPEN_DELAY = 220;
/** Com um card já aberto, passar ao vizinho é quase imediato. */
const SWITCH_DELAY = 60;

interface OpenPreview {
  request: PreviewRequest;
  /** A tela em que abriu: ao navegar, o card deixa de valer. */
  path: string;
}

/**
 * Card de resumo que segue o cursor sobre qualquer item, criatura, lugar... do site. Montado uma vez: vigia o documento
 * e reconhece os links para telas de conteúdo e os elementos com data-preview (ver previewOf).
 */
export function HoverPreview() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState<OpenPreview | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const cursor = useRef({ x: 0, y: 0 });

  const place = useCallback(() => {
    const element = card.current;
    if (!element) return;
    const { left, top } = cardPosition(
      cursor.current,
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: document.documentElement.clientWidth, height: window.innerHeight },
    );
    element.style.transform = `translate(${left}px, ${top}px)`;
  }, []);

  useEffect(() => {
    if (!CAN_HOVER) return;
    let anchor: Element | null = null;
    let shown = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const close = () => {
      clearTimeout(timer);
      if (shown) setOpen(null);
      shown = false;
    };
    const enter = (element: EventTarget | null, delay?: number) => {
      const found = element instanceof Element ? previewOf(element, window.location, APP_BASE) : null;
      if (found?.anchor === anchor) return;
      anchor = found?.anchor ?? null;
      clearTimeout(timer);
      if (!found) return close();
      const { gameId, kind, extId, note } = found;
      const path = window.location.pathname;
      timer = setTimeout(
        () => {
          // O elemento pode ter saído da tela durante a espera.
          if (!found.anchor.isConnected || window.location.pathname !== path) return;
          shown = true;
          setOpen({ request: { gameId, kind, extId, note }, path });
        },
        delay ?? (shown ? SWITCH_DELAY : OPEN_DELAY),
      );
    };

    const onOver = (event: MouseEvent) => enter(event.target);
    const onMove = (event: MouseEvent) => {
      cursor.current = { x: event.clientX, y: event.clientY };
      // Elemento removido debaixo do cursor não avisa que o mouse saiu dele.
      if (anchor && !anchor.isConnected) enter(event.target);
      if (shown) place();
    };
    const onLeave = () => enter(null);
    // Quem navega pelo teclado também vê o card, ao lado do que está em foco.
    const onFocus = (event: FocusEvent) => {
      const element = event.target;
      if (!(element instanceof Element) || !element.matches(":focus-visible")) return;
      const box = element.getBoundingClientRect();
      cursor.current = { x: box.right, y: box.top };
      enter(element);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    const passive = { capture: true, passive: true } as const;
    document.addEventListener("mouseover", onOver, passive);
    document.addEventListener("mousemove", onMove, passive);
    document.documentElement.addEventListener("mouseleave", onLeave);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onLeave);
    document.addEventListener("keydown", onKey);
    // Clicar, arrastar o mapa ou rolar a tela fecha; o card só volta ao entrar em outro elemento.
    document.addEventListener("pointerdown", close, passive);
    document.addEventListener("wheel", close, passive);
    window.addEventListener("blur", close);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mouseover", onOver, passive);
      document.removeEventListener("mousemove", onMove, passive);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onLeave);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", close, passive);
      document.removeEventListener("wheel", close, passive);
      window.removeEventListener("blur", close);
    };
  }, [place]);

  const visible = open !== null && window.location.pathname === open.path ? open.request : null;

  // Ao abrir e quando a consulta chega, o card muda de tamanho e pode não caber mais onde estava.
  useLayoutEffect(() => {
    if (!visible || !card.current) return;
    place();
    const observer = new ResizeObserver(place);
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [visible, place, pathname]);

  if (!visible) return null;
  return createPortal(
    <div
      ref={card}
      aria-hidden="true"
      data-hover-preview=""
      style={{ position: "fixed", top: 0, left: 0, zIndex: 1600, pointerEvents: "none", willChange: "transform" }}
    >
      <PreviewCard key={`${visible.kind}:${visible.extId}`} {...visible} />
    </div>,
    document.body,
  );
}

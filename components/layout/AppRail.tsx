"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export type RailItem = { key: string; label: string; href: string; icon: React.ReactNode; active: boolean };

// 왼쪽 앱 막대. 메뉴가 화면보다 길면 위아래 화살표가 나타나고, 지금 보는 메뉴가 보이도록 맞춰준다.
export function AppRail({ header, items, footer }: { header: React.ReactNode; items: RailItem[]; footer: React.ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ up: false, down: false });
  const activeKey = items.find((i) => i.active)?.key;

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const check = () => setMore({ up: el.scrollTop > 4, down: el.scrollTop + el.clientHeight < el.scrollHeight - 4 });
    check();
    el.addEventListener("scroll", check, { passive: true });
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      observer.disconnect();
    };
  }, [items.length]);

  useEffect(() => {
    list.current?.querySelector(`[data-key="${activeKey}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeKey]);

  const move = (direction: 1 | -1) => list.current?.scrollBy({ top: direction * list.current.clientHeight * 0.7, behavior: "smooth" });
  const arrow = (direction: 1 | -1, show: boolean) => (
    <button type="button" className={`gw-railarrow ${show ? "" : "invisible"}`} aria-label={direction > 0 ? "아래 메뉴 보기" : "위 메뉴 보기"} onClick={() => move(direction)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={direction > 0 ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"} />
      </svg>
    </button>
  );

  return (
    <aside className="gw-rail print:hidden" aria-label="주 메뉴">
      {header}
      {arrow(-1, more.up)}
      <div ref={list} className="gw-raillist">
        {items.map((i) => (
          <Link key={i.key} data-key={i.key} href={i.href} className={`gw-railitem ${i.active ? "active" : ""}`} aria-current={i.active ? "true" : undefined}>
            <span className="gw-railicon">{i.icon}</span>
            {i.label}
          </Link>
        ))}
      </div>
      {arrow(1, more.down)}
      <div className="shrink-0 border-t border-[#d3e0e5] pt-1">{footer}</div>
    </aside>
  );
}

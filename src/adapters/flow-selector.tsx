import { useLayoutEffect, useRef, useState } from "react";
import type { ViewerModel } from "../model";
import type { Actions } from "../viewer";

type Props = Pick<ViewerModel, "flows" | "presentation"> & Pick<Actions, "choose"> & { index: number };

export function FlowSelector({ flows, presentation = {}, index, choose }: Props) {
  const { flowSelector = "auto", flowSelectorThreshold = 12 } = presentation;
  const items = ["Overview", ...flows.map(flow => flow.title)];
  if (flowSelector === "select" || (flowSelector === "auto" && flows.length >= flowSelectorThreshold))
    return <Picker items={items} index={index} choose={choose} />;
  const buttons = items.map((title, i) => (
    <button key={i} aria-pressed={i === index + 1} onClick={() => choose(i - 1)}>{title}</button>
  ));
  return flowSelector === "wrap" ? buttons : <Strip index={index}>{buttons}</Strip>;
}

function Strip({ index, children }: { index: number; children: React.ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  useLayoutEffect(() => {
    const box = strip.current!;
    const track = box.firstElementChild!;
    const measure = () => {
      // Compare against the entire row, including any space occupied by arrows.
      setOverflow(track.scrollWidth > box.parentElement!.clientWidth);
      const active = track.children[index + 1] as HTMLElement;
      const left = active.offsetLeft, right = left + active.offsetWidth;
      if (left < box.scrollLeft || right > box.scrollLeft + box.clientWidth)
        box.scrollLeft = Math.min(left, Math.max(0, right - box.clientWidth));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(track);
    measure();
    return () => observer.disconnect();
  }, [index]);
  const scroll = (direction: number) => {
    const box = strip.current!;
    box.scrollBy({ left: direction * box.clientWidth * 0.8 });
  };
  return (
    <div className="flow-strip">
      {overflow && <button aria-label="Scroll flows left" onClick={() => scroll(-1)}>‹</button>}
      <div className="flow-scroll" ref={strip}><div>{children}</div></div>
      {overflow && <button aria-label="Scroll flows right" onClick={() => scroll(1)}>›</button>}
    </div>
  );
}

function Picker({ items, index, choose }: Pick<Props, "index" | "choose"> & { items: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const matches = items.map((title, i) => ({ title, i }))
    .filter(({ title }) => title.toLowerCase().includes(query.trim().toLowerCase()));
  const pick = (i: number) => {
    dialog.current!.close();
    choose(i - 1);
  };
  const title = items[index + 1];
  return (
    <>
      <button aria-label="Previous flow" disabled={index < 0} onClick={() => choose(index - 1)}>‹</button>
      <button className="flow-picker" aria-label={`Choose flow: ${title}`} aria-haspopup="dialog"
        onClick={() => { dialog.current!.showModal(); search.current!.focus(); }}>
        <span aria-live="polite">{title}</span> {index + 1}/{items.length - 1} ▾
      </button>
      <button aria-label="Next flow" disabled={index === items.length - 2} onClick={() => choose(index + 1)}>›</button>
      <dialog ref={dialog} aria-label="Choose flow" onClose={() => setQuery("")} onKeyDown={event => event.stopPropagation()}>
        <div className="bar">
          <input ref={search} type="search" aria-label="Search flows" placeholder="Search flows" value={query}
            onChange={event => setQuery(event.target.value)} onKeyDown={event => {
              if (event.key === "Enter" && matches.length && !event.nativeEvent.isComposing) {
                event.preventDefault();
                pick(matches[0].i);
              }
            }} />
          <button aria-label="Close" onClick={() => dialog.current!.close()}>×</button>
        </div>
        <div className="flow-results">
          {!matches.length && <span role="status">No matching flows</span>}
          {matches.map(({ title, i }) => (
            <button key={i} aria-pressed={i === index + 1} onClick={() => pick(i)}>{title}</button>
          ))}
        </div>
      </dialog>
    </>
  );
}

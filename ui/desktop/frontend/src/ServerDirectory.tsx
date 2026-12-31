import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type ServerCard, type ServerPage, type Source } from "./bridge";

export function useServerDirectory(enabled: boolean, account: string | undefined, revision: unknown) {
  const [cards, setCards] = useState<Record<string, ServerCard>>({});
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const previous = useRef<{account?: string; data: Record<string, ServerCard>; until: number} | null>(null);
  useEffect(() => {
    let current = true;
    let retry: number | undefined;
    const cached = previous.current;
    if (cached && (cached.account !== account || Date.now() >= cached.until)) previous.current = null;
    setCards(enabled ? previous.current?.data ?? {} : {});
    setStatus(enabled ? "loading" : "idle");
    async function load(again: boolean) {
      try {
        const data = await api.GetServerDirectory();
        if (!current) return;
        if (!data || !Object.keys(data).length) throw new Error("Empty server directory");
        const result = Object.fromEntries(Object.entries(data).map(([id, card]) =>
          [id, { ...card, motd: (card.motd ?? "").normalize("NFKC").replace(/[\ue000-\uf8ff]/g, "").trim() }],
        ));
        previous.current = {account, data: result, until: Date.now() + 300_000};
        setCards(result);
        setStatus("idle");
      } catch {
        if (!current) return;
        if (again) retry = window.setTimeout(() => void load(false), 800);
        else setStatus("failed");
      }
    }
    if (enabled) void load(true);
    return () => { current = false; window.clearTimeout(retry); };
  }, [enabled, account, revision]);
  return { cards, status };
}

export function ServerImage({ src, fallback = null, className }: {
  src?: string; fallback?: ReactNode; className?: string;
}) {
  const [failed, setFailed] = useState("");
  if (!src || failed === src) return <>{fallback}</>;
  return <img alt="" className={className} loading="lazy" referrerPolicy="no-referrer"
    src={src} onError={() => setFailed(src)} />;
}

const pages = new WeakMap<ServerCard, Promise<ServerPage>>();

export function ServerDetails({ source }: { source: Source }) {
  const [page, setPage] = useState<ServerPage>();
  const [expanded, setExpanded] = useState(false);
  const card = source.card;
  const id = source.experienceId;
  const link = card?.layout;
  useEffect(() => {
    setPage(undefined);
    if (!card || !id || !link) return;
    let current = true;
    let request = pages.get(card);
    if (!request) {
      request = api.GetServerPage(id, link);
      pages.set(card, request);
    }
    void request.then(
      data => { if (current) setPage(data); },
      () => { pages.delete(card); },
    );
    return () => { current = false; };
  }, [card, id, link]);
  if (!card) return null;
  const background = page?.background || card.background;
  const logo = page?.logo || card.logo;
  const description = page?.description || card.description;
  return <div className="server-profile" translate="no">
    {(background || card.image) && <div className="server-landscape">
      <ServerImage src={background || card.image} fallback={<ServerImage src={card.image} />} />
      {background && <ServerImage src={logo} className="server-logo" />}
    </div>}
    <h3>{source.name}</h3>
    <div className="server-creator">{card.creator}</div>
    {card.motd && <strong>{card.motd}</strong>}
    {description && <p>{description}</p>}
    {page && (page.news?.title || !!page.activities?.length) && <details className="server-extras"
      onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary translate="yes">
        {page.news?.title && "News"}
        {page.news?.title && !!page.activities?.length && " · "}
        {!!page.activities?.length && <>Activities ({page.activities.length})</>}
      </summary>
      {expanded && page.news?.title && <details>
        <summary>{page.news.title}</summary>
        <p>{page.news.description}</p>
        <ServerImage src={page.news.image} />
      </details>}
      {expanded && !!page.activities?.length && <div className="server-activities">
        {page.activities.map((game, i) => <details key={i}>
          <summary>{game.title}</summary>
          <ServerImage src={game.image} />
          <p>{game.description}</p>
        </details>)}
      </div>}
    </details>}
  </div>;
}

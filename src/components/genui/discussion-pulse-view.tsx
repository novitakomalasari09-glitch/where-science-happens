"use client";

import { useIsStreaming } from "@openuidev/react-lang";

import { useI18n } from "@/lib/i18n/context";
import { localizeTopic } from "@/lib/i18n/topic-lang";
import type { Receipt } from "@/lib/monid/core";
import type { RedditThread, XPost } from "@/lib/monid/parse";

import { MonidReceipt } from "./monid-receipt";
import { useMonidData } from "./use-monid-data";

type PulseResponse = {
  available: boolean;
  topic: string;
  reddit: RedditThread[];
  communities: { name: string; threads: number }[];
  x: XPost[];
  totals?: { threads: number; posts: number; xLikes: number; xReposts: number; xViews: number };
  receipts?: Receipt[];
  cached?: boolean;
};

export type DiscussionPulseViewProps = { topic: string; topicLabel?: string | null };

/**
 * "Siapa yang membicarakannya? / Who's talking about it?": Reddit communities + threads and the
 * most-engaged X posts about the topic, from Monid. Hidden when there is nothing to show.
 */
export function DiscussionPulseView({ topic, topicLabel }: DiscussionPulseViewProps) {
  const { t, lang, compact, num } = useI18n();
  const isStreaming = useIsStreaming();
  const key = topic.trim().toLowerCase();
  const data = useMonidData<PulseResponse>(key ? "/api/pulse?topic=" + encodeURIComponent(key) : null);
  const label = localizeTopic(topicLabel?.trim() || topic, lang);
  const p = t.pulse;

  if (data === undefined) {
    if (isStreaming) return null;
    return (
      <article className="prd-card prd-news prd-pulse prd-news--loading" aria-busy="true">
        <header className="prd-card__header">
          <div className="prd-card__heading">
            <p className="prd-kicker prd-kicker--pill">{p.kicker}</p>
            <h3 className="prd-card__title prd-serif">{p.title(label)}</h3>
            <p className="prd-card__subtitle">{p.loading}</p>
          </div>
        </header>
        <div className="prd-news__skeleton" aria-hidden="true">
          <span />
          <span />
        </div>
      </article>
    );
  }
  if (!data || !data.available || (data.reddit.length === 0 && data.x.length === 0)) return null;

  const maxThreads = Math.max(1, ...data.communities.map((c) => c.threads));
  const totals = data.totals;

  return (
    <article className="prd-card prd-news prd-pulse prd-enter" data-testid="discussion-pulse">
      <header className="prd-card__header">
        <div className="prd-card__heading">
          <p className="prd-kicker prd-kicker--pill">{p.kicker}</p>
          <h3 className="prd-card__title prd-serif">{p.title(label)}</h3>
          <p className="prd-card__subtitle">{p.subtitle}</p>
        </div>
        <a className="prd-news__badge" href="https://monid.ai" target="_blank" rel="noopener noreferrer" title={t.news.poweredTitle}>
          {t.news.powered}
        </a>
      </header>

      {totals && (
        <dl className="prd-pulse__stats">
          <div>
            <dt>{p.threads}</dt>
            <dd className="prd-tabular">{num(totals.threads)}</dd>
          </div>
          <div>
            <dt>{p.communities}</dt>
            <dd className="prd-tabular">{num(data.communities.length)}</dd>
          </div>
          {totals.posts > 0 && (
            <div>
              <dt>{p.xPosts}</dt>
              <dd className="prd-tabular">{num(totals.posts)}</dd>
            </div>
          )}
          {totals.posts > 0 && (
            <div>
              <dt>{p.engagement}</dt>
              <dd className="prd-tabular">{compact(totals.xLikes + totals.xReposts)}</dd>
            </div>
          )}
          {totals.xViews > 0 && (
            <div>
              <dt>{p.views}</dt>
              <dd className="prd-tabular">{compact(totals.xViews)}</dd>
            </div>
          )}
        </dl>
      )}

      <div className="prd-pulse__grid">
        {data.reddit.length > 0 && (
          <section className="prd-pulse__col" aria-label="Reddit">
            <h4 className="prd-news__videos-title">{p.redditTitle}</h4>
            {data.communities.length > 0 && (
              <ul className="prd-pulse__bars">
                {data.communities.map((c) => (
                  <li key={c.name}>
                    <a href={"https://www.reddit.com/r/" + encodeURIComponent(c.name)} target="_blank" rel="noopener noreferrer">
                      r/{c.name}
                    </a>
                    <span className="prd-pulse__bar" style={{ ["--w" as string]: (c.threads / maxThreads) * 100 + "%" }} />
                    <span className="prd-tabular">{c.threads}</span>
                  </li>
                ))}
              </ul>
            )}
            <ol className="prd-news__list prd-pulse__threads">
              {data.reddit.slice(0, 5).map((th) => (
                <li key={th.url} className="prd-news__item">
                  <a href={th.url} target="_blank" rel="noopener noreferrer" className="prd-news__link">
                    <span className="prd-news__headline">{th.title}</span>
                    <span className="prd-news__meta">
                      {th.subreddit && <span className="prd-news__source">r/{th.subreddit}</span>}
                      {th.likes != null && <span>▲ {compact(th.likes)}</span>}
                      {th.comments != null && <span>💬 {compact(th.comments)}</span>}
                    </span>
                  </a>
                </li>
              ))}
            </ol>
          </section>
        )}
        {data.x.length > 0 && (
          <section className="prd-pulse__col" aria-label="X">
            <h4 className="prd-news__videos-title">{p.xTitle}</h4>
            <ul className="prd-pulse__posts">
              {data.x.map((post) => (
                <li key={post.url}>
                  <a href={post.url} target="_blank" rel="noopener noreferrer" className="prd-pulse__post">
                    <span className="prd-pulse__author">
                      <strong>{post.author || post.handle}</strong>
                      {post.handle && <span>@{post.handle}</span>}
                    </span>
                    <span className="prd-pulse__text">{post.text}</span>
                    <span className="prd-news__meta">
                      {post.likes != null && <span>♥ {compact(post.likes)}</span>}
                      {post.reposts != null && <span>↻ {compact(post.reposts)}</span>}
                      {post.views != null && post.views > 0 && <span>👁 {compact(post.views)}</span>}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <p className="prd-news__caption">{p.caption}</p>
      {data.receipts && <MonidReceipt receipts={data.receipts} cached={data.cached} />}
    </article>
  );
}

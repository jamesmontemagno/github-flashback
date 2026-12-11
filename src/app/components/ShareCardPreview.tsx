/**
 * HTML share card in the App'd campaign layout: identity header row, a left intro column on a grid-and-confetti canvas,
 * and a flush bento of colour-block metric tiles beside a neutral list tile.
 */
import type { ReactNode } from "react";
import { FlashbackMark } from "./Logo.tsx";
import { brandConfig } from "../../brand/brand.config.ts";
import "../styles/sharecard.css";

export type ShareFill = "pink" | "blue" | "indigo" | "green";

export interface ShareCardMetric {
  label: string;
  value: ReactNode;
  fill: ShareFill;
}

export interface ShareCardListItem {
  name: string;
  value: string;
}

interface ShareCardPreviewProps {
  username: string;
  year: number;
  avatarUrl?: string;
  headline: ReactNode;
  /** Exactly four metrics, in App'd tile order: wide, narrow, then two of the bottom row. */
  metrics: readonly ShareCardMetric[];
  listLabel: string;
  list: readonly ShareCardListItem[];
  /** Optional illustration for the intro column, such as a contribution strip. */
  art?: ReactNode;
  footer?: ReactNode;
  /** Sample previews are hidden from assistive tech; live summaries are announced. */
  decorative?: boolean;
  className?: string;
}

// Pixel confetti positions (percent of the intro column) and colours from the App'd illustration.
// Confetti stays in the open band between the headline and the art so it never sits on text.
const CONFETTI = [
  [94, 6, "orange"],
  [8, 42, "pink"],
  [30, 48, "purple"],
  [52, 40, "green"],
  [74, 50, "blue"],
  [90, 38, "orange"],
  [18, 58, "blue"],
  [42, 62, "indigo"],
  [64, 58, "pink"],
  [86, 64, "green"],
  [6, 70, "orange"],
  [96, 76, "purple"],
] as const;

export function ShareCardPreview({
  username,
  year,
  avatarUrl,
  headline,
  metrics,
  listLabel,
  list,
  art,
  footer,
  decorative = false,
  className = "",
}: ShareCardPreviewProps) {
  return (
    <div className="wr-sc-frame" aria-hidden={decorative || undefined}>
      <div className={`wr-sc ${className}`}>
        <div className="wr-sc__head">
          <span className="wr-sc__brand">
            <FlashbackMark height={22} />
            {brandConfig.productName}
          </span>
          <span className="wr-sc__who">
            <span className="wr-sc__avatar">
              {avatarUrl ? (
                <img src={avatarUrl} alt="" width={36} height={36} />
              ) : (
                username.slice(0, 1).toUpperCase()
              )}
            </span>
            @{username}
          </span>
        </div>
        <div className="wr-sc__body">
          <div className="wr-sc__intro">
            <span className="wr-sc__confetti" aria-hidden="true">
              {CONFETTI.map(([x, y, c]) => (
                <i
                  key={`${x}-${y}`}
                  className={`is-${c}`}
                  style={{ left: `${x}%`, top: `${y}%` }}
                />
              ))}
            </span>
            <p className="wr-sc__eyebrow">{year} in review</p>
            <p className="wr-sc__headline">{headline}</p>
            {art && <div className="wr-sc__art">{art}</div>}
          </div>
          <ul
            className="wr-sc__bento"
            aria-label={decorative ? undefined : `${year} at a glance`}
          >
            {metrics.slice(0, 4).map((m) => (
              <li key={m.label} className={`wr-sc__tile is-${m.fill}`}>
                <span className="wr-sc__label">{m.label}</span>
                <span className="wr-sc__num">{m.value}</span>
              </li>
            ))}
            <li className="wr-sc__tile wr-sc__list">
              <span className="wr-sc__label">{listLabel}</span>
              {list.length > 0 ? (
                <ol>
                  {list.slice(0, 3).map((item) => (
                    <li key={item.name}>
                      <span className="wr-sc__list-name">{item.name}</span>
                      <span className="wr-sc__list-value">{item.value}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <span className="wr-sc__list-name">Nothing yet</span>
              )}
            </li>
          </ul>
        </div>
        <div className="wr-sc__foot">
          {footer ?? <span>Make yours on {brandConfig.productName}</span>}
          <span className="wr-sc__url">jamesmontemagno.github.io/wrapped</span>
        </div>
      </div>
    </div>
  );
}

/** A compact contribution strip: the last weeks of a year as heat squares. */
export function HeatStrip({
  levels,
  weeks = 20,
}: {
  levels: readonly number[];
  weeks?: number;
}) {
  const cells = levels.slice(-weeks * 7);
  return (
    <span
      className="wr-sc__heat"
      style={{ ["--weeks" as string]: Math.ceil(cells.length / 7) }}
      aria-hidden="true"
    >
      {cells.map((level, i) => (
        <i key={i} className={`wr-heat wr-heat--${level}`} />
      ))}
    </span>
  );
}

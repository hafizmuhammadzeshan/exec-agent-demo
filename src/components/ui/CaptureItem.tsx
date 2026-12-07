import { Icon } from "./Icon";
import { Meta } from "./Meta";
import { Tag } from "./Tag";
import type { TagTone } from "./types";

export interface CaptureItemProps {
  text: string;
  routedTo?: string;
  via?: string;
  when?: string;
  tags?: (string | { label: string; tone: TagTone })[];
  onEdit?: () => void;
  /** Makes the text a link (opens in a new tab). */
  href?: string;
}

const TONES: readonly string[] = [
  "personal",
  "family",
  "work",
  "accent",
  "success",
  "danger",
  "outline",
  "neutral",
];

function toneFor(tag: string): TagTone {
  if (tag === "unlabelled") return "outline";
  return (TONES.includes(tag) ? tag : "neutral") as TagTone;
}

export function CaptureItem({ text, routedTo, via, when, tags, onEdit, href }: CaptureItemProps) {
  return (
    <div className="pd-capture">
      <div className="pd-rowtitle">
        {href ? (
          <a className="pd-rowlink" href={href} target="_blank" rel="noreferrer">
            {text}
          </a>
        ) : (
          text
        )}
      </div>
      <div className="pd-rowmeta">
        {routedTo ? (
          <span className="pd-capture-route">
            <Icon name="route" />
            {routedTo}
          </span>
        ) : null}
        <Meta parts={[via, when]} />
        {onEdit ? (
          <button className="pd-link" type="button" onClick={onEdit}>
            Edit
          </button>
        ) : null}
      </div>
      {tags && tags.length ? (
        <div className="pd-row" style={{ gap: 6 }}>
          {tags.map((t, i) =>
            typeof t === "string" ? (
              <Tag key={`${t}-${i}`} tone={toneFor(t)}>
                {t}
              </Tag>
            ) : (
              <Tag key={`${t.label}-${i}`} tone={t.tone}>
                {t.label}
              </Tag>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
